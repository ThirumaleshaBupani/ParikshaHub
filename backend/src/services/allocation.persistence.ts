import { Prisma, PrismaClient } from "@prisma/client";

import {
  getEligibleCandidates,
  getAvailableSeats,
} from "./allocation.service.js";

import {
  allocateSeats,
} from "./allocation.algorithm.js";

const MAX_ATTEMPTS = 3;

// Wait before retrying a transaction

function sleep(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// Execute allocation within a transaction

export async function persistAllocation(
  tx: Prisma.TransactionClient
) {
  // Fetch eligible candidates

  const candidates = await getEligibleCandidates(tx);

  // Fetch available seats

  const seats = await getAvailableSeats(tx);

  // Run intelligent allocation algorithm

  const result = allocateSeats(candidates, seats);

  let savedCount = 0;

  // Save all allocations

  if (result.allocations.length > 0) {
    const saved = await tx.seatAllocation.createMany({
      data: result.allocations.map((allocation) => ({
        applicationId: allocation.applicationId,
        seatId: allocation.seatId,
        preferenceRank: allocation.preferenceRank,
      })),
    });

    savedCount = saved.count;

    if (savedCount !== result.totalAllocated) {
      throw new Error(
        "Allocation count mismatch. Transaction aborted."
      );
    }
  }

  return {
    totalCandidates: result.totalCandidates,
    totalAllocated: result.totalAllocated,
    totalUnallocated: result.totalUnallocated,
    savedCount,
    allocations: result.allocations,
    unallocated: result.unallocated,
  };
}

// Main allocation service with retry handling

export async function runSeatAllocation(
  prisma: PrismaClient
) {
  for (
    let attempt = 1;
    attempt <= MAX_ATTEMPTS;
    attempt++
  ) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          return persistAllocation(tx);
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,

          maxWait: 10000,
          timeout: 60000,
        }
      );
    } catch (error) {
      const retryable =
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        (
          error.code === "P2034" ||
          error.code === "P2002"
        );

      if (!retryable || attempt === MAX_ATTEMPTS) {
        throw error;
      }

      console.warn(
        `Allocation conflict. Retrying attempt ${
          attempt + 1
        } of ${MAX_ATTEMPTS}`
      );

      const delay =
        200 * 2 ** (attempt - 1) +
        Math.floor(Math.random() * 100);

      await sleep(delay);
    }
  }

  throw new Error("Allocation attempts exhausted");
}
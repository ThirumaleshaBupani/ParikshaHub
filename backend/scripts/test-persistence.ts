import { Prisma, PrismaClient } from "@prisma/client";

import assert from "node:assert/strict";

import {
  persistAllocation,
} from "../src/services/allocation.persistence.js";

const prisma = new PrismaClient();

class TestRollback extends Error {}

async function main() {
  console.log("Starting allocation persistence test...");

  const beforeCount =
    await prisma.seatAllocation.count();

  console.log(
    "Existing allocations:",
    beforeCount
  );

  try {
    await prisma.$transaction(
      async (tx) => {
        const result = await persistAllocation(tx);

        console.table({
          totalCandidates: result.totalCandidates,
          totalAllocated: result.totalAllocated,
          totalUnallocated: result.totalUnallocated,
          savedCount: result.savedCount,
        });

        assert.ok(
          result.totalAllocated > 0,
          "No eligible candidate could be allocated"
        );

        assert.equal(
          result.savedCount,
          result.totalAllocated
        );

        console.log(
          "PASS: Allocation records saved"
        );

        const savedRecords =
          await tx.seatAllocation.findMany({
            where: {
              applicationId: {
                in: result.allocations.map(
                  (a) => a.applicationId
                ),
              },
            },
          });

        assert.equal(
          savedRecords.length,
          result.totalAllocated
        );

        console.log(
          "PASS: Database record count verified"
        );

        const uniqueSeats = new Set(
          savedRecords.map((a) => a.seatId)
        );

        assert.equal(
          uniqueSeats.size,
          savedRecords.length
        );

        console.log("PASS: No duplicate seats");

        const uniqueCandidates = new Set(
          savedRecords.map((a) => a.applicationId)
        );

        assert.equal(
          uniqueCandidates.size,
          savedRecords.length
        );

        console.log(
          "PASS: No duplicate candidates"
        );

        // Run allocation again in the same transaction

        const secondResult =
          await persistAllocation(tx);

        assert.equal(secondResult.savedCount, 0);

        console.log(
          "PASS: Repeated allocation prevented"
        );

        // Intentionally roll back test changes

        throw new TestRollback();
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,

        maxWait: 10000,
        timeout: 60000,
      }
    );
  } catch (error) {
    if (!(error instanceof TestRollback)) {
      throw error;
    }

    console.log(
      "PASS: Test transaction rolled back"
    );
  }

  const afterCount =
    await prisma.seatAllocation.count();

  assert.equal(afterCount, beforeCount);

  console.log(
    "PASS: Original allocation count preserved"
  );

  console.log(
    "\nALLOCATION PERSISTENCE TEST PASSED"
  );
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
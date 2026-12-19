import prisma from "../config/prisma";

import { randomUUID } from "node:crypto";

import {
  generateAdmitCardPDF
} from "./admitCard.pdf";

import {
  uploadAdmitCard,
  downloadAdmitCard,
  admitCardExists,
  calculateChecksum
} from "./admitCard.storage";

import {
  enqueueAdmitCard
} from "../queues/admitCard.queue";

export const LEASE_MS = 60000;

// Create admit card database records

export async function prepareAdmitCards() {

  const allocations =
    await prisma.seatAllocation.findMany({
      where: {
        admitCard: null,
        application: {
          status: "CONFIRMED"
        }
      },

      select: {
        id: true
      },

      orderBy: {
        id: "asc"
      }
    });

  if (allocations.length > 0) {

    await prisma.admitCard.createMany({
      data: allocations.map((allocation) => ({
        allocationId: allocation.id,

        admitCardNo: `PH-AC-${allocation.id}`,

        objectKey:
          `admit-cards/${allocation.id}.pdf`

      })),

      skipDuplicates: true
    });
  }

  return recoverAdmitCards();
}

// Find pending and abandoned jobs

export async function recoverAdmitCards() {

  const staleTime = new Date(
    Date.now() - LEASE_MS
  );

  const cards = await prisma.admitCard.findMany({
    where: {
      attempts: {
        lt: 5
      },

      OR: [
        { status: "PENDING" },

        { status: "FAILED" },

        {
          status: "PROCESSING",
          lockedAt: {
            lt: staleTime
          }
        }
      ]
    },

    select: {
      id: true
    }
  });

  for (const card of cards) {
    await enqueueAdmitCard(card.id);
  }

  return {
    eligibleJobs: cards.length
  };
}

// Process a single admit card

export async function processAdmitCard(
  admitCardId: string
) {

  const token = randomUUID();

  const staleTime = new Date(
    Date.now() - LEASE_MS
  );

  // Atomically claim the job

  const claim = await prisma.admitCard.updateMany({
    where: {
      id: admitCardId,

      attempts: {
        lt: 5
      },

      OR: [
        { status: "PENDING" },

        { status: "FAILED" },

        {
          status: "PROCESSING",
          lockedAt: {
            lt: staleTime
          }
        }
      ]
    },

    data: {
      status: "PROCESSING",
      lockedAt: new Date(),
      lockToken: token,

      attempts: {
        increment: 1
      },

      lastError: null
    }
  });

  if (claim.count === 0) {
    return {
      skipped: true
    };
  }

  try {

    const card = await prisma.admitCard.findUniqueOrThrow({
      where: {
        id: admitCardId
      },

      include: {
        allocation: {
          include: {
            application: true,

            seat: {
              include: {
                capacity: {
                  include: {
                    centre: true,
                    shift: true
                  }
                }
              }
            }
          }
        }
      }
    });

    const allocation = card.allocation;

    const centre = allocation.seat.capacity.centre;

    const shift = allocation.seat.capacity.shift;

    let checksum: string;

    // Recover an already uploaded PDF

    const exists = await admitCardExists(
      card.objectKey
    );

    if (exists) {

      const existingPDF = await downloadAdmitCard(
        card.objectKey
      );

      if (
        existingPDF.subarray(0, 5).toString() !== "%PDF-"
      ) {
        throw new Error("Invalid existing PDF");
      }

      checksum = calculateChecksum(existingPDF);

      console.log(
        "Recovered existing PDF:",
        card.admitCardNo
      );

    } else {

      // Generate a new PDF

      const pdf = await generateAdmitCardPDF({
        admitCardNo: card.admitCardNo,

        applicationNo:
          allocation.application.applicationNo,

        fullName:
          allocation.application.fullName,

        centreName: centre.centreName,

        centreCode: centre.centreCode,

        district: centre.district,

        address: centre.address,

        seatNumber: allocation.seat.seatNumber,

        shiftName: shift.shiftName,

        startTime: shift.startTime,

        endTime: shift.endTime
      });

      // Upload to RustFS

      const uploaded = await uploadAdmitCard(
        card.objectKey,
        pdf
      );

      checksum = uploaded.checksum;

      console.log(
        "PDF uploaded:",
        card.admitCardNo
      );

      // Test-only crash simulation

      if (
        process.env.SIMULATE_ADMIT_CRASH === "true"
      ) {
        console.log(
          "SIMULATED CRASH AFTER PDF UPLOAD"
        );

        process.exit(86);
      }
    }

    // Mark completed only if this worker owns the lock

    const completed =
      await prisma.admitCard.updateMany({
        where: {
          id: admitCardId,
          lockToken: token,
          status: "PROCESSING"
        },

        data: {
          status: "COMPLETED",
          checksum,
          generatedAt: new Date(),
          lockedAt: null,
          lockToken: null,
          lastError: null
        }
      });

    if (completed.count !== 1) {
      throw new Error("Worker lock expired");
    }

    return {
      success: true,
      admitCardNo: card.admitCardNo
    };

  } catch (error) {

    await prisma.admitCard.updateMany({
      where: {
        id: admitCardId,
        lockToken: token
      },

      data: {
        status: "FAILED",

        lastError:
          error instanceof Error
            ? error.message.slice(0, 500)
            : "Unknown generation error",

        lockedAt: null,
        lockToken: null
      }
    });

    throw error;
  }
}
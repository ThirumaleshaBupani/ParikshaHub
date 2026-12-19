import type { Prisma } from "@prisma/client";

type Database = Prisma.TransactionClient;

// Fetch confirmed candidates without allocations

export async function getEligibleCandidates(db: Database) {
  return db.application.findMany({
    where: {
      status: "CONFIRMED",
      seatAllocation: null,
    },

    select: {
      id: true,
      applicationNo: true,
      fullName: true,
      districtPref1: true,
      districtPref2: true,
      districtPref3: true,
      needsGroundFloor: true,
      needsScribe: true,
      createdAt: true,
    },

    orderBy: [
      { createdAt: "asc" },
      { applicationNo: "asc" },
    ],
  });
}

// Fetch active and unallocated examination seats

export async function getAvailableSeats(db: Database) {
  return db.examSeat.findMany({
    where: {
      isActive: true,
      allocation: null,

      capacity: {
        centre: {
          isActive: true,
        },
        shift: {
          isActive: true,
        },
      },
    },

    select: {
      id: true,
      seatNumber: true,
      isGroundFloor: true,
      supportsScribe: true,

      capacity: {
        select: {
          centre: {
            select: {
              id: true,
              centreCode: true,
              centreName: true,
              district: true,
            },
          },

          shift: {
            select: {
              id: true,
              shiftCode: true,
              shiftName: true,
              startTime: true,
              endTime: true,
            },
          },
        },
      },
    },

    orderBy: [
      {
        capacity: {
          centre: {
            centreCode: "asc",
          },
        },
      },
      {
        capacity: {
          shift: {
            startTime: "asc",
          },
        },
      },
      {
        capacity: {
          shift: {
            shiftCode: "asc",
          },
        },
      },
      { seatNumber: "asc" },
    ],
  });
}

// Generate allocation readiness summary

export async function getAllocationSummary(db: Database) {
  const [candidates, seats] = await Promise.all([
    getEligibleCandidates(db),
    getAvailableSeats(db),
  ]);

  return {
    eligibleCandidates: candidates.length,

    availableSeats: seats.length,

    groundFloorSeats: seats.filter(
      (seat) => seat.isGroundFloor
    ).length,

    scribeSeats: seats.filter(
      (seat) => seat.supportsScribe
    ).length,

    groundFloorCandidates: candidates.filter(
      (candidate) => candidate.needsGroundFloor
    ).length,

    scribeCandidates: candidates.filter(
      (candidate) => candidate.needsScribe
    ).length,
  };
}
import type {
  getEligibleCandidates,
  getAvailableSeats,
} from "./allocation.service.js";

type Candidate = Awaited<
  ReturnType<typeof getEligibleCandidates>
>[number];

type Seat = Awaited<
  ReturnType<typeof getAvailableSeats>
>[number];

type AllocationResult = {
  applicationId: string;
  applicationNo: string;
  seatId: string;
  seatNumber: string;
  centreCode: string;
  district: string;
  shift: string;
  preferenceRank: number;
};

// Calculate candidate priority

function getCandidatePriority(candidate: Candidate): number {
  if (
    candidate.needsGroundFloor &&
    candidate.needsScribe
  ) {
    return 1;
  }

  if (
    candidate.needsGroundFloor ||
    candidate.needsScribe
  ) {
    return 2;
  }

  return 3;
}

// Normalize district names

function normalizeDistrict(value: string): string {
  return value.trim().toLowerCase();
}

// Check seat eligibility

function isEligibleSeat(
  candidate: Candidate,
  seat: Seat
): boolean {
  if (
    candidate.needsGroundFloor &&
    !seat.isGroundFloor
  ) {
    return false;
  }

  if (
    candidate.needsScribe &&
    !seat.supportsScribe
  ) {
    return false;
  }

  return true;
}

// Preserve seats with unnecessary accessibility features

function getSeatCost(
  candidate: Candidate,
  seat: Seat
): number {
  let cost = 0;

  if (
    !candidate.needsGroundFloor &&
    seat.isGroundFloor
  ) {
    cost++;
  }

  if (
    !candidate.needsScribe &&
    seat.supportsScribe
  ) {
    cost++;
  }

  return cost;
}

// Main allocation algorithm

export function allocateSeats(
  candidates: Candidate[],
  availableSeats: Seat[]
) {
  const allocations: AllocationResult[] = [];

  const unallocated: {
    applicationId: string;
    applicationNo: string;
    reason: string;
  }[] = [];

  const usedSeats = new Set<string>();

  const processedCandidates = new Set<string>();

  // Sort candidates by priority

  const sortedCandidates = [...candidates].sort(
    (a, b) => {
      const priorityDifference =
        getCandidatePriority(a) -
        getCandidatePriority(b);

      if (priorityDifference !== 0) {
        return priorityDifference;
      }

      const timeDifference =
        a.createdAt.getTime() -
        b.createdAt.getTime();

      if (timeDifference !== 0) {
        return timeDifference;
      }

      return a.applicationNo.localeCompare(
        b.applicationNo
      );
    }
  );

  // Group seats by district

  const districtSeats = new Map<string, Seat[]>();

  for (const seat of availableSeats) {
    const district = normalizeDistrict(
      seat.capacity.centre.district
    );

    const seats = districtSeats.get(district) ?? [];

    seats.push(seat);

    districtSeats.set(district, seats);
  }

  // Process each candidate

  for (const candidate of sortedCandidates) {
    if (processedCandidates.has(candidate.id)) {
      continue;
    }

    processedCandidates.add(candidate.id);

    const preferences = [
      candidate.districtPref1,
      candidate.districtPref2,
      candidate.districtPref3,
    ];

    let allocated = false;

    // Check all district preferences

    for (let i = 0; i < preferences.length; i++) {
      const preference = preferences[i];

      if (!preference) {
        continue;
      }

      const district = normalizeDistrict(preference);

      const seats = districtSeats.get(district) ?? [];

      let selectedSeat: Seat | undefined;

      let minimumCost = Infinity;

      for (const seat of seats) {
        // Skip previously allocated seats

        if (usedSeats.has(seat.id)) {
          continue;
        }

        // Check accessibility requirements

        if (!isEligibleSeat(candidate, seat)) {
          continue;
        }

        const cost = getSeatCost(candidate, seat);

        if (cost < minimumCost) {
          minimumCost = cost;
          selectedSeat = seat;
        }

        // Best possible match found

        if (minimumCost === 0) {
          break;
        }
      }

      if (selectedSeat) {
        usedSeats.add(selectedSeat.id);

        allocations.push({
          applicationId: candidate.id,

          applicationNo: candidate.applicationNo,

          seatId: selectedSeat.id,

          seatNumber: selectedSeat.seatNumber,

          centreCode:
            selectedSeat.capacity.centre.centreCode,

          district:
            selectedSeat.capacity.centre.district,

          shift:
            selectedSeat.capacity.shift.shiftName,

          preferenceRank: i + 1,
        });

        allocated = true;

        break;
      }
    }

    // No eligible seat found

    if (!allocated) {
      unallocated.push({
        applicationId: candidate.id,
        applicationNo: candidate.applicationNo,
        reason: "NO_ELIGIBLE_SEAT_IN_PREFERENCES",
      });
    }
  }

  return {
    totalCandidates: processedCandidates.size,
    totalAllocated: allocations.length,
    totalUnallocated: unallocated.length,
    allocations,
    unallocated,
  };
}
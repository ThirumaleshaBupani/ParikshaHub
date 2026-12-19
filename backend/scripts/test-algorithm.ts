import { PrismaClient } from "@prisma/client";
import assert from "node:assert/strict";

import {
  getAvailableSeats,
} from "../src/services/allocation.service.js";

import {
  allocateSeats,
} from "../src/services/allocation.algorithm.js";

const prisma = new PrismaClient();

async function main() {
  console.log("Testing intelligent allocation...");

  const seats = await getAvailableSeats(prisma);

  const candidates = [
    {
      id: "TEST001",
      applicationNo: "APP001",
      fullName: "Ravi",
      districtPref1: "Hyderabad",
      districtPref2: "Warangal",
      districtPref3: "Karimnagar",
      needsGroundFloor: false,
      needsScribe: false,
      createdAt: new Date("2026-12-01"),
    },
    {
      id: "TEST002",
      applicationNo: "APP002",
      fullName: "Priya",
      districtPref1: "Hyderabad",
      districtPref2: "Warangal",
      districtPref3: "Karimnagar",
      needsGroundFloor: true,
      needsScribe: true,
      createdAt: new Date("2026-12-02"),
    },
    {
      id: "TEST003",
      applicationNo: "APP003",
      fullName: "Arjun",
      districtPref1: "Hyderabad",
      districtPref2: "Warangal",
      districtPref3: "Karimnagar",
      needsGroundFloor: true,
      needsScribe: false,
      createdAt: new Date("2026-12-03"),
    },
    {
      id: "TEST004",
      applicationNo: "APP004",
      fullName: "Sneha",
      districtPref1: "Chennai",
      districtPref2: "Warangal",
      districtPref3: "Hyderabad",
      needsGroundFloor: false,
      needsScribe: false,
      createdAt: new Date("2026-12-04"),
    },
    {
      id: "TEST005",
      applicationNo: "APP005",
      fullName: "Rahul",
      districtPref1: "Mumbai",
      districtPref2: "Delhi",
      districtPref3: "Pune",
      needsGroundFloor: false,
      needsScribe: false,
      createdAt: new Date("2026-12-05"),
    },
  ];

  const result = allocateSeats(candidates, seats);

  console.log("\nAllocation Results");

  console.table(result.allocations);

  console.log("\nUnallocated Candidates");

  console.table(result.unallocated);

  console.log("\nSummary");

  console.table({
    totalCandidates: result.totalCandidates,
    totalAllocated: result.totalAllocated,
    totalUnallocated: result.totalUnallocated,
  });

  // Verify allocation counts

  assert.equal(result.totalAllocated, 4);
  assert.equal(result.totalUnallocated, 1);

  console.log("PASS: Correct allocation count");

  // Verify duplicate prevention

  const seatIds = result.allocations.map(
    (allocation) => allocation.seatId
  );

  assert.equal(
    new Set(seatIds).size,
    seatIds.length
  );

  console.log("PASS: No duplicate seats");

  // Verify accessibility

  for (const allocation of result.allocations) {
    const candidate = candidates.find(
      (c) => c.id === allocation.applicationId
    );

    const seat = seats.find(
      (s) => s.id === allocation.seatId
    );

    assert.ok(candidate);
    assert.ok(seat);

    if (candidate.needsGroundFloor) {
      assert.ok(seat.isGroundFloor);
    }

    if (candidate.needsScribe) {
      assert.ok(seat.supportsScribe);
    }
  }

  console.log("PASS: Accessibility requirements");

  // Verify preference fallback

  const sneha = result.allocations.find(
    (a) => a.applicationNo === "APP004"
  );

  assert.equal(sneha?.preferenceRank, 2);
  assert.equal(sneha?.district, "Warangal");

  console.log("PASS: District preference fallback");

  // Verify unallocated candidate

  assert.equal(
    result.unallocated[0]?.applicationNo,
    "APP005"
  );

  console.log("PASS: Unallocated candidate handled");

  // Verify deterministic results

  const secondResult = allocateSeats(
    [...candidates].reverse(),
    seats
  );

  assert.deepEqual(result, secondResult);

  console.log("PASS: Deterministic allocation");

  // Verify capacity limit

  const limitedSeats = seats.filter(
    (seat) =>
      seat.capacity.centre.district === "Hyderabad" &&
      seat.isGroundFloor &&
      seat.supportsScribe
  ).slice(0, 1);

  const limitedResult = allocateSeats(
    candidates,
    limitedSeats
  );

  assert.equal(limitedResult.totalAllocated, 1);

  assert.equal(
    limitedResult.allocations[0]?.applicationNo,
    "APP002"
  );

  console.log("PASS: Capacity limit respected");
  console.log("PASS: Accessibility priority respected");

  console.log("\nALLOCATION ALGORITHM TEST PASSED");
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
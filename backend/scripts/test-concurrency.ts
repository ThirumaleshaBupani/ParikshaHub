import { PrismaClient } from "@prisma/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const prisma = new PrismaClient();

const BASE_URL = "http://localhost:5000/api/allocations";

const adminKey = process.env.ALLOCATION_ADMIN_KEY;

const testId = randomUUID().slice(0, 8);

const district = `TEST-${testId}`;

const centreCode = `TC-${testId}`;

const shiftCode = `TS-${testId}`;

const candidateIds = [
  randomUUID(),
  randomUUID(),
  randomUUID()
];

const centreId = randomUUID();
const shiftId = randomUUID();
const capacityId = randomUUID();

const seatIds = [
  randomUUID(),
  randomUUID()
];

async function setupTestData() {
  console.log("Creating temporary test data...");

  await prisma.$transaction(async (tx) => {
    await tx.examCentre.create({
      data: {
        id: centreId,
        centreCode,
        centreName: "Concurrency Test Centre",
        district,
        address: "Temporary Test Address",
        isActive: true
      }
    });

    await tx.examShift.create({
      data: {
        id: shiftId,
        shiftCode,
        shiftName: "Test Morning",
        startTime: new Date(
          "2027-01-15T09:00:00+05:30"
        ),
        endTime: new Date(
          "2027-01-15T12:00:00+05:30"
        ),
        isActive: true
      }
    });

    await tx.centreCapacity.create({
      data: {
        id: capacityId,
        centreId,
        shiftId
      }
    });

    // Create only two seats

    await tx.examSeat.createMany({
      data: [
        {
          id: seatIds[0]!,
          capacityId,
          seatNumber: "T001",
          isGroundFloor: true,
          supportsScribe: true,
          isActive: true
        },
        {
          id: seatIds[1]!,
          capacityId,
          seatNumber: "T002",
          isGroundFloor: false,
          supportsScribe: false,
          isActive: true
        }
      ]
    });

    // Three candidates competing for two seats

    for (let i = 0; i < 3; i++) {
      await tx.application.create({
        data: {
          id: candidateIds[i]!,
          applicationNo: `TEST-${testId}-${i}`,
          fullName: `Test Candidate ${i + 1}`,
          email: `test-${testId}-${i}@example.com`,
          dateOfBirth: new Date("2000-01-01"),

          districtPref1: district,
          districtPref2: `${district}-B`,
          districtPref3: `${district}-C`,

          needsGroundFloor: i === 0,
          needsScribe: i === 0,

          feeWaived: true,
          status: "CONFIRMED"
        }
      });
    }
  });

  console.log("PASS: Temporary candidates created");
  console.log("PASS: Two test seats created");
}

async function sendAllocationRequest() {
  const response = await fetch(`${BASE_URL}/run`, {
    method: "POST",

    headers: {
      "x-admin-key": adminKey!,
      "Content-Type": "application/json"
    },

    signal: AbortSignal.timeout(90000)
  });

  const result = await response.json() as {
    success: boolean;
    message: string;
    data?: {
      savedCount: number;
    };
  };

  if (!response.ok || !result.success) {
    throw new Error(
      `HTTP ${response.status}: ${result.message}`
    );
  }

  return result;
}

async function cleanup() {
  console.log("\nCleaning temporary test data...");

  await prisma.$transaction(async (tx) => {
    await tx.seatAllocation.deleteMany({
      where: {
        applicationId: {
          in: candidateIds
        }
      }
    });

    await tx.application.deleteMany({
      where: {
        id: {
          in: candidateIds
        }
      }
    });

    await tx.examSeat.deleteMany({
      where: {
        id: {
          in: seatIds
        }
      }
    });

    await tx.centreCapacity.deleteMany({
      where: {
        id: capacityId
      }
    });

    await tx.examShift.deleteMany({
      where: {
        id: shiftId
      }
    });

    await tx.examCentre.deleteMany({
      where: {
        id: centreId
      }
    });
  });

  console.log("PASS: Temporary test data removed");
}

async function main() {
  console.log("\nSCENARIO 2 CONCURRENCY TEST\n");

  assert.ok(
    adminKey,
    "ALLOCATION_ADMIN_KEY is missing from .env"
  );

  // Verify authentication before creating test data

  const health = await fetch(`${BASE_URL}/summary`, {
    headers: {
      "x-admin-key": adminKey
    }
  });

  assert.equal(
    health.status,
    200,
    "Allocation API authentication failed"
  );

  console.log("PASS: API authentication successful");

  // Avoid processing unrelated pending candidates

  const existingCandidates =
    await prisma.application.count({
      where: {
        status: "CONFIRMED",
        seatAllocation: null
      }
    });

  assert.equal(
    existingCandidates,
    0,
    "Existing eligible candidates found. Test stopped."
  );

  const originalCount =
    await prisma.seatAllocation.count();

  await setupTestData();

  try {
    console.log(
      "\nSending 5 simultaneous allocation requests..."
    );

    const responses = await Promise.allSettled(
      Array.from(
        { length: 5 },
        () => sendAllocationRequest()
      )
    );

    let totalSaved = 0;

    for (const [index, response] of responses.entries()) {
      if (response.status === "fulfilled") {
        const saved = response.value.data?.savedCount ?? 0;

        totalSaved += saved;

        console.log(
          `Request ${index + 1}: ${saved} seats saved`
        );
      } else {
        console.error(
          `Request ${index + 1} failed:`,
          response.reason
        );
      }
    }

    assert.equal(
      responses.filter(
        (r) => r.status === "fulfilled"
      ).length,
      5
    );

    console.log(
      "PASS: All 5 concurrent requests completed"
    );

    const allocations =
      await prisma.seatAllocation.findMany({
        where: {
          applicationId: {
            in: candidateIds
          }
        },

        include: {
          seat: true
        }
      });

    // Check capacity

    assert.equal(allocations.length, 2);
    assert.equal(totalSaved, 2);

    console.log("PASS: Capacity limit respected");

    // Check duplicate seats

    const uniqueSeats = new Set(
      allocations.map((a) => a.seatId)
    );

    assert.equal(uniqueSeats.size, 2);

    console.log("PASS: No duplicate seats");

    // Check duplicate candidates

    const uniqueCandidates = new Set(
      allocations.map((a) => a.applicationId)
    );

    assert.equal(uniqueCandidates.size, 2);

    console.log("PASS: No duplicate candidates");

    // Verify only test seats were allocated

    assert.ok(
      allocations.every(
        (a) => seatIds.includes(a.seatId)
      )
    );

    console.log("PASS: Correct examination centre");

    // Check accessibility priority

    const priorityCandidate = allocations.find(
      (a) => a.applicationId === candidateIds[0]
    );

    assert.ok(priorityCandidate);

    assert.equal(
      priorityCandidate.seat.isGroundFloor,
      true
    );

    assert.equal(
      priorityCandidate.seat.supportsScribe,
      true
    );

    console.log(
      "PASS: Accessibility priority respected"
    );

    // Verify one candidate remains unallocated

    const remaining =
      await prisma.application.count({
        where: {
          id: {
            in: candidateIds
          },
          seatAllocation: null
        }
      });

    assert.equal(remaining, 1);

    console.log(
      "PASS: Excess candidate remains unallocated"
    );

    // Test idempotency

    const repeat = await sendAllocationRequest();

    assert.equal(repeat.data?.savedCount, 0);

    console.log(
      "PASS: Repeated allocation prevented"
    );

    // Verify database count

    const finalCount =
      await prisma.seatAllocation.count();

    assert.equal(finalCount, originalCount + 2);

    console.log("PASS: Database consistency verified");

  } finally {
    await cleanup();
  }

  const restoredCount =
    await prisma.seatAllocation.count();

  assert.equal(restoredCount, originalCount);

  console.log(
    "PASS: Original allocation count preserved"
  );

  console.log(
    "\nSCENARIO 2 CONCURRENCY TEST PASSED"
  );
}

main()
  .catch((error) => {
    console.error("\nTEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
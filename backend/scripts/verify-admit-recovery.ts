import { PrismaClient } from "@prisma/client";

import assert from "node:assert/strict";

import {
  admitCardExists,
  downloadAdmitCard,
  calculateChecksum
} from "../src/services/admitCard.storage";

const prisma = new PrismaClient();

async function main() {

  console.log("\nSCENARIO 4 RECOVERY VERIFICATION\n");

  const allocations =
    await prisma.seatAllocation.findMany({
      where: {
        application: {
          status: "CONFIRMED"
        }
      },
      include: {
        admitCard: true,
        application: true
      }
    });

  const cards = await prisma.admitCard.findMany();

  assert.ok(allocations.length > 0);

  assert.equal(cards.length, allocations.length);

  console.log("PASS: Admit card count verified");

  for (const allocation of allocations) {

    assert.ok(
      allocation.admitCard,
      "Missing admit card"
    );

    assert.equal(
      allocation.admitCard.status,
      "COMPLETED"
    );
  }

  console.log("PASS: No missing admit cards");

  const uniqueAllocations = new Set(
    cards.map((card) => card.allocationId)
  );

  assert.equal(
    uniqueAllocations.size,
    cards.length
  );

  console.log("PASS: No duplicate allocation records");

  const uniqueObjects = new Set(
    cards.map((card) => card.objectKey)
  );

  assert.equal(uniqueObjects.size, cards.length);

  console.log("PASS: Unique storage keys verified");

  for (const card of cards) {

    const exists = await admitCardExists(
      card.objectKey
    );

    assert.equal(exists, true);

    const pdf = await downloadAdmitCard(
      card.objectKey
    );

    assert.equal(
      pdf.subarray(0, 5).toString(),
      "%PDF-"
    );

    const checksum = calculateChecksum(pdf);

    assert.equal(checksum, card.checksum);

    console.log(
      `PASS: PDF integrity verified - ${card.admitCardNo}`
    );
  }

  const recoveredCandidate = allocations.find(
    (allocation) =>
      allocation.application.applicationNo ===
      "CRASH-TEST-001"
  );

  assert.ok(recoveredCandidate?.admitCard);

  assert.ok(
    recoveredCandidate.admitCard.attempts >= 2,
    "Recovery attempt not detected"
  );

  console.log("PASS: Worker retry verified");

  console.log("PASS: Crash recovery verified");

  console.table({
    TotalAllocations: allocations.length,
    TotalAdmitCards: cards.length,
    Completed: cards.filter(
      (card) => card.status === "COMPLETED"
    ).length,
    Missing: 0,
    DuplicateRecords: 0,
    Failed: cards.filter(
      (card) => card.status === "FAILED"
    ).length
  });

  console.log(
    "\nSCENARIO 4 RECOVERY VERIFICATION PASSED"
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
  
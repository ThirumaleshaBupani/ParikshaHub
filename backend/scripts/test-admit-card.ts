import { PrismaClient } from "@prisma/client";

import { writeFileSync } from "node:fs";

import { join } from "node:path";

import { tmpdir } from "node:os";

import assert from "node:assert/strict";

import {
  generateAdmitCardPDF
} from "../src/services/admitCard.pdf";

const prisma = new PrismaClient();

async function main() {

  console.log("Starting admit card PDF test...");

  const allocation =
    await prisma.seatAllocation.findFirst({
      orderBy: {
        allocatedAt: "asc"
      },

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
    });

  if (!allocation) {
    throw new Error("No allocated candidate found");
  }

  console.log("PASS: Candidate allocation found");

  const centre = allocation.seat.capacity.centre;

  const shift = allocation.seat.capacity.shift;

  const pdf = await generateAdmitCardPDF({
    admitCardNo: `PH-AC-${allocation.id}`,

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

  assert.ok(pdf.length > 0);

  assert.equal(
    pdf.subarray(0, 5).toString(),
    "%PDF-"
  );

  console.log("PASS: PDF generated successfully");

  console.log("PASS: PDF header verified");

  const outputPath = join(
    tmpdir(),
    "sample-admit-card.pdf"
  );

  writeFileSync(outputPath, pdf);

  console.log("PDF size:", pdf.length, "bytes");

  console.log("PDF location:", outputPath);

  console.log("\nADMIT CARD PDF TEST PASSED");
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
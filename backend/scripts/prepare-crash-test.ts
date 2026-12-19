import { PrismaClient } from "@prisma/client";

import {
  enqueueAdmitCard,
  admitCardQueue
} from "../src/queues/admitCard.queue";

const prisma = new PrismaClient();

async function main() {

  console.log("Preparing crash recovery test...");

  const applicationNo = "CRASH-TEST-001";

  const existing = await prisma.application.findUnique({
    where: {
      applicationNo
    }
  });

  if (existing) {
    throw new Error(
      "Crash test candidate already exists. Check its status."
    );
  }

  const card = await prisma.$transaction(async (tx) => {

    const seat = await tx.examSeat.findFirst({
      where: {
        isActive: true,
        allocation: null,

        capacity: {
          centre: {
            district: "Hyderabad",
            isActive: true
          },

          shift: {
            isActive: true
          }
        }
      },

      orderBy: {
        seatNumber: "desc"
      }
    });

    if (!seat) {
      throw new Error("No available test seat");
    }

    const candidate = await tx.application.create({
      data: {
        applicationNo,

        fullName: "Crash Recovery Test Candidate",

        email: "crash-test-001@example.com",

        dateOfBirth: new Date("2000-01-01"),

        districtPref1: "Hyderabad",
        districtPref2: "Warangal",
        districtPref3: "Karimnagar",

        needsGroundFloor: false,
        needsScribe: false,

        feeWaived: true,
        status: "CONFIRMED"
      }
    });

    const allocation = await tx.seatAllocation.create({
      data: {
        applicationId: candidate.id,
        seatId: seat.id,
        preferenceRank: 1
      }
    });

    return tx.admitCard.create({
      data: {
        allocationId: allocation.id,

        admitCardNo:
          `PH-AC-${allocation.id}`,

        objectKey:
          `admit-cards/${allocation.id}.pdf`,

        status: "PENDING"
      }
    });
  });

  await enqueueAdmitCard(card.id);

  console.log("PASS: Test candidate created");

  console.log("PASS: Test seat allocated");

  console.log("PASS: Admit card job submitted");

  console.log("Admit Card ID:", card.id);

  console.log("\nCRASH TEST READY");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await admitCardQueue.close();
    await prisma.$disconnect();
  });
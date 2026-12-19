import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const centres = [
  {
    centreCode: "C001",
    centreName: "Hyderabad Exam Centre 1",
    district: "Hyderabad",
    address: "Madhapur, Hyderabad",
    capacity: 100,
  },
  {
    centreCode: "C002",
    centreName: "Hyderabad Exam Centre 2",
    district: "Hyderabad",
    address: "Kukatpally, Hyderabad",
    capacity: 80,
  },
  {
    centreCode: "C003",
    centreName: "Warangal Exam Centre",
    district: "Warangal",
    address: "Hanamkonda, Warangal",
    capacity: 100,
  },
  {
    centreCode: "C004",
    centreName: "Karimnagar Exam Centre",
    district: "Karimnagar",
    address: "Karimnagar",
    capacity: 60,
  },
  {
    centreCode: "C005",
    centreName: "Nizamabad Exam Centre",
    district: "Nizamabad",
    address: "Nizamabad",
    capacity: 60,
  },
];

const shifts = [
  {
    shiftCode: "SHIFT_01",
    shiftName: "Morning",
    startTime: new Date("2027-01-10T09:00:00+05:30"),
    endTime: new Date("2027-01-10T12:00:00+05:30"),
  },
  {
    shiftCode: "SHIFT_02",
    shiftName: "Afternoon",
    startTime: new Date("2027-01-10T14:00:00+05:30"),
    endTime: new Date("2027-01-10T17:00:00+05:30"),
  },
];

async function main() {
  console.log("Starting examination data seeding...");

  await prisma.$transaction(
    async (tx) => {
      const savedShifts = [];

      // Create examination shifts

      for (const shift of shifts) {
        const savedShift = await tx.examShift.upsert({
          where: {
            shiftCode: shift.shiftCode,
          },
          update: {},
          create: shift,
        });

        savedShifts.push(savedShift);

        console.log(`Shift ready: ${savedShift.shiftName}`);
      }

      // Create examination centres

      for (const centre of centres) {
        const { capacity, ...centreData } = centre;

        const savedCentre = await tx.examCentre.upsert({
          where: {
            centreCode: centre.centreCode,
          },
          update: {},
          create: centreData,
        });

        console.log(`Centre ready: ${savedCentre.centreName}`);

        // Connect each centre with both shifts

        for (const shift of savedShifts) {
          const centreCapacity =
            await tx.centreCapacity.upsert({
              where: {
                centreId_shiftId: {
                  centreId: savedCentre.id,
                  shiftId: shift.id,
                },
              },
              update: {},
              create: {
                centreId: savedCentre.id,
                shiftId: shift.id,
              },
            });

          const seats = [];

          // Generate individual examination seats

          for (let i = 1; i <= capacity; i++) {
            seats.push({
              capacityId: centreCapacity.id,

              seatNumber:
                "S" + String(i).padStart(3, "0"),

              isGroundFloor:
                i <= Math.floor(capacity * 0.2),

              supportsScribe:
                i <= Math.floor(capacity * 0.1),

              isActive: true,
            });
          }

          const result = await tx.examSeat.createMany({
            data: seats,
            skipDuplicates: true,
          });

          console.log(
            `${savedCentre.centreCode} | ` +
            `${shift.shiftName} | ` +
            `${result.count} new seats`
          );
        }
      }
    },
    {
      maxWait: 10000,
      timeout: 60000,
    }
  );

  // Verify seeded examination data

  const capacityFilter = {
    centre: {
      centreCode: {
        in: centres.map((c) => c.centreCode),
      },
    },
    shift: {
      shiftCode: {
        in: shifts.map((s) => s.shiftCode),
      },
    },
  };

  const seatFilter = {
    capacity: capacityFilter,
    isActive: true,
  };

  const [
    totalCentres,
    totalShifts,
    totalCapacities,
    totalSeats,
    groundFloorSeats,
    scribeSeats,
  ] = await Promise.all([
    prisma.examCentre.count({
      where: {
        centreCode: {
          in: centres.map((c) => c.centreCode),
        },
      },
    }),

    prisma.examShift.count({
      where: {
        shiftCode: {
          in: shifts.map((s) => s.shiftCode),
        },
      },
    }),

    prisma.centreCapacity.count({
      where: capacityFilter,
    }),

    prisma.examSeat.count({
      where: seatFilter,
    }),

    prisma.examSeat.count({
      where: {
        ...seatFilter,
        isGroundFloor: true,
      },
    }),

    prisma.examSeat.count({
      where: {
        ...seatFilter,
        supportsScribe: true,
      },
    }),
  ]);

  console.log("\n----- SEED SUMMARY -----");

  console.table({
    Centres: totalCentres,
    Shifts: totalShifts,
    CentreCapacities: totalCapacities,
    TotalSeats: totalSeats,
    GroundFloorSeats: groundFloorSeats,
    ScribeSeats: scribeSeats,
  });

  if (
    totalCentres !== 5 ||
    totalShifts !== 2 ||
    totalCapacities !== 10 ||
    totalSeats !== 800 ||
    groundFloorSeats !== 160 ||
    scribeSeats !== 80
  ) {
    throw new Error("Seed verification failed");
  }

  console.log("SEEDING COMPLETED SUCCESSFULLY");
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
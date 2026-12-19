import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {

  const cards = await prisma.admitCard.findMany({
    select: {
      admitCardNo: true,
      status: true,
      attempts: true,
      generatedAt: true,
      lastError: true
    }
  });

  console.table(cards);

  console.table({
    Total: cards.length,

    Pending: cards.filter(
      (c) => c.status === "PENDING"
    ).length,

    Processing: cards.filter(
      (c) => c.status === "PROCESSING"
    ).length,

    Completed: cards.filter(
      (c) => c.status === "COMPLETED"
    ).length,

    Failed: cards.filter(
      (c) => c.status === "FAILED"
    ).length
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
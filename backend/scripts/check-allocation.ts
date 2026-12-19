import { PrismaClient } from "@prisma/client";

import {
  getAllocationSummary,
} from "../src/services/allocation.service.js";

const prisma = new PrismaClient();

async function main() {
  console.log("Checking allocation service...");

  const summary = await getAllocationSummary(prisma);

  console.table(summary);

  console.log("Allocation service executed successfully");
}

main()
  .catch((error) => {
    console.error("Allocation service failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
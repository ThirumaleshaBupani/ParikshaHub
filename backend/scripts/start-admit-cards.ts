import prisma from "../src/config/prisma";

import {
  prepareAdmitCards
} from "../src/services/admitCard.service";

import {
  admitCardQueue
} from "../src/queues/admitCard.queue";

async function main() {

  console.log("Preparing admit card jobs...");

  const result = await prepareAdmitCards();

  console.log(
    "Eligible generation jobs:",
    result.eligibleJobs
  );

  console.log("ADMIT CARD JOBS SUBMITTED");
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
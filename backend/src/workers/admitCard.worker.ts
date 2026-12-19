import { Worker } from "bullmq";

import prisma from "../config/prisma";

import {
  queueConnection
} from "../config/queueConnection";

import {
  ADMIT_CARD_QUEUE,
  admitCardQueue
} from "../queues/admitCard.queue";

import {
  ensureAdmitCardBucket
} from "../config/storage";

import {
  processAdmitCard,
  recoverAdmitCards,
  LEASE_MS
} from "../services/admitCard.service";

async function main() {

  await ensureAdmitCardBucket();

  const worker = new Worker(
    ADMIT_CARD_QUEUE,

    async (job) => {

      console.log(
        "Processing job:",
        job.id
      );

      return processAdmitCard(
        job.data.admitCardId
      );
    },

    {
      connection: queueConnection,

      concurrency: 3,

      lockDuration: 30000,

      stalledInterval: 15000,

      maxStalledCount: 3
    }
  );

  worker.on("completed", (job, result) => {
    console.log(
      "Job finished:",
      job.id,
      result
    );
  });

  worker.on("failed", (job, error) => {
    console.error(
      "Job failed:",
      job?.id,
      error.message
    );
  });

  worker.on("error", (error) => {
    console.error("Worker error:", error.message);
  });

  // Recover unfinished jobs at startup

  async function recover() {

    const staleTime = new Date(
      Date.now() - LEASE_MS
    );

    // Mark exhausted abandoned attempts for review

    await prisma.admitCard.updateMany({
      where: {
        status: "PROCESSING",

        lockedAt: {
          lt: staleTime
        },

        attempts: {
          gte: 5
        }
      },

      data: {
        status: "FAILED",
        lockedAt: null,
        lockToken: null,
        lastError: "Maximum attempts exhausted"
      }
    });

    const result = await recoverAdmitCards();

    if (result.eligibleJobs > 0) {
      console.log(
        "Recovery jobs found:",
        result.eligibleJobs
      );
    }
  }

  await recover();

  // Scan for unfinished jobs every 15 seconds

  const timer = setInterval(() => {

    recover().catch((error) => {
      console.error("Recovery error:", error.message);
    });

  }, 15000);

  console.log("ADMIT CARD WORKER STARTED");

  console.log(
    "Waiting for admit card generation jobs..."
  );

  async function shutdown() {

    clearInterval(timer);

    await worker.close();

    await admitCardQueue.close();

    await prisma.$disconnect();

    process.exit(0);
  }

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error("Worker startup failed:", error);
  process.exit(1);
});
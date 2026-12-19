import { Worker } from "bullmq";
import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";
import prisma from "../config/prisma";

dotenv.config({
  path: path.resolve(__dirname, "../../../.env")
});

const eventSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.literal("PAYMENT_SUCCESS"),
  version: z.literal(1),
  requestId: z.string(),
  payload: z.object({
    applicationNo: z.string(),
    paymentId: z.string().uuid(),
    transactionId: z.string(),
    amount: z.literal(50000),
    currency: z.literal("INR")
  })
});

const worker = new Worker(
  "payment-events",

  async (job) => {
    console.log("Received job:", job.id);

    const event = eventSchema.parse(job.data);

    const { applicationNo, paymentId } = event.payload;

    console.log("Application Number:", applicationNo);
    console.log("Payment ID:", paymentId);

    const updated = await prisma.application.updateMany({
      where: {
        applicationNo,
        status: "PENDING_PAYMENT",
        feeWaived: false
      },
      data: {
        status: "CONFIRMED"
      }
    });

    if (updated.count === 1) {
      console.log(
        "Application confirmed successfully:",
        applicationNo
      );

      return {
        success: true,
        applicationNo,
        status: "CONFIRMED"
      };
    }

    const application = await prisma.application.findUnique({
      where: { applicationNo }
    });

    if (!application) {
      throw new Error(
        `Application not found: ${applicationNo}`
      );
    }

    if (
      application.status === "CONFIRMED" &&
      !application.feeWaived
    ) {
      console.log("Duplicate event ignored");

      return {
        success: true,
        message: "Already confirmed"
      };
    }

    throw new Error("Application is not eligible");
  },

  {
    connection: {
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: Number(process.env.REDIS_PORT || 6379)
    },
    concurrency: 5
  }
);

worker.on("completed", (job) => {
  console.log("Job completed:", job.id);
});

worker.on("failed", (job, error) => {
  console.error("Job failed:", job?.id, error.message);
});

worker.on("error", (error) => {
  console.error("Worker error:", error.message);
});

console.log("Application Payment Consumer started");
import { Queue } from "bullmq";
import dotenv from "dotenv";
import path from "node:path";
import prisma from "../config/prisma";

dotenv.config({
  path: path.resolve(__dirname, "../../../.env")
});

const paymentQueue = new Queue("payment-events", {
  connection: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT || 6379)
  }
});

let processing = false;

async function publishEvents() {
  if (processing) return;

  processing = true;

  try {
    const events = await prisma.outboxEvent.findMany({
      where: {
        publishedAt: null,
        eventType: "PAYMENT_SUCCESS"
      },
      orderBy: {
        createdAt: "asc"
      },
      take: 50
    });

    for (const event of events) {
      try {
        await paymentQueue.add(
          event.eventType,
          {
            eventId: event.id,
            eventType: event.eventType,
            version: event.version,
            payload: event.payload,
            requestId: event.requestId
          },
          {
            jobId: event.id,
            attempts: 5,
            backoff: {
              type: "exponential",
              delay: 2000
            },
            removeOnComplete: false,
            removeOnFail: false
          }
        );

        await prisma.outboxEvent.update({
          where: {
            id: event.id
          },
          data: {
            publishedAt: new Date()
          }
        });

        console.log(
          "Event published:",
          event.eventType,
          event.id
        );

      } catch (error) {
        console.error("Event publishing failed:", error);

        await prisma.outboxEvent.update({
          where: {
            id: event.id
          },
          data: {
            attempts: {
              increment: 1
            }
          }
        });
      }
    }
  } catch (error) {
    console.error("Outbox worker error:", error);
  } finally {
    processing = false;
  }
}

console.log("Payment Outbox Worker started");

setInterval(() => {
  void publishEvents();
}, 3000);

void publishEvents();
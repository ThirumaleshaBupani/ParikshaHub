import { Queue } from "bullmq";

import {
  queueConnection
} from "../config/queueConnection";

export const ADMIT_CARD_QUEUE = "admit-card-generation";

export const admitCardQueue = new Queue(
  ADMIT_CARD_QUEUE,
  {
    connection: queueConnection,

    defaultJobOptions: {
      attempts: 5,

      backoff: {
        type: "exponential",
        delay: 2000
      },

      removeOnComplete: true,
      removeOnFail: true
    }
  }
);

export async function enqueueAdmitCard(
  admitCardId: string
) {
  return admitCardQueue.add(
    "generate-admit-card",

    { admitCardId },

    {
      jobId: `admit-${admitCardId}`
    }
  );
}
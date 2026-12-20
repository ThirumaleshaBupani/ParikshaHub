import express from "express";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

const app = express();

app.use(express.json());

const PORT = 5002;

// Store simulated transactions permanently
const db = new DatabaseSync(
  process.env.GATEWAY_DB_PATH || "gateway.db"
);
db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    idempotencyKey TEXT PRIMARY KEY,
    paymentId TEXT UNIQUE NOT NULL,
    transactionId TEXT UNIQUE NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL
  )
`);

// Persistent callback delivery queue
db.exec(`
  CREATE TABLE IF NOT EXISTS callback_jobs (
    id TEXT PRIMARY KEY,
    paymentId TEXT NOT NULL,
    transactionId TEXT NOT NULL,
    gatewayEventId TEXT NOT NULL,
    deliverAt INTEGER NOT NULL,
    attempts INTEGER DEFAULT 0,
    delivered INTEGER DEFAULT 0
  )
`);

const CALLBACK_URL =
  process.env.PAYMENT_CALLBACK_URL ||
  "http://127.0.0.1:5001/api/payments/callback";

const duplicateDelay = Number(
  process.env.DUPLICATE_DELAY_MS || 3600000
);

function scheduleCallbacks(
  paymentId: string,
  transactionId: string
) {
  const eventId = `EVENT-${transactionId}`;

  const insertJob = db.prepare(`
    INSERT OR IGNORE INTO callback_jobs
    (id, paymentId, transactionId, gatewayEventId, deliverAt)
    VALUES (?, ?, ?, ?, ?)
  `);

  const now = Date.now();

  // First success callback
  insertJob.run(
    `${transactionId}-first`,
    paymentId,
    transactionId,
    eventId,
    now + 2000
  );

  // Delayed duplicate callback
  insertJob.run(
    `${transactionId}-duplicate`,
    paymentId,
    transactionId,
    eventId,
    now + 2000 + duplicateDelay
  );
}

// Recover missing jobs after a restart
const existingTransactions = db.prepare(`
  SELECT paymentId, transactionId
  FROM transactions
  WHERE status = 'SUCCESS'
`).all();

for (const transaction of existingTransactions) {
  scheduleCallbacks(
    String(transaction.paymentId),
    String(transaction.transactionId)
  );
}

let processing = false;

async function processCallbacks() {
  if (processing) return;

  processing = true;

  try {
    const jobs = db.prepare(`
      SELECT * FROM callback_jobs
      WHERE delivered = 0
      AND deliverAt <= ?
      AND attempts < 10
      ORDER BY deliverAt
      LIMIT 20
    `).all(Date.now());

    for (const job of jobs) {
      try {
        const response = await fetch(CALLBACK_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            paymentId: job.paymentId,
            transactionId: job.transactionId,
            gatewayEventId: job.gatewayEventId,
            status: "SUCCESS"
          }),
          signal: AbortSignal.timeout(5000)
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();

        db.prepare(`
          UPDATE callback_jobs
          SET delivered = 1
          WHERE id = ?
        `).run(job.id);

        console.log("Callback delivered:", result);

      } catch (error) {
        const attempts = Number(job.attempts) + 1;

        const delay = Math.min(
          1000 * Math.pow(2, attempts),
          60000
        );

        db.prepare(`
          UPDATE callback_jobs
          SET attempts = ?, deliverAt = ?
          WHERE id = ?
        `).run(
          attempts,
          Date.now() + delay,
          job.id
        );

        console.error(
          "Callback delivery failed:",
          job.id,
          error
        );
      }
    }
  } finally {
    processing = false;
  }
}

const chargeSchema = z.object({
  paymentId: z.string().uuid(),
  idempotencyKey: z.string().min(1),
  amount: z.literal(50000),
  simulateTimeout: z.boolean().default(false)
});

setInterval(() => {
  processCallbacks().catch(console.error);
}, 1000);

// Health check
app.get("/health", (req, res) => {
  res.json({
    status: "UP",
    service: "Payment Gateway Simulator"
  });
});

// Simulate payment
app.post("/charge", (req, res) => {
  const validation = chargeSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Invalid payment details"
    });
  }

  const {
    paymentId,
    idempotencyKey,
    amount,
    simulateTimeout
  } = validation.data;

  const transactionId = `TXN-${randomUUID()}`;

  const result = db.prepare(`
    INSERT INTO transactions
    (idempotencyKey, paymentId, transactionId, amount, status)
    VALUES (?, ?, ?, ?, 'SUCCESS')
    ON CONFLICT DO NOTHING
  `).run(
    idempotencyKey,
    paymentId,
    transactionId,
    amount
  );

  const transaction = db.prepare(`
    SELECT * FROM transactions
    WHERE idempotencyKey = ?
  `).get(idempotencyKey);

  if (
    !transaction ||
    transaction.paymentId !== paymentId ||
    transaction.amount !== amount
  ) {
    return res.status(409).json({
      message: "Conflicting payment details"
    });
  }

  scheduleCallbacks(
  paymentId,
  String(transaction.transactionId)
);

  if (result.changes === 0) {
    return res.status(200).json({
      message: "Existing transaction returned",
      transaction
    });
  }

  console.log("Simulated payment successful:", transactionId);

  if (simulateTimeout) {
    return res.status(504).json({
      message: "Gateway timeout"
    });
  }

  return res.status(201).json({
    message: "Payment successful",
    transaction
  });
});

// Check payment status
app.get("/status/:paymentId", (req, res) => {
  const transaction = db.prepare(`
    SELECT * FROM transactions
    WHERE paymentId = ?
  `).get(req.params.paymentId);

  if (!transaction) {
    return res.status(404).json({
      message: "Transaction not found"
    });
  }

  return res.json(transaction);
});

app.get("/callbacks", (req, res) => {
  const callbacks = db.prepare(`
    SELECT * FROM callback_jobs
    ORDER BY deliverAt
  `).all();

  res.json({
    totalCallbacks: callbacks.length,
    callbacks
  });
});

// Check total simulated charges
app.get("/transactions", (req, res) => {
  const transactions = db.prepare(`
    SELECT * FROM transactions
  `).all();

  res.json({
    totalTransactions: transactions.length,
    transactions
  });
});

app.listen(PORT, process.env.BIND_HOST || "127.0.0.1", () => {
  console.log(
    `Payment Gateway running on http://localhost:${PORT}`
  );
});
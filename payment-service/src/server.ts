import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import { randomUUID } from "node:crypto";
import paymentRoutes from "./routes/payment.routes";

dotenv.config({
  path: path.resolve(__dirname, "../../.env")
});

const app = express();

const PORT = Number(process.env.PAYMENT_PORT || 5001);

app.use(express.json());

app.use((req, res, next) => {
  const requestId = randomUUID();

  res.locals.requestId = requestId;

  res.setHeader("X-Request-ID", requestId);

  console.log(`[${requestId}] ${req.method} ${req.path}`);

  next();
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "UP",
    service: "Payment Service",
    requestId: res.locals.requestId
  });
});

app.use("/api/payments", paymentRoutes);

app.listen(PORT, process.env.BIND_HOST || "127.0.0.1", () => {
  console.log(
    `Payment service running on http://localhost:${PORT}`
  );
});


import express, { Request, Response } from "express";
import dotenv from "dotenv";
import path from "node:path";
import { randomUUID } from "node:crypto";
import applicationRoutes from "./routes/application.routes";
import allocationRoutes from "./routes/allocation.routes";
import answerSheetRoutes from "./routes/answerSheet.routes";

dotenv.config({
  path: path.resolve(__dirname, "../../.env")
});

const app = express();

const PORT = Number(process.env.PORT || 5000);

// Parse JSON request bodies
app.use(express.json());

// Assign a unique ID to every request
app.use((req, res, next) => {
  const requestId = randomUUID();

  res.locals.requestId = requestId;
  res.setHeader("X-Request-ID", requestId);

  console.log(`[${requestId}] ${req.method} ${req.path}`);

  next();
});

// Home API
app.get("/", (req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "Welcome to ParikshaHub"
  });
});

// Health check API
app.get("/health", (req: Request, res: Response) => {
  res.status(200).json({
    status: "UP",
    service: "ParikshaHub API",
    timestamp: new Date().toISOString(),
    requestId: res.locals.requestId
  });
});

app.use("/api/applications", applicationRoutes);
app.use("/api/allocations", allocationRoutes);
app.use("/api/uploads", answerSheetRoutes);

// Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
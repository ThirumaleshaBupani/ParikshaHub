import express, { Router } from "express";

import {
  initUploadController,
  uploadChunkController,
  uploadStatusController,
  completeUploadController
} from "../controllers/answerSheet.controller";

import {
  allocationAuth
} from "../middleware/allocationAuth";

const router = Router();

// Reuse existing admin authorization

router.use(allocationAuth);

// Initialize upload

router.post(
  "/init",
  initUploadController
);

// Upload binary chunk

router.put(
  "/:uploadId/chunks/:chunkNumber",

  express.raw({
    type: "application/octet-stream",
    limit: "1mb"
  }),

  uploadChunkController
);

// Check upload status

router.get(
  "/:uploadId/status",
  uploadStatusController
);

// Merge uploaded chunks

router.post(
  "/:uploadId/complete",
  completeUploadController
);

export default router;
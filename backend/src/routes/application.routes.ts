import { Router } from "express";

import {
  allocationSummary,
  executeAllocation,
  getAllAllocations,
  getCandidateAllocation
} from "../controllers/allocation.controller";

import {
  allocationAuth
} from "../middleware/allocationAuth";

const router = Router();

// Protect allocation endpoints
router.use(allocationAuth);

// Allocation summary
router.get("/summary", allocationSummary);

// Execute allocation
router.post("/run", executeAllocation);

// Fetch all allocations
router.get("/", getAllAllocations);

// Fetch individual allocation
router.get(
  "/:applicationId",
  getCandidateAllocation
);

export default router;
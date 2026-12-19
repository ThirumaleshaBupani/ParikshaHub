import type { Request, Response } from "express";

import prisma from "../config/prisma";

import {
  getAllocationSummary
} from "../services/allocation.service";

import {
  runSeatAllocation
} from "../services/allocation.persistence";

// GET allocation summary

export async function allocationSummary(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const summary = await getAllocationSummary(prisma);

    res.status(200).json({
      success: true,
      message: "Allocation summary fetched successfully",
      data: summary,
      requestId: res.locals.requestId
    });
  } catch (error) {
    console.error("Summary error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch allocation summary",
      requestId: res.locals.requestId
    });
  }
}

// POST run seat allocation

export async function executeAllocation(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const result = await runSeatAllocation(prisma);

    res.status(200).json({
      success: true,
      message: "Seat allocation completed successfully",
      data: {
        totalCandidates: result.totalCandidates,
        totalAllocated: result.totalAllocated,
        totalUnallocated: result.totalUnallocated,
        savedCount: result.savedCount,
        allocations: result.allocations,
        unallocated: result.unallocated
      },
      requestId: res.locals.requestId
    });
  } catch (error) {
    console.error("Allocation error:", error);

    res.status(500).json({
      success: false,
      message: "Seat allocation failed",
      requestId: res.locals.requestId
    });
  }
}

// Shared selection for allocation details

const allocationDetails = {
  application: {
    select: {
      applicationNo: true,
      fullName: true
    }
  },
  seat: {
    select: {
      seatNumber: true,
      isGroundFloor: true,
      supportsScribe: true,

      capacity: {
        select: {
          centre: {
            select: {
              centreCode: true,
              centreName: true,
              district: true,
              address: true
            }
          },
          shift: {
            select: {
              shiftName: true,
              startTime: true,
              endTime: true
            }
          }
        }
      }
    }
  }
} as const;

// GET all allocations with pagination

export async function getAllAllocations(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid page or limit",
        requestId: res.locals.requestId
      });

      return;
    }

    const [allocations, total] = await Promise.all([
      prisma.seatAllocation.findMany({
        include: allocationDetails,

        orderBy: [
          { allocatedAt: "desc" },
          { id: "asc" }
        ],

        skip: (page - 1) * limit,
        take: limit
      }),

      prisma.seatAllocation.count()
    ]);

    res.status(200).json({
      success: true,
      total,
      page,
      limit,
      data: allocations,
      requestId: res.locals.requestId
    });
  } catch (error) {
    console.error("Fetch allocations error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch allocations",
      requestId: res.locals.requestId
    });
  }
}

// GET individual candidate allocation

export async function getCandidateAllocation(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const applicationId = req.params.applicationId;

    if (
      typeof applicationId !== "string" ||
      !applicationId.trim()
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid application ID",
        requestId: res.locals.requestId
      });

      return;
    }

    const allocation =
      await prisma.seatAllocation.findUnique({
        where: {
          applicationId
        },

        include: allocationDetails
      });

    if (!allocation) {
      res.status(404).json({
        success: false,
        message: "Allocation not found",
        requestId: res.locals.requestId
      });

      return;
    }

    res.status(200).json({
      success: true,
      data: allocation,
      requestId: res.locals.requestId
    });
  } catch (error) {
    console.error("Candidate allocation error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch candidate allocation",
      requestId: res.locals.requestId
    });
  }
}
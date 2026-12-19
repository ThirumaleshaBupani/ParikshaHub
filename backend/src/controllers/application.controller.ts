import { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import prisma from "../config/prisma";

const applicationSchema = z.object({
  fullName: z.string().trim().min(3).max(100),
  email: z.string().trim().email(),
  dateOfBirth: z.string().date(),
  districtPref1: z.string().trim().min(1),
  districtPref2: z.string().trim().min(1),
  districtPref3: z.string().trim().min(1),
  needsGroundFloor: z.boolean().default(false),
  needsScribe: z.boolean().default(false)
}).strict();

export const registerApplication = async (
  req: Request,
  res: Response
) => {
  try {
    const validation = applicationSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        errors: validation.error.issues
      });
    }

    const data = validation.data;

    const districts = [
      data.districtPref1.toLowerCase(),
      data.districtPref2.toLowerCase(),
      data.districtPref3.toLowerCase()
    ];

    if (new Set(districts).size !== 3) {
      return res.status(400).json({
        success: false,
        message: "Choose three different districts"
      });
    }

    const dob = new Date(data.dateOfBirth);

    if (dob >= new Date()) {
      return res.status(400).json({
        success: false,
        message: "Date of birth must be in the past"
      });
    }

    const applicationNo = `PH-${randomUUID()}`;

    const application = await prisma.application.create({
      data: {
        applicationNo,
        fullName: data.fullName,
        email: data.email.toLowerCase(),
        dateOfBirth: dob,
        districtPref1: data.districtPref1,
        districtPref2: data.districtPref2,
        districtPref3: data.districtPref3,
        needsGroundFloor: data.needsGroundFloor,
        needsScribe: data.needsScribe
      }
    });

    return res.status(201).json({
      success: true,
      message: "Application registered successfully",
      applicationNo: application.applicationNo,
      status: application.status,
      requestId: res.locals.requestId
    });

  } catch (error) {
    console.error("Registration failed", res.locals.requestId);

    return res.status(500).json({
      success: false,
      message: "Unable to register application",
      requestId: res.locals.requestId
    });
  }
};
import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "../config/prisma";

const paymentSchema = z.object({
  applicationNo: z.string().regex(
    /^PH-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  )
}).strict();

export const initiatePayment = async (
  req: Request,
  res: Response
) => {
  const validation = paymentSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid application number"
    });
  }

  const applicationNo =
    validation.data.applicationNo.toLowerCase()
      .replace(/^ph-/, "PH-");

  const idempotencyKey = `EXAM-FEE-${applicationNo}`;

  const requestId = res.locals.requestId;

  try {
    const payment = await prisma.$transaction(async (tx) => {
      const newPayment = await tx.payment.create({
        data: {
          applicationNo,
          idempotencyKey,
          amount: 50000,
          currency: "INR",
          status: "PENDING",
          requestId
        }
      });

      await tx.outboxEvent.create({
        data: {
          eventType: "PAYMENT_INITIATED",
          aggregateId: newPayment.id,
          dedupeKey: `PAYMENT_INITIATED-${newPayment.id}`,
          requestId,
          payload: {
            paymentId: newPayment.id,
            applicationNo,
            amount: 50000,
            currency: "INR",
            idempotencyKey
          }
        }
      });

      return newPayment;
    });

    return res.status(201).json({
      success: true,
      message: "Payment initiated successfully",
      paymentId: payment.id,
      applicationNo: payment.applicationNo,
      amount: payment.amount / 100,
      currency: payment.currency,
      status: payment.status,
      requestId
    });

  } catch (error) {

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existingPayment = await prisma.payment.findUnique({
        where: { applicationNo }
      });

      if (existingPayment) {
        return res.status(200).json({
          success: true,
          message: "Existing payment returned",
          paymentId: existingPayment.id,
          applicationNo: existingPayment.applicationNo,
          amount: existingPayment.amount / 100,
          currency: existingPayment.currency,
          status: existingPayment.status,
          requestId
        });
      }
    }

    console.error("Payment initiation failed", requestId);
    console.error("Actual error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to initiate payment",
      requestId
    });
  }
};
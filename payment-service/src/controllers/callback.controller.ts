import { Request, Response } from "express";
import { z } from "zod";
import prisma from "../config/prisma";

const callbackSchema = z.object({
  paymentId: z.string().uuid(),
  transactionId: z.string().min(1),
  gatewayEventId: z.string().min(1),
  status: z.literal("SUCCESS")
});

export const paymentCallback = async (
  req: Request,
  res: Response
) => {
  try {
    const validation = callbackSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: "Invalid callback data"
      });
    }

    const {
      paymentId,
      transactionId,
      gatewayEventId,
      status
    } = validation.data;

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId }
    });

    if (!payment) {
      return res.status(404).json({
        message: "Payment not found"
      });
    }

    // Verify transaction with the gateway simulator
    const gatewayResponse = await fetch(
      `${process.env.GATEWAY_URL || "http://127.0.0.1:5002"}/status/${paymentId}`,
      { signal: AbortSignal.timeout(5000) }
    );

    if (!gatewayResponse.ok) {
      return res.status(503).json({
        message: "Gateway verification unavailable"
      });
    }

    const gateway = await gatewayResponse.json();

    if (
      gateway.transactionId !== transactionId ||
      gateway.status !== "SUCCESS" ||
      gateway.amount !== payment.amount ||
      gateway.paymentId !== payment.id ||
      gateway.idempotencyKey !== payment.idempotencyKey
    ) {
      return res.status(409).json({
        message: "Gateway transaction mismatch"
      });
    }

    const processed = await prisma.$transaction(
      async (tx) => {

        const updated = await tx.payment.updateMany({
          where: {
            id: paymentId,
            status: "PENDING"
          },
          data: {
            status: "SUCCESS",
            gatewayTxnId: transactionId,
            paidAt: new Date()
          }
        });

        if (updated.count === 0) {
          return false;
        }

        await tx.paymentCallback.create({
          data: {
            paymentId,
            gatewayEventId,
            gatewayTxnId: transactionId,
            status
          }
        });

        await tx.outboxEvent.create({
          data: {
            eventType: "PAYMENT_SUCCESS",
            aggregateId: paymentId,
            dedupeKey: `PAYMENT_SUCCESS-${paymentId}`,
            requestId: payment.requestId,
            payload: {
              paymentId,
              applicationNo: payment.applicationNo,
              transactionId,
              amount: payment.amount,
              currency: payment.currency
            }
          }
        });

        return true;
      }
    );

    if (!processed) {
      const current = await prisma.payment.findUnique({
        where: { id: paymentId }
      });

      if (
        current?.status !== "SUCCESS" ||
        current.gatewayTxnId !== transactionId
      ) {
        return res.status(409).json({
          message: "Payment requires reconciliation"
        });
      }

      return res.status(200).json({
        success: true,
        message: "Duplicate callback ignored",
        paymentId
      });
    }

    return res.status(200).json({
      success: true,
      message: "Payment confirmed successfully",
      paymentId,
      transactionId,
      status: "SUCCESS"
    });

  } catch (error) {
    console.error("Callback processing failed", error);

    return res.status(500).json({
      success: false,
      message: "Callback processing failed"
    });
  }
};
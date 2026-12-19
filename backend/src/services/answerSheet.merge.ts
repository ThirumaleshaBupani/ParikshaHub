import prisma from "../config/prisma";

import { randomUUID } from "node:crypto";

import {
  calculateChecksum
} from "./admitCard.storage";

import {
  readAnswerObject,
  storeAnswerObject
} from "./answerSheet.storage";

import {
  getUploadProgress
} from "./answerSheet.service";

export async function completeUpload(
  uploadId: string
) {

  const progress = await getUploadProgress(uploadId);

  // Prevent duplicate completion

  if (progress.status === "COMPLETED") {

    return {
      success: true,
      duplicate: true,
      message: "Upload already completed",
      objectKey: progress.finalObjectKey
    };
  }

  // Check missing chunks

  if (progress.missingChunks.length > 0) {
    throw new Error(
      `Missing chunks: ${progress.missingChunks.join(",")}`
    );
  }

  const token = randomUUID();

  const staleTime = new Date(
    Date.now() - 120000
  );

  // Acquire merge lock

  const claim =
    await prisma.answerSheetUpload.updateMany({
      where: {
        id: uploadId,

        OR: [
          { status: "UPLOADING" },
          { status: "INITIATED" },
          { status: "FAILED" },

          {
            status: "MERGING",
            lockedAt: {
              lt: staleTime
            }
          }
        ]
      },

      data: {
        status: "MERGING",
        lockedAt: new Date(),
        lockToken: token
      }
    });

  if (claim.count === 0) {
    throw new Error(
      "Upload is already merging or completed"
    );
  }

  try {

    const upload =
      await prisma.answerSheetUpload.findUniqueOrThrow({
        where: {
          id: uploadId
        },

        include: {
          chunks: {
            orderBy: {
              chunkNumber: "asc"
            }
          }
        }
      });

    const buffers: Buffer[] = [];

    // Download chunks in correct order

    for (const chunk of upload.chunks) {

      const buffer = await readAnswerObject(
        chunk.objectKey
      );

      const checksum = calculateChecksum(buffer);

      if (checksum !== chunk.checksum) {
        throw new Error(
          `Corrupted chunk ${chunk.chunkNumber}`
        );
      }

      buffers.push(buffer);
    }

    // Merge individual chunks

    const finalPDF = Buffer.concat(buffers);

    if (finalPDF.length !== Number(upload.fileSize)) {
      throw new Error("Final file size mismatch");
    }

    if (
      finalPDF.subarray(0, 5).toString() !== "%PDF-"
    ) {
      throw new Error("Invalid PDF header");
    }

    const finalChecksum =
      calculateChecksum(finalPDF);

    if (finalChecksum !== upload.fileChecksum) {
      throw new Error("Final checksum mismatch");
    }

    const finalObjectKey =
      `completed/${upload.applicationId}/${upload.id}.pdf`;

    // Store final answer sheet

    await storeAnswerObject(
      finalObjectKey,
      finalPDF,
      "application/pdf"
    );

    // Verify stored file

    const storedPDF = await readAnswerObject(
      finalObjectKey
    );

    if (
      calculateChecksum(storedPDF) !== finalChecksum
    ) {
      throw new Error("Stored PDF verification failed");
    }

    // Mark as completed

    const completed =
      await prisma.answerSheetUpload.updateMany({
        where: {
          id: uploadId,
          status: "MERGING",
          lockToken: token
        },

        data: {
          status: "COMPLETED",
          finalObjectKey,
          completedAt: new Date(),
          lockedAt: null,
          lockToken: null,
          lastError: null
        }
      });

    if (completed.count !== 1) {
      throw new Error("Merge lock lost");
    }

    return {
      success: true,
      duplicate: false,
      message: "Answer sheet uploaded successfully",
      uploadId,
      objectKey: finalObjectKey,
      checksum: finalChecksum,
      fileSize: finalPDF.length
    };

  } catch (error) {

    await prisma.answerSheetUpload.updateMany({
      where: {
        id: uploadId,
        lockToken: token
      },

      data: {
        status: "FAILED",

        lastError:
          error instanceof Error
            ? error.message.slice(0, 500)
            : "Merge failed",

        lockedAt: null,
        lockToken: null
      }
    });

    throw error;
  }
}
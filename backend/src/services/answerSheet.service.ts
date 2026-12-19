import prisma from "../config/prisma";

import {
  calculateChecksum
} from "./admitCard.storage";

import {
  ensureAnswerBucket,
  storeAnswerObject
} from "./answerSheet.storage";

export const CHUNK_SIZE = 1024 * 1024;

export const MAX_FILE_SIZE = 20 * 1024 * 1024;

interface InitializeUploadInput {
  applicationId: string;
  fileName: string;
  fileSize: number;
  fileChecksum: string;
}

// Initialize or resume an upload

export async function initializeUpload(
  input: InitializeUploadInput
) {

  if (
    !Number.isSafeInteger(input.fileSize) ||
    input.fileSize <= 0 ||
    input.fileSize > MAX_FILE_SIZE
  ) {
    throw new Error("Invalid file size");
  }

  if (!/^[a-fA-F0-9]{64}$/.test(input.fileChecksum)) {
    throw new Error("Invalid SHA-256 checksum");
  }

  if (
    !input.fileName ||
    input.fileName.length > 255 ||
    !input.fileName.toLowerCase().endsWith(".pdf")
  ) {
    throw new Error("Invalid PDF filename");
  }

  const application =
    await prisma.application.findUnique({
      where: {
        id: input.applicationId
      }
    });

  if (!application || application.status !== "CONFIRMED") {
    throw new Error("Confirmed application not found");
  }

  await ensureAnswerBucket();

  const fileChecksum = input.fileChecksum.toLowerCase();

  const totalChunks = Math.ceil(
    input.fileSize / CHUNK_SIZE
  );

  const upload =
    await prisma.answerSheetUpload.upsert({
      where: {
        applicationId_fileChecksum: {
          applicationId: input.applicationId,
          fileChecksum
        }
      },

      update: {},

      create: {
        applicationId: input.applicationId,
        fileName: input.fileName,
        fileSize: BigInt(input.fileSize),
        fileChecksum,
        chunkSize: CHUNK_SIZE,
        totalChunks,
        status: "INITIATED"
      }
    });

  if (upload.fileSize !== BigInt(input.fileSize)) {
    throw new Error("File size mismatch");
  }

  return getUploadProgress(upload.id);
}

// Check uploaded and missing chunks

export async function getUploadProgress(
  uploadId: string
) {

  const upload =
    await prisma.answerSheetUpload.findUniqueOrThrow({
      where: {
        id: uploadId
      },

      include: {
        chunks: {
          select: {
            chunkNumber: true
          },

          orderBy: {
            chunkNumber: "asc"
          }
        }
      }
    });

  const uploadedChunks = upload.chunks.map(
    (chunk) => chunk.chunkNumber
  );

  const uploadedSet = new Set(uploadedChunks);

  const missingChunks: number[] = [];

  for (let i = 1; i <= upload.totalChunks; i++) {

    if (!uploadedSet.has(i)) {
      missingChunks.push(i);
    }
  }

  return {
    uploadId: upload.id,

    applicationId: upload.applicationId,

    fileName: upload.fileName,

    fileSize: Number(upload.fileSize),

    chunkSize: upload.chunkSize,

    totalChunks: upload.totalChunks,

    uploadedCount: uploadedChunks.length,

    uploadedChunks,

    missingChunks,

    progress: Math.floor(
      (uploadedChunks.length / upload.totalChunks) * 100
    ),

    status: upload.status,

    finalObjectKey: upload.finalObjectKey
  };
}

// Upload an individual chunk

export async function uploadChunk(
  uploadId: string,
  chunkNumber: number,
  buffer: Buffer,
  expectedChecksum: string
) {

  const upload =
    await prisma.answerSheetUpload.findUniqueOrThrow({
      where: {
        id: uploadId
      }
    });

  if (
    !Number.isInteger(chunkNumber) ||
    chunkNumber < 1 ||
    chunkNumber > upload.totalChunks
  ) {
    throw new Error("Invalid chunk number");
  }

  const expectedSize =
    chunkNumber === upload.totalChunks
      ? Number(upload.fileSize) -
        (upload.totalChunks - 1) * upload.chunkSize
      : upload.chunkSize;

  if (buffer.length !== expectedSize) {
    throw new Error("Invalid chunk size");
  }

  const checksum = calculateChecksum(buffer);

  if (checksum !== expectedChecksum.toLowerCase()) {
    throw new Error("Chunk checksum mismatch");
  }

  const existing =
    await prisma.uploadChunk.findUnique({
      where: {
        uploadId_chunkNumber: {
          uploadId,
          chunkNumber
        }
      }
    });

  if (existing) {

    if (existing.checksum !== checksum) {
      throw new Error("Conflicting duplicate chunk");
    }

    return {
      duplicate: true,
      chunkNumber,
      message: "Chunk already uploaded"
    };
  }

  if (
    upload.status === "COMPLETED" ||
    upload.status === "MERGING"
  ) {
    throw new Error("Upload is closed for new chunks");
  }

  // Content-specific keys prevent conflicting
  // retries from overwriting accepted chunks.

  const objectKey =
    `chunks/${uploadId}/${chunkNumber}-${checksum}`;

  await storeAnswerObject(
    objectKey,
    buffer
  );

  const saved = await prisma.uploadChunk.upsert({
    where: {
      uploadId_chunkNumber: {
        uploadId,
        chunkNumber
      }
    },

    update: {},

    create: {
      uploadId,
      chunkNumber,
      chunkSize: buffer.length,
      checksum,
      objectKey
    }
  });

  if (saved.checksum !== checksum) {
    throw new Error("Concurrent chunk conflict");
  }

  await prisma.answerSheetUpload.updateMany({
    where: {
      id: uploadId,

      status: {
        in: ["INITIATED", "FAILED"]
      }
    },

    data: {
      status: "UPLOADING",
      lastError: null
    }
  });

  return {
    duplicate: false,
    chunkNumber,
    message: "Chunk uploaded successfully"
  };
}
import { PrismaClient } from "@prisma/client";

import assert from "node:assert/strict";

import { randomUUID } from "node:crypto";

import PDFDocument from "pdfkit";

import {
  calculateChecksum
} from "../src/services/admitCard.storage";

import {
  readAnswerObject
} from "../src/services/answerSheet.storage";

const prisma = new PrismaClient();

const BASE_URL =
  "http://localhost:5000/api/uploads";

const adminKey =
  process.env.ALLOCATION_ADMIN_KEY;

const CHUNK_SIZE = 1024 * 1024;

// Generate a valid multi-chunk test PDF

function createTestPDF(): Promise<Buffer> {

  return new Promise((resolve, reject) => {

    const doc = new PDFDocument({
      compress: false
    });

    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });

    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });

    doc.on("error", reject);

    doc.fontSize(20).text(
      "ParikshaHub Answer Sheet Test"
    );

    doc.fontSize(12).text(randomUUID());

    // Add harmless PDF comments to create
    // a sufficiently large test document.

    for (let i = 0; i < 2500; i++) {
      doc.addContent("%" + "A".repeat(1000));
    }

    doc.end();
  });
}

// Common API request function

async function request(
  path: string,
  method: string,
  body?: string | Uint8Array<ArrayBuffer>,
  extraHeaders: Record<string, string> = {},
  expectedStatus = 200
) {

  const response = await fetch(
    `${BASE_URL}${path}`,
    {
      method,

      headers: {
        "x-admin-key": adminKey!,
        ...extraHeaders
      },

      ...(body !== undefined ? { body } : {})
    }
  );

  const result = await response.json() as any;

  assert.equal(
    response.status,
    expectedStatus,
    JSON.stringify(result)
  );

  return result;
}

async function main() {

  console.log(
    "\nSCENARIO 7 RESUMABLE UPLOAD TEST\n"
  );

  assert.ok(
    adminKey,
    "ALLOCATION_ADMIN_KEY missing"
  );

  const candidate = await prisma.application.findFirst({
    where: {
      status: "CONFIRMED",

      applicationNo: {
        not: "CRASH-TEST-001"
      }
    }
  });

  assert.ok(candidate, "No confirmed candidate found");

  console.log("PASS: Candidate found");

  const pdf = await createTestPDF();

  const fileChecksum = calculateChecksum(pdf);

  const totalChunks = Math.ceil(
    pdf.length / CHUNK_SIZE
  );

  assert.ok(totalChunks >= 3);

  console.log("PDF size:", pdf.length);

  console.log("Total chunks:", totalChunks);

  const initBody = JSON.stringify({
    applicationId: candidate.id,

    fileName: "test-answer-sheet.pdf",

    fileSize: pdf.length,

    fileChecksum
  });

  // Step 1: Initialize upload

  const initialized = await request(
    "/init",
    "POST",
    initBody,
    {
      "Content-Type": "application/json"
    }
  );

  const uploadId = initialized.data.uploadId;

  assert.ok(uploadId);

  assert.equal(
    initialized.data.totalChunks,
    totalChunks
  );

  console.log("PASS: Upload initialized");

  async function sendChunk(
    chunkNumber: number
  ) {

    const start = (chunkNumber - 1) * CHUNK_SIZE;

    const end = Math.min(
      start + CHUNK_SIZE,
      pdf.length
    );

    const chunk = pdf.subarray(start, end);

    return request(
      `/${uploadId}/chunks/${chunkNumber}`,
      "PUT",
      new Uint8Array(chunk),
      {
        "Content-Type": "application/octet-stream",

        "x-chunk-checksum":
          calculateChecksum(chunk)
      }
    );
  }

  // Step 2: Upload first chunk

  await sendChunk(1);

  console.log("PASS: First chunk uploaded");

  // Step 3: Repeat the same chunk

  const duplicate = await sendChunk(1);

  assert.equal(
    duplicate.data.duplicate,
    true
  );

  console.log("PASS: Duplicate chunk prevented");

  // Step 4: Reject incomplete merge

  const incomplete = await request(
    `/${uploadId}/complete`,
    "POST",
    undefined,
    {},
    400
  );

  assert.equal(incomplete.success, false);

  console.log("PASS: Incomplete merge rejected");

  // Step 5: Simulate interrupted upload

  console.log("\nSIMULATING INTERRUPTED UPLOAD...\n");

  const progress = await request(
    `/${uploadId}/status`,
    "GET"
  );

  assert.equal(
    progress.data.uploadedCount,
    1
  );

  assert.equal(
    progress.data.missingChunks.length,
    totalChunks - 1
  );

  console.log("PASS: Upload progress preserved");

  console.log(
    "Missing chunks:",
    progress.data.missingChunks
  );

  // Step 6: Reinitialize the same file

  const resumed = await request(
    "/init",
    "POST",
    initBody,
    {
      "Content-Type": "application/json"
    }
  );

  assert.equal(
    resumed.data.uploadId,
    uploadId
  );

  assert.equal(
    resumed.data.uploadedCount,
    1
  );

  console.log("PASS: Existing upload session resumed");

  // Step 7: Upload only missing chunks

  for (const chunkNumber of resumed.data.missingChunks) {

    await sendChunk(chunkNumber);

    console.log(
      `PASS: Chunk ${chunkNumber} uploaded`
    );
  }

  // Step 8: Verify progress

  const completedProgress = await request(
    `/${uploadId}/status`,
    "GET"
  );

  assert.equal(
    completedProgress.data.progress,
    100
  );

  assert.equal(
    completedProgress.data.missingChunks.length,
    0
  );

  console.log("PASS: All chunks received");

  // Step 9: Merge

  const merged = await request(
    `/${uploadId}/complete`,
    "POST"
  );

  assert.equal(
    merged.data.checksum,
    fileChecksum
  );

  console.log("PASS: Chunks merged successfully");

  // Step 10: Download and verify file

  const downloaded = await readAnswerObject(
    merged.data.objectKey
  );

  assert.deepEqual(downloaded, pdf);

  console.log("PASS: Final PDF integrity verified");

  // Step 11: Prevent duplicate completion

  const secondMerge = await request(
    `/${uploadId}/complete`,
    "POST"
  );

  assert.equal(
    secondMerge.data.duplicate,
    true
  );

  console.log("PASS: Duplicate completion prevented");

  // Step 12: Database verification

  const databaseUpload =
    await prisma.answerSheetUpload.findUniqueOrThrow({
      where: {
        id: uploadId
      },

      include: {
        chunks: true
      }
    });

  assert.equal(
    databaseUpload.status,
    "COMPLETED"
  );

  assert.equal(
    databaseUpload.chunks.length,
    totalChunks
  );

  const uploadCount =
    await prisma.answerSheetUpload.count({
      where: {
        applicationId: candidate.id,
        fileChecksum
      }
    });

  assert.equal(uploadCount, 1);

  console.log("PASS: Database consistency verified");

  console.log(
    "\nSCENARIO 7 RESUMABLE UPLOAD TEST PASSED"
  );
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
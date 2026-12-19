import assert from "node:assert/strict";

import { readFileSync } from "node:fs";

import { tmpdir } from "node:os";

import { join } from "node:path";

import { randomUUID } from "node:crypto";

import {
  DeleteObjectCommand
} from "@aws-sdk/client-s3";

import {
  ensureAdmitCardBucket,
  getStorageClient,
  ADMIT_CARD_BUCKET
} from "../src/config/storage";

import {
  uploadAdmitCard,
  downloadAdmitCard,
  admitCardExists,
  calculateChecksum
} from "../src/services/admitCard.storage";

async function main() {

  console.log("Starting RustFS storage test...");

  const client = getStorageClient();

  await ensureAdmitCardBucket();

  console.log("PASS: Bucket available");

  const pdfPath = join(
    tmpdir(),
    "sample-admit-card.pdf"
  );

  const pdf = readFileSync(pdfPath);

  assert.ok(pdf.length > 0);

  console.log("PASS: Generated PDF loaded");

  const objectKey =
    `tests/${randomUUID()}.pdf`;

  try {

    const result = await uploadAdmitCard(
      objectKey,
      pdf
    );

    console.log("PASS: PDF uploaded");

    console.log("Object key:", result.objectKey);

    console.log("File size:", result.size);

    const exists =
      await admitCardExists(objectKey);

    assert.equal(exists, true);

    console.log("PASS: Object existence verified");

    const downloadedPDF =
      await downloadAdmitCard(objectKey);

    console.log("PASS: PDF downloaded");

    const originalChecksum =
      calculateChecksum(pdf);

    const downloadedChecksum =
      calculateChecksum(downloadedPDF);

    assert.equal(
      originalChecksum,
      downloadedChecksum
    );

    console.log("PASS: Checksum verified");

    assert.deepEqual(pdf, downloadedPDF);

    console.log("PASS: File integrity verified");

  } finally {

    await client.send(
      new DeleteObjectCommand({
        Bucket: ADMIT_CARD_BUCKET,
        Key: objectKey
      })
    );

    console.log("PASS: Temporary test file removed");
  }

  console.log("\nRUSTFS STORAGE TEST PASSED");
}

main()
  .catch((error) => {
    console.error("STORAGE TEST FAILED:", error);
    process.exitCode = 1;
  });
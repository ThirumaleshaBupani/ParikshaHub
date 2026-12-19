import {
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand
} from "@aws-sdk/client-s3";

import { createHash } from "node:crypto";

import {
  getStorageClient,
  ADMIT_CARD_BUCKET
} from "../config/storage";

// Calculate PDF checksum

export function calculateChecksum(
  buffer: Buffer
): string {

  return createHash("sha256")
    .update(buffer)
    .digest("hex");
}

// Upload admit card PDF

export async function uploadAdmitCard(
  objectKey: string,
  pdf: Buffer
) {

  const client = getStorageClient();

  const checksum = calculateChecksum(pdf);

  await client.send(
    new PutObjectCommand({
      Bucket: ADMIT_CARD_BUCKET,

      Key: objectKey,

      Body: pdf,

      ContentType: "application/pdf",

      Metadata: {
        checksum
      }
    })
  );

  return {
    objectKey,
    checksum,
    size: pdf.length
  };
}

// Check whether an admit card exists

export async function admitCardExists(
  objectKey: string
): Promise<boolean> {

  const client = getStorageClient();

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: ADMIT_CARD_BUCKET,
        Key: objectKey
      })
    );

    return true;

  } catch (error: any) {

    if (
      error?.$metadata?.httpStatusCode === 404 ||
      error?.name === "NotFound"
    ) {
      return false;
    }

    throw error;
  }
}

// Download admit card PDF

export async function downloadAdmitCard(
  objectKey: string
): Promise<Buffer> {

  const client = getStorageClient();

  const response = await client.send(
    new GetObjectCommand({
      Bucket: ADMIT_CARD_BUCKET,
      Key: objectKey
    })
  );

  if (!response.Body) {
    throw new Error("Admit card file is empty");
  }

  const bytes =
    await response.Body.transformToByteArray();

  return Buffer.from(bytes);
}
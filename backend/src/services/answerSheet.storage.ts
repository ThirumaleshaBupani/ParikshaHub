import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  GetObjectCommand
} from "@aws-sdk/client-s3";

import {
  getStorageClient
} from "../config/storage";

export const ANSWER_BUCKET = "answer-sheets";

export async function ensureAnswerBucket() {

  const client = getStorageClient();

  try {
    await client.send(
      new HeadBucketCommand({
        Bucket: ANSWER_BUCKET
      })
    );

  } catch (error: any) {

    if (error?.$metadata?.httpStatusCode !== 404) {
      throw error;
    }

    try {
      await client.send(
        new CreateBucketCommand({
          Bucket: ANSWER_BUCKET
        })
      );

      console.log("Answer sheet bucket created");

    } catch (createError: any) {

      if (
        createError?.name !== "BucketAlreadyOwnedByYou"
      ) {
        throw createError;
      }
    }
  }
}

export async function storeAnswerObject(
  objectKey: string,
  data: Buffer,
  contentType = "application/octet-stream"
) {

  const client = getStorageClient();

  await client.send(
    new PutObjectCommand({
      Bucket: ANSWER_BUCKET,
      Key: objectKey,
      Body: data,
      ContentType: contentType
    })
  );

  return objectKey;
}

export async function readAnswerObject(
  objectKey: string
): Promise<Buffer> {

  const client = getStorageClient();

  const response = await client.send(
    new GetObjectCommand({
      Bucket: ANSWER_BUCKET,
      Key: objectKey
    })
  );

  if (!response.Body) {
    throw new Error("Storage object is empty");
  }

  const bytes =
    await response.Body.transformToByteArray();

  return Buffer.from(bytes);
}
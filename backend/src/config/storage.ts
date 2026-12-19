import {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand
} from "@aws-sdk/client-s3";

export const ADMIT_CARD_BUCKET = "admit-cards";

let storageClient: S3Client | undefined;

export function getStorageClient(): S3Client {

  if (storageClient) {
    return storageClient;
  }

  const accessKey = process.env.MINIO_ROOT_USER;
  const secretKey = process.env.MINIO_ROOT_PASSWORD;

  const host = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT;

  if (!accessKey || !secretKey || !host || !port) {
    throw new Error(
      "Missing object storage environment variables"
    );
  }

  const endpoint = new URL(
    host.startsWith("http://") ||
    host.startsWith("https://")
      ? host
      : `http://${host}`
  );

  if (!endpoint.port) {
    endpoint.port = port;
  }

  storageClient = new S3Client({
    endpoint: endpoint.origin,

    region: "us-east-1",

    forcePathStyle: true,

    credentials: {
      accessKeyId: accessKey,
      secretAccessKey: secretKey
    }
  });

  return storageClient;
}

export async function ensureAdmitCardBucket() {

  const client = getStorageClient();

  try {
    await client.send(
      new HeadBucketCommand({
        Bucket: ADMIT_CARD_BUCKET
      })
    );

    console.log("Admit card bucket already exists");

  } catch (error: any) {

    if (error?.$metadata?.httpStatusCode !== 404) {
      throw error;
    }

    try {
      await client.send(
        new CreateBucketCommand({
          Bucket: ADMIT_CARD_BUCKET
        })
      );

      console.log("Admit card bucket created");

    } catch (createError: any) {

      if (
        createError?.name !== "BucketAlreadyOwnedByYou"
      ) {
        throw createError;
      }
    }
  }
}
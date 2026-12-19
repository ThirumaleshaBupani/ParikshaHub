import type { Request, Response } from "express";

import {
  initializeUpload,
  uploadChunk,
  getUploadProgress
} from "../services/answerSheet.service";

import {
  completeUpload
} from "../services/answerSheet.merge";

function handleError(res: Response, error: unknown) {

  const message =
    error instanceof Error
      ? error.message
      : "Upload operation failed";

  console.error("Upload error:", message);

  const knownError =
    /^(Invalid|Missing chunks|Chunk checksum|Conflicting|Concurrent chunk|Upload is|File size|Final checksum|Confirmed application)/.test(
      message
    );

  const notFound =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2025";

  res.status(notFound ? 404 : knownError ? 400 : 500)
    .json({
      success: false,
      message: notFound
        ? "Upload not found"
        : knownError
          ? message
          : "Upload operation failed",

      requestId: res.locals.requestId
    });
}

// Initialize upload

export async function initUploadController(
  req: Request,
  res: Response
) {
  try {

    const {
      applicationId,
      fileName,
      fileSize,
      fileChecksum
    } = req.body ?? {};

    if (
      typeof applicationId !== "string" ||
      !applicationId ||
      typeof fileName !== "string" ||
      typeof fileChecksum !== "string" ||
      typeof fileSize !== "number"
    ) {
      throw new Error("Invalid upload details");
    }

    const result = await initializeUpload({
      applicationId,
      fileName,
      fileSize,
      fileChecksum
    });

    res.status(200).json({
      success: true,
      data: result,
      requestId: res.locals.requestId
    });

  } catch (error) {
    handleError(res, error);
  }
}

// Upload chunk

export async function uploadChunkController(
  req: Request,
  res: Response
) {
  try {

    const uploadId = String(req.params.uploadId);

    const chunkNumber = Number(
      req.params.chunkNumber
    );

    const checksum = req.header("x-chunk-checksum");

    if (
      !checksum ||
      !/^[a-fA-F0-9]{64}$/.test(checksum)
    ) {
      throw new Error("Invalid chunk checksum");
    }

    if (!Buffer.isBuffer(req.body)) {
      throw new Error("Invalid binary chunk");
    }

    const result = await uploadChunk(
      uploadId,
      chunkNumber,
      req.body,
      checksum
    );

    res.status(200).json({
      success: true,
      data: result,
      requestId: res.locals.requestId
    });

  } catch (error) {
    handleError(res, error);
  }
}

// Get upload progress

export async function uploadStatusController(
  req: Request,
  res: Response
) {
  try {

    const result = await getUploadProgress(
      String(req.params.uploadId)
    );

    res.status(200).json({
      success: true,
      data: result,
      requestId: res.locals.requestId
    });

  } catch (error) {
    handleError(res, error);
  }
}

// Complete upload

export async function completeUploadController(
  req: Request,
  res: Response
) {
  try {

    const result = await completeUpload(
      String(req.params.uploadId)
    );

    res.status(200).json({
      success: true,
      data: result,
      requestId: res.locals.requestId
    });

  } catch (error) {
    handleError(res, error);
  }
}
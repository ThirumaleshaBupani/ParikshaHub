-- CreateEnum
CREATE TYPE "UploadStatus" AS ENUM ('INITIATED', 'UPLOADING', 'MERGING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "answer_sheet_uploads" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSize" BIGINT NOT NULL,
    "fileChecksum" TEXT NOT NULL,
    "chunkSize" INTEGER NOT NULL,
    "totalChunks" INTEGER NOT NULL,
    "status" "UploadStatus" NOT NULL DEFAULT 'INITIATED',
    "finalObjectKey" TEXT,
    "lastError" TEXT,
    "lockToken" TEXT,
    "lockedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "answer_sheet_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upload_chunks" (
    "id" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "chunkNumber" INTEGER NOT NULL,
    "chunkSize" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upload_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "answer_sheet_uploads_finalObjectKey_key" ON "answer_sheet_uploads"("finalObjectKey");

-- CreateIndex
CREATE INDEX "answer_sheet_uploads_status_updatedAt_idx" ON "answer_sheet_uploads"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "answer_sheet_uploads_status_lockedAt_idx" ON "answer_sheet_uploads"("status", "lockedAt");

-- CreateIndex
CREATE UNIQUE INDEX "answer_sheet_uploads_applicationId_fileChecksum_key" ON "answer_sheet_uploads"("applicationId", "fileChecksum");

-- CreateIndex
CREATE UNIQUE INDEX "upload_chunks_objectKey_key" ON "upload_chunks"("objectKey");

-- CreateIndex
CREATE UNIQUE INDEX "upload_chunks_uploadId_chunkNumber_key" ON "upload_chunks"("uploadId", "chunkNumber");

-- AddForeignKey
ALTER TABLE "answer_sheet_uploads" ADD CONSTRAINT "answer_sheet_uploads_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_chunks" ADD CONSTRAINT "upload_chunks_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "answer_sheet_uploads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

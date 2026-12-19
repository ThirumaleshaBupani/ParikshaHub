-- CreateEnum
CREATE TYPE "AdmitCardStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "admit_cards" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "admitCardNo" TEXT NOT NULL,
    "status" "AdmitCardStatus" NOT NULL DEFAULT 'PENDING',
    "objectKey" TEXT NOT NULL,
    "checksum" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lockedAt" TIMESTAMP(3),
    "lockToken" TEXT,
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admit_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admit_cards_allocationId_key" ON "admit_cards"("allocationId");

-- CreateIndex
CREATE UNIQUE INDEX "admit_cards_admitCardNo_key" ON "admit_cards"("admitCardNo");

-- CreateIndex
CREATE UNIQUE INDEX "admit_cards_objectKey_key" ON "admit_cards"("objectKey");

-- CreateIndex
CREATE INDEX "admit_cards_status_createdAt_idx" ON "admit_cards"("status", "createdAt");

-- CreateIndex
CREATE INDEX "admit_cards_status_lockedAt_idx" ON "admit_cards"("status", "lockedAt");

-- AddForeignKey
ALTER TABLE "admit_cards" ADD CONSTRAINT "admit_cards_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "seat_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

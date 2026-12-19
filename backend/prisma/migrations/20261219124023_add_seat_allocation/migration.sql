-- CreateTable
CREATE TABLE "exam_centres" (
    "id" TEXT NOT NULL,
    "centreCode" TEXT NOT NULL,
    "centreName" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_centres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_shifts" (
    "id" TEXT NOT NULL,
    "shiftCode" TEXT NOT NULL,
    "shiftName" TEXT NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "centre_capacities" (
    "id" TEXT NOT NULL,
    "centreId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "centre_capacities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_seats" (
    "id" TEXT NOT NULL,
    "capacityId" TEXT NOT NULL,
    "seatNumber" TEXT NOT NULL,
    "isGroundFloor" BOOLEAN NOT NULL DEFAULT false,
    "supportsScribe" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_allocations" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "preferenceRank" INTEGER NOT NULL,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seat_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exam_centres_centreCode_key" ON "exam_centres"("centreCode");

-- CreateIndex
CREATE INDEX "exam_centres_district_isActive_idx" ON "exam_centres"("district", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "exam_shifts_shiftCode_key" ON "exam_shifts"("shiftCode");

-- CreateIndex
CREATE INDEX "exam_shifts_startTime_isActive_idx" ON "exam_shifts"("startTime", "isActive");

-- CreateIndex
CREATE INDEX "centre_capacities_shiftId_idx" ON "centre_capacities"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "centre_capacities_centreId_shiftId_key" ON "centre_capacities"("centreId", "shiftId");

-- CreateIndex
CREATE INDEX "exam_seats_capacityId_isActive_isGroundFloor_supportsScribe_idx" ON "exam_seats"("capacityId", "isActive", "isGroundFloor", "supportsScribe");

-- CreateIndex
CREATE UNIQUE INDEX "exam_seats_capacityId_seatNumber_key" ON "exam_seats"("capacityId", "seatNumber");

-- CreateIndex
CREATE UNIQUE INDEX "seat_allocations_applicationId_key" ON "seat_allocations"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "seat_allocations_seatId_key" ON "seat_allocations"("seatId");

-- CreateIndex
CREATE INDEX "seat_allocations_allocatedAt_idx" ON "seat_allocations"("allocatedAt");

-- AddForeignKey
ALTER TABLE "centre_capacities" ADD CONSTRAINT "centre_capacities_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "exam_centres"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centre_capacities" ADD CONSTRAINT "centre_capacities_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "exam_shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_seats" ADD CONSTRAINT "exam_seats_capacityId_fkey" FOREIGN KEY ("capacityId") REFERENCES "centre_capacities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_seatId_fkey" FOREIGN KEY ("seatId") REFERENCES "exam_seats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

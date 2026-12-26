-- CreateEnum
CREATE TYPE "EntrySource" AS ENUM ('ADMIN', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "TimeEntryStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "TimeEntry" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "breakMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "endTime" TEXT,
ADD COLUMN     "entrySource" "EntrySource" NOT NULL DEFAULT 'ADMIN',
ADD COLUMN     "rejectedReason" TEXT,
ADD COLUMN     "startTime" TEXT,
ADD COLUMN     "status" "TimeEntryStatus" NOT NULL DEFAULT 'APPROVED';

-- CreateIndex
CREATE INDEX "TimeEntry_status_idx" ON "TimeEntry"("status");

-- CreateIndex
CREATE INDEX "TimeEntry_workDate_idx" ON "TimeEntry"("workDate");

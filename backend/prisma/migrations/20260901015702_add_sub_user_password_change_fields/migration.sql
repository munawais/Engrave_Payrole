-- AlterTable
ALTER TABLE "User" ADD COLUMN     "invitedByUserId" TEXT,
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

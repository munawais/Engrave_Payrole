-- CreateEnum
CREATE TYPE "RemittanceFrequency" AS ENUM ('PER_PAY_RUN', 'MONTHLY', 'QUARTERLY', 'YEARLY');

-- DropIndex
DROP INDEX "Company_organizationId_idx";

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "remittanceFrequency" "RemittanceFrequency" NOT NULL DEFAULT 'PER_PAY_RUN';

/*
  Warnings:

  - The values [PER_PAY_RUN,YEARLY] on the enum `RemittanceFrequency` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "RemittanceFrequency_new" AS ENUM ('QUARTERLY', 'MONTHLY', 'ACCELERATED_THRESHOLD_1', 'ACCELERATED_THRESHOLD_2');
ALTER TABLE "Company" ALTER COLUMN "remittanceFrequency" DROP DEFAULT;
ALTER TABLE "Company" ALTER COLUMN "remittanceFrequency" TYPE "RemittanceFrequency_new" USING ("remittanceFrequency"::text::"RemittanceFrequency_new");
ALTER TYPE "RemittanceFrequency" RENAME TO "RemittanceFrequency_old";
ALTER TYPE "RemittanceFrequency_new" RENAME TO "RemittanceFrequency";
DROP TYPE "RemittanceFrequency_old";
ALTER TABLE "Company" ALTER COLUMN "remittanceFrequency" SET DEFAULT 'MONTHLY';
COMMIT;

-- AlterTable
ALTER TABLE "Company" ALTER COLUMN "remittanceFrequency" SET DEFAULT 'MONTHLY';

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "addressLine1" TEXT,
ADD COLUMN     "addressLine2" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "dateOfBirth" TIMESTAMP(3),
ADD COLUMN     "postalCode" TEXT;

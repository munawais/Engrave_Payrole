/*
  Warnings:

  - You are about to drop the column `ruleSetId` on the `PayRun` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "PayRun" DROP CONSTRAINT "PayRun_ruleSetId_fkey";

-- DropIndex
DROP INDEX "PayRun_ruleSetId_idx";

-- AlterTable
ALTER TABLE "PayRun" DROP COLUMN "ruleSetId",
ADD COLUMN     "payrollRuleSetId" TEXT;

-- AlterTable
ALTER TABLE "PayRunLine" ADD COLUMN     "ruleSetId" TEXT;

-- CreateIndex
CREATE INDEX "PayRunLine_ruleSetId_idx" ON "PayRunLine"("ruleSetId");

-- AddForeignKey
ALTER TABLE "PayRun" ADD CONSTRAINT "PayRun_payrollRuleSetId_fkey" FOREIGN KEY ("payrollRuleSetId") REFERENCES "PayrollRuleSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayRunLine" ADD CONSTRAINT "PayRunLine_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "PayrollRuleSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

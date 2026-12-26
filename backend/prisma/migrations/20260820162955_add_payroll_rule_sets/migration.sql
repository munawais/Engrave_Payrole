-- AlterTable
ALTER TABLE "PayRun" ADD COLUMN     "ruleSetId" TEXT;

-- CreateTable
CREATE TABLE "PayrollRuleSet" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "province" TEXT NOT NULL DEFAULT 'BC',
    "cppRate" DECIMAL(8,6) NOT NULL,
    "cppExemption" DECIMAL(12,2) NOT NULL,
    "cppMaximumPensionable" DECIMAL(12,2) NOT NULL,
    "cppMaximumEmployee" DECIMAL(12,2) NOT NULL,
    "cpp2Rate" DECIMAL(8,6) NOT NULL,
    "cpp2MaximumPensionable" DECIMAL(12,2) NOT NULL,
    "cpp2MaximumEmployee" DECIMAL(12,2) NOT NULL,
    "eiRate" DECIMAL(8,6) NOT NULL,
    "eiMaximumInsurable" DECIMAL(12,2) NOT NULL,
    "eiMaximumEmployee" DECIMAL(12,2) NOT NULL,
    "federalBasicAmount" DECIMAL(12,2) NOT NULL,
    "provincialBasicAmount" DECIMAL(12,2) NOT NULL,
    "federalTaxBrackets" JSONB NOT NULL,
    "provincialTaxBrackets" JSONB NOT NULL,
    "source" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollRuleSet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PayrollRuleSet_province_effectiveFrom_idx" ON "PayrollRuleSet"("province", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRuleSet_version_province_key" ON "PayrollRuleSet"("version", "province");

-- CreateIndex
CREATE INDEX "PayRun_ruleSetId_idx" ON "PayRun"("ruleSetId");

-- AddForeignKey
ALTER TABLE "PayRun" ADD CONSTRAINT "PayRun_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "PayrollRuleSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

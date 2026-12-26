ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
-- These constraints deliberately fail if existing duplicates need reconciliation.
CREATE UNIQUE INDEX "PayRunLine_payRunId_employeeId_key" ON "PayRunLine"("payRunId", "employeeId");
CREATE UNIQUE INDEX "RemittanceLine_payRunLineId_key" ON "RemittanceLine"("payRunLineId");
CREATE UNIQUE INDEX "CompanyPayPeriod_one_active_per_company" ON "CompanyPayPeriod"("companyId") WHERE "isActive" = true;

-- CreateEnum
CREATE TYPE "RemittanceStatus" AS ENUM ('DRAFT', 'PAID');

-- DropIndex
DROP INDEX "Organization_slug_idx";

-- CreateTable
CREATE TABLE "Remittance" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "totalEmployeeCpp" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployeeCpp2" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployeeEi" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalFederalTax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalProvincialTax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployerCpp" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployerCpp2" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployerEi" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalSourceDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployerContributions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalRemittance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "RemittanceStatus" NOT NULL DEFAULT 'DRAFT',
    "paidAt" TIMESTAMP(3),
    "paidBy" TEXT,
    "paymentDate" TIMESTAMP(3),
    "paymentMethod" TEXT,
    "paymentReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Remittance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemittanceLine" (
    "id" TEXT NOT NULL,
    "remittanceId" TEXT NOT NULL,
    "payRunLineId" TEXT NOT NULL,
    "payRunId" TEXT NOT NULL,
    "payDate" TIMESTAMP(3) NOT NULL,
    "grossPay" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cppEmployee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cpp2Employee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "eiEmployee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "federalTax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "provincialTax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cppEmployer" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cpp2Employer" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "eiEmployer" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemittanceLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Remittance_companyId_idx" ON "Remittance"("companyId");

-- CreateIndex
CREATE INDEX "Remittance_companyId_periodStart_periodEnd_idx" ON "Remittance"("companyId", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "Remittance_status_idx" ON "Remittance"("status");

-- CreateIndex
CREATE INDEX "RemittanceLine_payRunLineId_idx" ON "RemittanceLine"("payRunLineId");

-- CreateIndex
CREATE INDEX "RemittanceLine_payRunId_idx" ON "RemittanceLine"("payRunId");

-- CreateIndex
CREATE INDEX "RemittanceLine_remittanceId_idx" ON "RemittanceLine"("remittanceId");

-- CreateIndex
CREATE UNIQUE INDEX "RemittanceLine_remittanceId_payRunLineId_key" ON "RemittanceLine"("remittanceId", "payRunLineId");

-- AddForeignKey
ALTER TABLE "Remittance" ADD CONSTRAINT "Remittance_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceLine" ADD CONSTRAINT "RemittanceLine_remittanceId_fkey" FOREIGN KEY ("remittanceId") REFERENCES "Remittance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceLine" ADD CONSTRAINT "RemittanceLine_payRunLineId_fkey" FOREIGN KEY ("payRunLineId") REFERENCES "PayRunLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

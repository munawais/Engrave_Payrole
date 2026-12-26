-- CreateTable
CREATE TABLE "CompanyPayPeriod" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "payDate" TIMESTAMP(3) NOT NULL,
    "frequency" "PayFrequency" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyPayPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyPayPeriod_companyId_idx" ON "CompanyPayPeriod"("companyId");

-- CreateIndex
CREATE INDEX "CompanyPayPeriod_companyId_isActive_idx" ON "CompanyPayPeriod"("companyId", "isActive");

-- AddForeignKey
ALTER TABLE "CompanyPayPeriod" ADD CONSTRAINT "CompanyPayPeriod_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

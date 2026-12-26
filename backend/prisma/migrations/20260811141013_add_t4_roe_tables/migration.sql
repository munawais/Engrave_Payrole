-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'PAYROLL_MANAGER', 'ACCOUNTANT', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "PayType" AS ENUM ('SALARY', 'HOURLY', 'COMMISSION', 'MIXED');

-- CreateEnum
CREATE TYPE "PayFrequency" AS ENUM ('DAILY', 'WEEKLY', 'BI_WEEKLY', 'SEMI_MONTHLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "PayRunStatus" AS ENUM ('DRAFT', 'CALCULATED', 'FINALIZED', 'PAID');

-- CreateEnum
CREATE TYPE "T4Status" AS ENUM ('DRAFT', 'GENERATED', 'FILED', 'AMENDED');

-- CreateEnum
CREATE TYPE "ROEStatus" AS ENUM ('DRAFT', 'GENERATED', 'SUBMITTED', 'AMENDED');

-- CreateEnum
CREATE TYPE "ROEReason" AS ENUM ('LAYOFF', 'SHORTAGE_OF_WORK', 'END_OF_CONTRACT', 'TERMINATION', 'RESIGNATION', 'STRIKE_LOCKOUT', 'MATERNITY_LEAVE', 'PARENTAL_LEAVE', 'SICKNESS', 'INJURY', 'QUARANTINE', 'COMPASSIONATE_CARE', 'CRITICALLY_ILL_ADULT', 'CRITICALLY_ILL_CHILD', 'DECEASED', 'OTHER');

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'starter',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'EMPLOYEE',
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT,
    "craPayrollAccount" TEXT,
    "province" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "postalCode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "sin" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "province" TEXT NOT NULL,
    "hireDate" TIMESTAMP(3) NOT NULL,
    "terminationDate" TIMESTAMP(3),
    "payType" "PayType" NOT NULL,
    "payFrequency" "PayFrequency" NOT NULL,
    "salaryRate" DECIMAL(12,2),
    "hourlyRate" DECIMAL(10,2),
    "commissionRate" DECIMAL(5,2),
    "vacationPercent" DECIMAL(5,2) NOT NULL DEFAULT 4,
    "td1Federal" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "td1Provincial" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "companyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "workDate" TIMESTAMP(3) NOT NULL,
    "regularHours" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "overtimeHours" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayRun" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "payPeriodStart" TIMESTAMP(3) NOT NULL,
    "payPeriodEnd" TIMESTAMP(3) NOT NULL,
    "payDate" TIMESTAMP(3) NOT NULL,
    "status" "PayRunStatus" NOT NULL DEFAULT 'DRAFT',
    "frequency" "PayFrequency" NOT NULL,
    "totalGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalEmployerContributions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "companyId" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayRunLine" (
    "id" TEXT NOT NULL,
    "payRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "regularHours" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "overtimeHours" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "grossPay" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cppEmployee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cpp2Employee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "eiEmployee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cppEmployer" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cpp2Employer" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "eiEmployer" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalEmployerContributions" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "federalTax" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "provincialTax" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "netPay" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayRunLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "T4Slip" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "employeeId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "employmentIncome" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cppContributions" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "eiPremiums" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "incomeTaxDeducted" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cpp2Contributions" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "unionDues" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "pensionAdjustment" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "taxableBenefits" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "otherCompensation" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cppPensionableEarnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "eiInsurableEarnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cpp2PensionableEarnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "T4Status" NOT NULL DEFAULT 'DRAFT',
    "xmlData" TEXT,
    "pdfPath" TEXT,
    "filedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "T4Slip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ROE" (
    "id" TEXT NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "issueDate" TIMESTAMP(3) NOT NULL,
    "reasonForLeaving" "ROEReason" NOT NULL,
    "lastDayWorked" TIMESTAMP(3),
    "separationDate" TIMESTAMP(3),
    "interruptionDate" TIMESTAMP(3),
    "recallDate" TIMESTAMP(3),
    "insurableEarnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "insurableHours" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "payPeriods" JSONB NOT NULL,
    "firstPayPeriodStart" TIMESTAMP(3),
    "firstPayPeriodEnd" TIMESTAMP(3),
    "lastPayPeriodStart" TIMESTAMP(3),
    "lastPayPeriodEnd" TIMESTAMP(3),
    "vacationPay" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "otherEarnings" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "otherEarningsDetails" TEXT,
    "status" "ROEStatus" NOT NULL DEFAULT 'DRAFT',
    "xmlData" TEXT,
    "pdfPath" TEXT,
    "submittedToServiceCanada" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ROE_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE INDEX "Organization_slug_idx" ON "Organization"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "User_organizationId_email_key" ON "User"("organizationId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_token_key" ON "RefreshToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_userId_key" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_token_idx" ON "RefreshToken"("token");

-- CreateIndex
CREATE INDEX "Company_organizationId_idx" ON "Company"("organizationId");

-- CreateIndex
CREATE INDEX "Employee_companyId_idx" ON "Employee"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_companyId_employeeNumber_key" ON "Employee"("companyId", "employeeNumber");

-- CreateIndex
CREATE INDEX "TimeEntry_employeeId_idx" ON "TimeEntry"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "TimeEntry_employeeId_workDate_key" ON "TimeEntry"("employeeId", "workDate");

-- CreateIndex
CREATE INDEX "PayRun_companyId_idx" ON "PayRun"("companyId");

-- CreateIndex
CREATE INDEX "PayRunLine_payRunId_idx" ON "PayRunLine"("payRunId");

-- CreateIndex
CREATE INDEX "PayRunLine_employeeId_idx" ON "PayRunLine"("employeeId");

-- CreateIndex
CREATE INDEX "T4Slip_companyId_idx" ON "T4Slip"("companyId");

-- CreateIndex
CREATE INDEX "T4Slip_year_idx" ON "T4Slip"("year");

-- CreateIndex
CREATE UNIQUE INDEX "T4Slip_employeeId_year_companyId_key" ON "T4Slip"("employeeId", "year", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ROE_referenceNumber_key" ON "ROE"("referenceNumber");

-- CreateIndex
CREATE INDEX "ROE_employeeId_idx" ON "ROE"("employeeId");

-- CreateIndex
CREATE INDEX "ROE_companyId_idx" ON "ROE"("companyId");

-- CreateIndex
CREATE INDEX "ROE_status_idx" ON "ROE"("status");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Company" ADD CONSTRAINT "Company_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayRun" ADD CONSTRAINT "PayRun_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayRunLine" ADD CONSTRAINT "PayRunLine_payRunId_fkey" FOREIGN KEY ("payRunId") REFERENCES "PayRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayRunLine" ADD CONSTRAINT "PayRunLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "T4Slip" ADD CONSTRAINT "T4Slip_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "T4Slip" ADD CONSTRAINT "T4Slip_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ROE" ADD CONSTRAINT "ROE_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ROE" ADD CONSTRAINT "ROE_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

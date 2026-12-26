-- CreateTable
CREATE TABLE "PayPeriodHours" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "payPeriodStart" TIMESTAMP(3) NOT NULL,
    "payPeriodEnd" TIMESTAMP(3) NOT NULL,
    "regularHours" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "overtimeHours" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayPeriodHours_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PayPeriodHours_employeeId_idx" ON "PayPeriodHours"("employeeId");

-- CreateIndex
CREATE INDEX "PayPeriodHours_payPeriodStart_payPeriodEnd_idx" ON "PayPeriodHours"("payPeriodStart", "payPeriodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "PayPeriodHours_employeeId_payPeriodStart_payPeriodEnd_key" ON "PayPeriodHours"("employeeId", "payPeriodStart", "payPeriodEnd");

-- AddForeignKey
ALTER TABLE "PayPeriodHours" ADD CONSTRAINT "PayPeriodHours_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

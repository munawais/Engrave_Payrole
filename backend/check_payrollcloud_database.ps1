$ErrorActionPreference = "Stop"

Write-Host "PayrollCloud database check" -ForegroundColor Cyan
Write-Host ""

$backend = Read-Host "Enter backend folder path (example: C:\payroll-saas\backend)"

if (!(Test-Path $backend)) {
    Write-Host "Backend folder not found." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

$schema = Join-Path $backend "prisma\schema.prisma"
if (!(Test-Path $schema)) {
    Write-Host "prisma\schema.prisma was not found in that folder." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

Set-Location $backend

Write-Host ""
Write-Host "Starting Prisma Studio..." -ForegroundColor Green
Write-Host ""
Write-Host "In Prisma Studio, inspect these models:" -ForegroundColor Yellow
Write-Host "  1. PayPeriodHours"
Write-Host "  2. PayRun"
Write-Host "  3. PayRunLine"
Write-Host ""
Write-Host "Expected PayPeriodHours record:" -ForegroundColor Yellow
Write-Host "  payPeriodStart: 2026-08-23"
Write-Host "  payPeriodEnd:   2026-09-05"
Write-Host "  regularHours:   4"
Write-Host "  overtimeHours:  0"
Write-Host ""
Write-Host "Expected PayRunLine values:" -ForegroundColor Yellow
Write-Host "  regularHours: 4"
Write-Host "  overtimeHours: 0"
Write-Host "  ruleSetId: a7196bfb-ae65-4f12-b230-44e256576773"
Write-Host ""
Write-Host "This script only opens the database viewer. It does not create, update, or delete records." -ForegroundColor Green
Write-Host ""

npx prisma studio

Read-Host "Press Enter to exit"

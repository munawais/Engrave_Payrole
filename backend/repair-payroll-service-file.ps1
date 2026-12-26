$ErrorActionPreference = 'Stop'

$backend = 'C:\payroll-saas\backend'
$payrollFolder = Join-Path $backend 'src\payroll'
$expected = Join-Path $payrollFolder 'payroll.service.ts'

if (-not (Test-Path $payrollFolder)) {
  throw "Payroll folder not found: $payrollFolder"
}

$matches = @(Get-ChildItem -Path $payrollFolder -File -Filter '*.ts' | Where-Object {
  $_.Name -match 'payroll.*service|service.*payroll'
})

Write-Host "Payroll service candidates:" -ForegroundColor Cyan
$matches | ForEach-Object { Write-Host " - $($_.FullName)" }

if (Test-Path $expected) {
  Write-Host "Correct file already exists: $expected" -ForegroundColor Green
  exit 0
}

$candidate = $matches | Where-Object { $_.Name -ne 'payroll.service.ts' } | Select-Object -First 1

if (-not $candidate) {
  throw "No payroll service candidate found. Copy the complete payroll service file into $expected."
}

Copy-Item -LiteralPath $candidate.FullName -Destination $expected -Force
Write-Host "Copied $($candidate.Name) to payroll.service.ts" -ForegroundColor Green
Write-Host "Target: $expected" -ForegroundColor Green

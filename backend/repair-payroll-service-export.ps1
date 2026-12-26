$ErrorActionPreference = 'Stop'

$servicePath = 'C:\payroll-saas\backend\src\payroll\payroll.service.ts'

if (-not (Test-Path -LiteralPath $servicePath)) {
  throw "File not found: $servicePath"
}

$content = Get-Content -LiteralPath $servicePath -Raw

if ($content -notmatch 'class\s+PayrollService') {
  throw "The file does not contain a PayrollService class. Do not modify it automatically."
}

if ($content -notmatch 'export\s+(default\s+)?class\s+PayrollService') {
  $updated = [regex]::Replace($content, '(?m)^\s*class\s+PayrollService\b', 'export class PayrollService', 1)
  if ($updated -eq $content) {
    throw "PayrollService class was found but could not be changed safely."
  }
  Set-Content -LiteralPath $servicePath -Value $updated -Encoding utf8
  Write-Host "Added the named export to PayrollService." -ForegroundColor Green
} else {
  Write-Host "PayrollService is already exported." -ForegroundColor Green
}

Write-Host "File: $servicePath" -ForegroundColor Cyan

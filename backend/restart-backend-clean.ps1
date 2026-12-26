$ErrorActionPreference = "Stop"

$backend = "C:\payroll-saas\backend"

if (-not (Test-Path $backend)) {
  throw "Backend folder not found: $backend"
}

Set-Location $backend

Write-Host "Stopping Node.js processes..." -ForegroundColor Yellow
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

Start-Sleep -Seconds 2

$dist = Join-Path $backend "dist"
if (Test-Path $dist) {
  Write-Host "Removing stale dist folder..." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $dist
}

Write-Host "Building backend..." -ForegroundColor Cyan
npm run build

Write-Host "Starting backend in watch mode..." -ForegroundColor Green
npm run start:dev

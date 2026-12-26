$ErrorActionPreference = "Stop"

$BackendRoot = "C:\payroll-saas\backend"
$SchemaPath = Join-Path $BackendRoot "prisma\schema.prisma"
$ControllerPath = Join-Path $BackendRoot "src\payroll\payroll.controller.ts"
$ServicePath = Join-Path $BackendRoot "src\payroll\payroll.service.ts"
$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$BackupRoot = Join-Path $BackendRoot ".payrollcloud-backups\payrun-finalization-$Timestamp"

function Require-File([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw "Required file was not found: $Path"
  }
}

function Backup-File([string]$Path) {
  $Name = Split-Path -Leaf $Path
  Copy-Item -LiteralPath $Path -Destination (Join-Path $BackupRoot $Name) -Force
}

function Replace-Once([string]$Content, [string]$Old, [string]$New, [string]$Description) {
  $Count = ([regex]::Matches($Content, [regex]::Escape($Old))).Count
  if ($Count -ne 1) {
    throw "Could not safely update $Description. Expected exactly one matching location, found $Count. No source files were changed."
  }
  return $Content.Replace($Old, $New)
}

Require-File $SchemaPath
Require-File $ControllerPath
Require-File $ServicePath

New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
Backup-File $SchemaPath
Backup-File $ControllerPath
Backup-File $ServicePath

Write-Host "Backup created: $BackupRoot" -ForegroundColor Cyan

$schema = Get-Content -LiteralPath $SchemaPath -Raw
if ($schema -notmatch "(?m)^\s*finalizedAt\s+DateTime\?") {
  $schemaOld = @'
  createdAt                  DateTime        @default(now())
  updatedAt                  DateTime        @updatedAt
  company                    Company         @relation(fields: [companyId], references: [id], onDelete: Cascade)
'@
  $schemaNew = @'
  createdAt                  DateTime        @default(now())
  updatedAt                  DateTime        @updatedAt
  finalizedAt                DateTime?
  finalizedBy                String?
  company                    Company         @relation(fields: [companyId], references: [id], onDelete: Cascade)
'@
  $schema = Replace-Once $schema $schemaOld $schemaNew "PayRun finalization fields in prisma/schema.prisma"
  Set-Content -LiteralPath $SchemaPath -Value $schema -NoNewline
  Write-Host "Added finalizedAt and finalizedBy to PayRun." -ForegroundColor Green
} else {
  Write-Host "PayRun finalization fields already exist; schema was not changed." -ForegroundColor Yellow
}

$controller = Get-Content -LiteralPath $ControllerPath -Raw
if ($controller -notmatch "(?m)^\s*finalize\(@Request\(\) req") {
  $controllerOld = @'
@Post(':id/calculate')
calculate(@Request() req: any, @Param('id') id: string) {
return this.payrollService.calculate(id, req.user.organizationId);
}
'@
  $controllerNew = @'
@Post(':id/calculate')
calculate(@Request() req: any, @Param('id') id: string) {
return this.payrollService.calculate(id, req.user.organizationId);
}

@Post(':id/finalize')
finalize(@Request() req: any, @Param('id') id: string) {
return this.payrollService.finalize(id, req.user.id, req.user.organizationId);
}
'@
  $controller = Replace-Once $controller $controllerOld $controllerNew "finalize route in payroll.controller.ts"
  Set-Content -LiteralPath $ControllerPath -Value $controller -NoNewline
  Write-Host "Added POST /pay-runs/:id/finalize." -ForegroundColor Green
} else {
  Write-Host "Finalize route already exists; controller was not changed." -ForegroundColor Yellow
}

$service = Get-Content -LiteralPath $ServicePath -Raw
if ($service -notmatch "(?m)^\s*async finalize\(") {
  $serviceMarker = "async findAll(organizationId: string) {"
  $finalizeMethod = @'
async finalize(payRunId: string, userId: string, organizationId: string) {
const payRun = await this.prisma.payRun.findUnique({
where: { id: payRunId },
include: { lines: { include: { employee: true, ruleSet: true } } },
});

if (!payRun) throw new NotFoundException(`PayRun ${payRunId} not found`);
await this.assertCompanyAccess(payRun.companyId, organizationId);

if (payRun.status !== 'CALCULATED') {
throw new BadRequestException('Only a calculated pay run can be finalized.');
}

await this.prisma.payRun.update({
where: { id: payRunId },
data: {
status: 'FINALIZED',
finalizedAt: new Date(),
finalizedBy: userId,
},
});

return this.getPayRunWithLines(payRunId, organizationId);
}

'@
  $Count = ([regex]::Matches($service, [regex]::Escape($serviceMarker))).Count
  if ($Count -ne 1) {
    throw "Could not safely add finalize() to payroll.service.ts. Expected exactly one findAll marker, found $Count. No service changes were made."
  }
  $service = $service.Replace($serviceMarker, "$finalizeMethod$serviceMarker")
  Set-Content -LiteralPath $ServicePath -Value $service -NoNewline
  Write-Host "Added database-backed finalize() service method." -ForegroundColor Green
} else {
  Write-Host "finalize() already exists; service was not changed." -ForegroundColor Yellow
}

Push-Location $BackendRoot
try {
  Write-Host "Formatting Prisma schema..." -ForegroundColor Cyan
  npx prisma format
  if ($LASTEXITCODE -ne 0) { throw "Prisma format failed with exit code $LASTEXITCODE." }

  Write-Host "Creating and applying database migration..." -ForegroundColor Cyan
  npx prisma migrate dev --name add_payrun_finalization
  if ($LASTEXITCODE -ne 0) { throw "Prisma migration failed with exit code $LASTEXITCODE." }

  Write-Host "Generating Prisma client..." -ForegroundColor Cyan
  npx prisma generate
  if ($LASTEXITCODE -ne 0) { throw "Prisma generate failed with exit code $LASTEXITCODE." }
}
finally {
  Pop-Location
}

Write-Host "" 
Write-Host "SUCCESS" -ForegroundColor Green
Write-Host "Database-backed pay-run finalization is installed." -ForegroundColor Green
Write-Host "Backup saved to: $BackupRoot" -ForegroundColor Cyan
Write-Host "" 
Write-Host "Next: restart the backend, then send the current dashboard page.tsx so the Finalize payroll button can be added." -ForegroundColor Yellow
Read-Host "Press Enter to exit"
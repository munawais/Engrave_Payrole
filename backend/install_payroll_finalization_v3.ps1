$ErrorActionPreference = 'Stop'

$BackendRoot = 'C:\payroll-saas\backend'
$SchemaPath = Join-Path $BackendRoot 'prisma\schema.prisma'
$ControllerPath = Join-Path $BackendRoot 'src\payroll\payroll.controller.ts'
$ServicePath = Join-Path $BackendRoot 'src\payroll\payroll.service.ts'
$Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupRoot = Join-Path $BackendRoot ('.payrollcloud-backups\payrun-finalization-v3-' + $Timestamp)

function Require-File([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw ('Required file was not found: ' + $Path)
  }
}

function Backup-File([string]$Path) {
  Copy-Item -LiteralPath $Path -Destination (Join-Path $BackupRoot (Split-Path -Leaf $Path)) -Force
}

function Write-Source([string]$Path, [string]$Content) {
  [System.IO.File]::WriteAllText($Path, $Content, [System.Text.UTF8Encoding]::new($false))
}

Require-File $SchemaPath
Require-File $ControllerPath
Require-File $ServicePath
New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
Backup-File $SchemaPath
Backup-File $ControllerPath
Backup-File $ServicePath
Write-Host ('Backup created: ' + $BackupRoot) -ForegroundColor Cyan

$schema = Get-Content -LiteralPath $SchemaPath -Raw
if ($schema -notmatch '(?m)^\s*finalizedAt\s+DateTime\?') {
  $payRunPattern = '(?ms)(model\s+PayRun\s*\{.*?\n\s*updatedAt\s+DateTime\s+@updatedAt)(.*?\n\s*company\s+Company\s+@relation)'
  if ($schema -notmatch $payRunPattern) {
    throw 'Could not find the PayRun updatedAt/company section in prisma/schema.prisma. Source files were not changed after the backup.'
  }
  $replacement = '$1' + "`n  finalizedAt                DateTime?`n  finalizedBy                String?" + '$2'
  $schema = [regex]::Replace($schema, $payRunPattern, $replacement, 1)
  Write-Source $SchemaPath $schema
  Write-Host 'Added finalizedAt and finalizedBy to PayRun.' -ForegroundColor Green
} else {
  Write-Host 'PayRun finalization fields already exist; schema was not changed.' -ForegroundColor Yellow
}

$controller = Get-Content -LiteralPath $ControllerPath -Raw
if ($controller -notmatch ":id/finalize") {
  $classClose = $controller.LastIndexOf('}')
  if ($classClose -lt 0) {
    throw 'Could not find the end of PayrollController. Source files were not changed after the backup.'
  }
  $finalizeRoute = @'

@Post(':id/finalize')
finalize(@Request() req: any, @Param('id') id: string) {
return this.payrollService.finalize(id, req.user.id, req.user.organizationId);
}
'@
  $controller = $controller.Insert($classClose, $finalizeRoute)
  Write-Source $ControllerPath $controller
  Write-Host 'Added POST /pay-runs/:id/finalize.' -ForegroundColor Green
} else {
  Write-Host 'Finalize route already exists; controller was not changed.' -ForegroundColor Yellow
}

$service = Get-Content -LiteralPath $ServicePath -Raw
if ($service -notmatch '(?m)^\s*async\s+finalize\s*\(') {
  $classClose = $service.LastIndexOf('}')
  if ($classClose -lt 0) {
    throw 'Could not find the end of PayrollService. Source files were not changed after the backup.'
  }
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
  $service = $service.Insert($classClose, $finalizeMethod)
  Write-Source $ServicePath $service
  Write-Host 'Added database-backed finalize() service method.' -ForegroundColor Green
} else {
  Write-Host 'finalize() already exists; service was not changed.' -ForegroundColor Yellow
}

Push-Location $BackendRoot
try {
  Write-Host 'Formatting Prisma schema...' -ForegroundColor Cyan
  npx prisma format
  if ($LASTEXITCODE -ne 0) { throw ('Prisma format failed with exit code ' + $LASTEXITCODE + '.') }

  Write-Host 'Creating and applying database migration...' -ForegroundColor Cyan
  npx prisma migrate dev --name add_payrun_finalization
  if ($LASTEXITCODE -ne 0) { throw ('Prisma migration failed with exit code ' + $LASTEXITCODE + '.') }

  Write-Host 'Generating Prisma client...' -ForegroundColor Cyan
  npx prisma generate
  if ($LASTEXITCODE -ne 0) { throw ('Prisma generate failed with exit code ' + $LASTEXITCODE + '.') }
}
finally {
  Pop-Location
}

Write-Host ''
Write-Host 'SUCCESS' -ForegroundColor Green
Write-Host 'Database-backed pay-run finalization is installed.' -ForegroundColor Green
Write-Host ('Backup saved to: ' + $BackupRoot) -ForegroundColor Cyan
Write-Host ''
Write-Host 'Restart the backend with: npm run start:dev' -ForegroundColor Yellow
Read-Host 'Press Enter to exit'
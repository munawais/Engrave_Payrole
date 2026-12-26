$ErrorActionPreference = 'Stop'

$BackendRoot = 'C:\payroll-saas\backend'
$SchemaPath = Join-Path $BackendRoot 'prisma\schema.prisma'
$ControllerPath = Join-Path $BackendRoot 'src\payroll\payroll.controller.ts'
$ServicePath = Join-Path $BackendRoot 'src\payroll\payroll.service.ts'
$Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupRoot = Join-Path $BackendRoot ('.payrollcloud-backups\payrun-paid-test-status-' + $Timestamp)

function Require-File([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw ('Required file was not found: ' + $Path) }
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
if ($schema -notmatch '(?m)^\s*paidAt\s+DateTime\?') {
  $pattern = '(?ms)(model\s+PayRun\s*\{.*?\n\s*finalizedBy\s+String\?)(.*?\n\s*company\s+Company\s+@relation)'
  if ($schema -notmatch $pattern) {
    throw 'Could not find finalizedBy/company section in PayRun. Install finalization first, then retry. Source files were not changed after the backup.'
  }
  $replacement = '$1' + "`n  paidAt                     DateTime?`n  paidBy                     String?`n  paymentDate               DateTime?`n  paymentMethod             String?`n  paymentReference          String?" + '$2'
  $schema = [regex]::Replace($schema, $pattern, $replacement, 1)
  Write-Source $SchemaPath $schema
  Write-Host 'Added paidAt, paidBy, paymentDate, paymentMethod, and paymentReference to PayRun.' -ForegroundColor Green
} else {
  Write-Host 'Payment fields already exist; schema was not changed.' -ForegroundColor Yellow
}

$controller = Get-Content -LiteralPath $ControllerPath -Raw
if ($controller -notmatch ':id/mark-paid') {
  $classClose = $controller.LastIndexOf('}')
  if ($classClose -lt 0) { throw 'Could not find the end of PayrollController. Source files were not changed after the backup.' }
  $route = @'

@Post(':id/mark-paid')
markPaid(@Request() req: any, @Param('id') id: string, @Body() body: any) {
return this.payrollService.markPaid(id, body, req.user.id, req.user.organizationId);
}
'@
  $controller = $controller.Insert($classClose, $route)
  Write-Source $ControllerPath $controller
  Write-Host 'Added POST /pay-runs/:id/mark-paid.' -ForegroundColor Green
} else {
  Write-Host 'Mark-paid route already exists; controller was not changed.' -ForegroundColor Yellow
}

$service = Get-Content -LiteralPath $ServicePath -Raw
if ($service -notmatch '(?m)^\s*async\s+markPaid\s*\(') {
  $classClose = $service.LastIndexOf('}')
  if ($classClose -lt 0) { throw 'Could not find the end of PayrollService. Source files were not changed after the backup.' }
  $method = @'

async markPaid(payRunId: string, body: any, userId: string, organizationId: string) {
const payRun = await this.prisma.payRun.findUnique({ where: { id: payRunId } });
if (!payRun) throw new NotFoundException(`PayRun ${payRunId} not found`);
await this.assertCompanyAccess(payRun.companyId, organizationId);

if (payRun.status !== 'FINALIZED') {
throw new BadRequestException('Only a finalized pay run can be marked as paid.');
}

const paymentDate = body?.paymentDate ? new Date(body.paymentDate) : new Date();
if (Number.isNaN(paymentDate.getTime())) {
throw new BadRequestException('A valid payment date is required.');
}

const paymentMethod = String(body?.paymentMethod || 'TEST').trim().toUpperCase();
const paymentReference = body?.paymentReference ? String(body.paymentReference).trim() : null;

await this.prisma.payRun.update({
where: { id: payRunId },
data: {
status: 'PAID',
paidAt: new Date(),
paidBy: userId,
paymentDate,
paymentMethod,
paymentReference,
},
});

return this.getPayRunWithLines(payRunId, organizationId);
}
'@
  $service = $service.Insert($classClose, $method)
  Write-Source $ServicePath $service
  Write-Host 'Added database-backed markPaid() service method.' -ForegroundColor Green
} else {
  Write-Host 'markPaid() already exists; service was not changed.' -ForegroundColor Yellow
}

Push-Location $BackendRoot
try {
  Write-Host 'Formatting Prisma schema...' -ForegroundColor Cyan
  npx prisma format
  if ($LASTEXITCODE -ne 0) { throw ('Prisma format failed with exit code ' + $LASTEXITCODE + '.') }

  Write-Host 'Creating and applying database migration...' -ForegroundColor Cyan
  npx prisma migrate dev --name add_payrun_payment_record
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
Write-Host 'Database-backed TEST payment recording is installed.' -ForegroundColor Green
Write-Host ('Backup saved to: ' + $BackupRoot) -ForegroundColor Cyan
Write-Host ''
Write-Host 'This script does NOT send money, contact a bank, create a direct-deposit file, or submit anything to CRA.' -ForegroundColor Yellow
Write-Host 'Restart the backend with: npm run start:dev' -ForegroundColor Yellow
Read-Host 'Press Enter to exit'
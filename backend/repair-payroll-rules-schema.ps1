$schemaPath = Join-Path $PSScriptRoot 'prisma\schema.prisma'

if (-not (Test-Path $schemaPath)) {
  throw "Could not find prisma\schema.prisma. Run this script from the backend folder."
}

$schema = Get-Content $schemaPath -Raw

$schema = $schema -replace '^\uFEFF', ''
$schema = $schema -replace '(?m)^\s*@@index\(\[ruleSetId\]\)\r?\n', ''

$payRunStart = $schema.IndexOf('model PayRun {')
if ($payRunStart -lt 0) {
  throw 'Could not find model PayRun.'
}

$payRunEnd = $schema.IndexOf("`n}", $payRunStart)
if ($payRunEnd -lt 0) {
  throw 'Could not find the end of model PayRun.'
}
$payRunEnd += 2
$payRun = $schema.Substring($payRunStart, $payRunEnd - $payRunStart)

if ($payRun -notmatch '(?m)^\s*ruleSetId\s+String\?') {
  $payRun = $payRun -replace '(?m)(^\s*createdBy\s+String\s*)$', '$1`r`n  ruleSetId                  String?'
}

if ($payRun -notmatch '(?m)^\s*ruleSet\s+PayrollRuleSet\?') {
  $payRun = $payRun -replace '(?m)(^\s*company\s+Company\s+@relation\(fields: \[companyId\], references: \[id\], onDelete: Cascade\)\s*)$', '$1`r`n  ruleSet  PayrollRuleSet? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)'
}

if ($payRun -notmatch '@@index\(\[ruleSetId\]\)') {
  $payRun = $payRun -replace '(?m)(^\s*@@index\(\[companyId\]\)\s*)$', '$1`r`n  @@index([ruleSetId])'
}

$schema = $schema.Substring(0, $payRunStart) + $payRun + $schema.Substring($payRunEnd)

if ($schema -notmatch 'model PayrollRuleSet') {
  $ruleSetModel = @'

model PayrollRuleSet {
  id                     String   @id @default(uuid())
  name                   String
  version                String
  effectiveFrom          DateTime
  effectiveTo            DateTime?
  province               String   @default("BC")
  cppRate                Decimal  @db.Decimal(8, 6)
  cppExemption           Decimal  @db.Decimal(12, 2)
  cppMaximumPensionable  Decimal  @db.Decimal(12, 2)
  cppMaximumEmployee     Decimal  @db.Decimal(12, 2)
  cpp2Rate               Decimal  @db.Decimal(8, 6)
  cpp2MaximumPensionable Decimal  @db.Decimal(12, 2)
  cpp2MaximumEmployee    Decimal  @db.Decimal(12, 2)
  eiRate                 Decimal  @db.Decimal(8, 6)
  eiMaximumInsurable     Decimal  @db.Decimal(12, 2)
  eiMaximumEmployee      Decimal  @db.Decimal(12, 2)
  federalBasicAmount     Decimal  @db.Decimal(12, 2)
  provincialBasicAmount  Decimal  @db.Decimal(12, 2)
  federalTaxBrackets     Json
  provincialTaxBrackets  Json
  source                 String?
  isActive               Boolean  @default(true)
  createdAt              DateTime @default(now())
  updatedAt              DateTime @updatedAt

  payRuns PayRun[]

  @@unique([version, province])
  @@index([province, effectiveFrom])
}
'@
  $schema = $schema.TrimEnd() + $ruleSetModel
}

Set-Content -Path $schemaPath -Value $schema -Encoding utf8
Write-Host 'Schema repaired successfully.'
Write-Host 'Run: npx prisma format'

$schemaPath = Join-Path $PSScriptRoot 'prisma\schema.prisma'

if (-not (Test-Path $schemaPath)) {
  throw "Could not find prisma\schema.prisma. Run this script from the backend folder."
}

$schema = Get-Content $schemaPath -Raw

if ($schema -notmatch 'model PayrollRuleSet') {
  $ruleSetModel = @'

model PayrollRuleSet {
  id                      String   @id @default(uuid())
  name                    String
  version                 String
  effectiveFrom           DateTime
  effectiveTo             DateTime?
  province                String   @default("BC")
  cppRate                 Decimal  @db.Decimal(8, 6)
  cppExemption            Decimal  @db.Decimal(12, 2)
  cppMaximumPensionable   Decimal  @db.Decimal(12, 2)
  cppMaximumEmployee      Decimal  @db.Decimal(12, 2)
  cpp2Rate                Decimal  @db.Decimal(8, 6)
  cpp2MaximumPensionable  Decimal  @db.Decimal(12, 2)
  cpp2MaximumEmployee     Decimal  @db.Decimal(12, 2)
  eiRate                  Decimal  @db.Decimal(8, 6)
  eiMaximumInsurable      Decimal  @db.Decimal(12, 2)
  eiMaximumEmployee       Decimal  @db.Decimal(12, 2)
  federalBasicAmount      Decimal  @db.Decimal(12, 2)
  provincialBasicAmount   Decimal  @db.Decimal(12, 2)
  federalTaxBrackets      Json
  provincialTaxBrackets   Json
  source                  String?
  isActive                Boolean  @default(true)
  createdAt               DateTime @default(now())
  updatedAt               DateTime @updatedAt

  payRuns PayRun[]

  @@unique([version, province])
  @@index([province, effectiveFrom])
}
'@
  $schema = $schema.TrimEnd() + $ruleSetModel
}

if ($schema -notmatch 'ruleSetId\s+String\?') {
  $payRunMarker = '  createdBy                  String'
  if ($schema -notmatch [regex]::Escape($payRunMarker)) {
    throw "Could not find the PayRun model fields. No changes were made."
  }
  $schema = $schema.Replace(
    $payRunMarker,
    "$payRunMarker`n  ruleSetId                  String?"
  )
}

if ($schema -notmatch 'ruleSet\s+PayrollRuleSet\?') {
  $payRunRelationMarker = '  company Company      @relation(fields: [companyId], references: [id], onDelete: Cascade)'
  if ($schema -notmatch [regex]::Escape($payRunRelationMarker)) {
    throw "Could not find the PayRun relations. No changes were made."
  }
  $schema = $schema.Replace(
    $payRunRelationMarker,
    "$payRunRelationMarker`n  ruleSet  PayrollRuleSet? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)"
  )
}

if ($schema -notmatch '@@index\(\[ruleSetId\]\)') {
  $payRunIndexMarker = '  @@index([companyId])'
  if ($schema -notmatch [regex]::Escape($payRunIndexMarker)) {
    throw "Could not find the PayRun indexes. No changes were made."
  }
  $schema = $schema.Replace(
    $payRunIndexMarker,
    "$payRunIndexMarker`n  @@index([ruleSetId])"
  )
}

Set-Content -Path $schemaPath -Value $schema -Encoding UTF8

Write-Host "Updated prisma\schema.prisma successfully."
Write-Host "Next commands:"
Write-Host "npx prisma format"
Write-Host "npx prisma generate"
Write-Host "npx prisma migrate dev --name add_payroll_rule_sets"

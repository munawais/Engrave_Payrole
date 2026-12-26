$schemaPath = Join-Path $PSScriptRoot 'prisma\schema.prisma'

if (-not (Test-Path $schemaPath)) {
  throw "Could not find prisma\schema.prisma. Run this script from the backend folder."
}

$schema = [System.IO.File]::ReadAllText($schemaPath)
$schema = $schema.TrimStart([char]0xFEFF)
$schema = $schema -replace '\\uFEFF', ''
$schema = $schema -replace '`r`n', "`r`n"
$schema = $schema -replace '`n', "`n"
$schema = $schema -replace '(?m)^\s*@@index\(\[ruleSetId\]\)\s*$', ''
$schema = $schema -replace '(?m)^\s*@@index\(\[companyId\]\)\s*`r`n\s*@@index\(\[ruleSetId\]\)', "  @@index([companyId])`r`n  @@index([ruleSetId])"

$payRunStart = $schema.IndexOf('model PayRun {')
if ($payRunStart -lt 0) { throw 'Could not find model PayRun.' }
$payRunEnd = $schema.IndexOf("`n}", $payRunStart)
if ($payRunEnd -lt 0) { throw 'Could not find the end of model PayRun.' }
$payRunEnd += 2
$payRun = $schema.Substring($payRunStart, $payRunEnd - $payRunStart)

if ($payRun -notmatch '(?m)^\s*ruleSetId\s+String\?') {
  $payRun = $payRun -replace '(?m)^\s*createdBy\s+String\s*$', "  createdBy                  String`r`n  ruleSetId                  String?"
}
if ($payRun -notmatch '(?m)^\s*ruleSet\s+PayrollRuleSet\?') {
  $payRun = $payRun -replace '(?m)^\s*company\s+Company\s+@relation\(fields: \[companyId\], references: \[id\], onDelete: Cascade\)\s*$', "  company Company      @relation(fields: [companyId], references: [id], onDelete: Cascade)`r`n  ruleSet  PayrollRuleSet? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)"
}
if ($payRun -notmatch '@@index\(\[ruleSetId\]\)') {
  $payRun = $payRun -replace '(?m)^\s*@@index\(\[companyId\]\)\s*$', "  @@index([companyId])`r`n  @@index([ruleSetId])"
}

$schema = $schema.Substring(0, $payRunStart) + $payRun + $schema.Substring($payRunEnd)

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($schemaPath, $schema, $utf8NoBom)
Write-Host 'Final schema repair completed without a UTF-8 BOM or literal escape sequences.'
Write-Host 'Run: npx prisma format'

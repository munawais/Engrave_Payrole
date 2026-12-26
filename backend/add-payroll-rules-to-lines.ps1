$schemaPath = Join-Path $PSScriptRoot 'prisma\schema.prisma'
if (-not (Test-Path $schemaPath)) { throw 'Run this script from the backend folder.' }

$schema = [System.IO.File]::ReadAllText($schemaPath)
$schema = $schema.TrimStart([char]0xFEFF)
$schema = $schema -replace '\\uFEFF', ''

$payRunRuleLine = '  ruleSetId                  String?'
$payRunRuleRelation = '  ruleSet  PayrollRuleSet? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)'
$payRunRuleIndex = '  @@index([ruleSetId])'

$payRunStart = $schema.IndexOf('model PayRun {')
$payRunLineStart = $schema.IndexOf('model PayRunLine {')
if ($payRunStart -lt 0 -or $payRunLineStart -lt 0) { throw 'Could not find PayRun or PayRunLine.' }
$payRunEnd = $schema.IndexOf("`n}", $payRunStart) + 2
$payRun = $schema.Substring($payRunStart, $payRunEnd - $payRunStart)
$payRun = $payRun.Replace($payRunRuleLine, '').Replace($payRunRuleRelation, '').Replace($payRunRuleIndex, '')
$payRun = $payRun -replace '(?m)\r?\n\s*\r?\n', "`r`n"
$schema = $schema.Substring(0, $payRunStart) + $payRun + $schema.Substring($payRunEnd)

$payRunLineStart = $schema.IndexOf('model PayRunLine {')
$payRunLineEnd = $schema.IndexOf("`n}", $payRunLineStart) + 2
$payRunLine = $schema.Substring($payRunLineStart, $payRunLineEnd - $payRunLineStart)
if ($payRunLine -notmatch '(?m)^\s*ruleSetId\s+String\?') {
  $payRunLine = $payRunLine -replace '(?m)^\s*employeeId\s+String\s*$', "  employeeId                 String`r`n  ruleSetId                  String?"
}
if ($payRunLine -notmatch '(?m)^\s*ruleSet\s+PayrollRuleSet\?') {
  $payRunLine = $payRunLine -replace '(?m)^\s*employee\s+Employee\s+@relation\(fields: \[employeeId\], references: \[id\], onDelete: Cascade\)\s*$', "  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)`r`n  ruleSet   PayrollRuleSet? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)"
}
if ($payRunLine -notmatch '@@index\(\[ruleSetId\]\)') {
  $payRunLine = $payRunLine -replace '(?m)^\s*@@index\(\[employeeId\]\)\s*$', "  @@index([employeeId])`r`n  @@index([ruleSetId])"
}
$schema = $schema.Substring(0, $payRunLineStart) + $payRunLine + $schema.Substring($payRunLineEnd)

$schema = $schema -replace '(?m)^\s*payRuns\s+PayRun\[\]\s*$', '  payRuns PayRun[]'

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($schemaPath, $schema, $utf8NoBom)
Write-Host 'Updated PayRunLine with province ruleset relation.'
Write-Host 'Run: npx prisma format'

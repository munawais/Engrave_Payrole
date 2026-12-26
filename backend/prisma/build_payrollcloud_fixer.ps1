param(
    [string]$ProjectRoot = ""
)

$ErrorActionPreference = "Stop"

function Stop-WithMessage([string]$Message) {
    Write-Host "`nERROR: $Message" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

try {
    if ([string]::IsNullOrWhiteSpace($ProjectRoot)) {
        $ProjectRoot = Read-Host "Enter the full path to your PayrollCloud backend project"
    }

    $ProjectRoot = (Resolve-Path $ProjectRoot -ErrorAction Stop).Path
    $schema = Join-Path $ProjectRoot "prisma\schema.prisma"
    $service = Join-Path $ProjectRoot "src\payroll\payroll.service.ts"

    if (!(Test-Path $schema)) {
        Stop-WithMessage "prisma\schema.prisma was not found. Choose the backend project folder containing the prisma folder."
    }

    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $backup = Join-Path $ProjectRoot ".payrollcloud-backups\$stamp"
    New-Item -ItemType Directory -Force -Path $backup | Out-Null
    Copy-Item $schema (Join-Path $backup "schema.prisma")
    if (Test-Path $service) {
        Copy-Item $service (Join-Path $backup "payroll.service.ts")
    }

    $text = Get-Content $schema -Raw
    $rulesetMatch = [regex]::Match($text, "model\s+(\w*Ruleset\w*)\s*\{", [Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if (!$rulesetMatch.Success) {
        Stop-WithMessage "Could not find the CRA ruleset model in schema.prisma. The backup was created at $backup."
    }
    $rulesetModel = $rulesetMatch.Groups[1].Value

    $lineMatch = [regex]::Match($text, "model\s+PayRunLine\s*\{")
    if (!$lineMatch.Success) {
        Stop-WithMessage "Could not find model PayRunLine. The backup was created at $backup."
    }

    $lineStart = $lineMatch.Index
    $tail = $text.Substring($lineMatch.Index + $lineMatch.Length)
    $nextModel = [regex]::Match($tail, "\r?\n\}\s*\r?\n\s*model\s+")
    if (!$nextModel.Success) {
        Stop-WithMessage "Could not determine the end of PayRunLine. The backup was created at $backup."
    }

    $lineEnd = $lineMatch.Index + $lineMatch.Length + $nextModel.Index + 2
    $block = $text.Substring($lineStart, $lineEnd - $lineStart)

    if ($block -notmatch "(?m)^\s*ruleSetId\s+") {
        $block = [regex]::Replace($block, "(\r?\n\s*employeeId\s+String\s*)", '$1' + "`r`n  ruleSetId                  String?", 1)
    }

    if ($block -notmatch "(?m)^\s*ruleSet\s+") {
        $relation = "`r`n  ruleSet    $rulesetModel? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)"
        $block = [regex]::Replace($block, "(\r?\n\s*employee\s+[^\r\n]+)", '$1' + $relation, 1)
    }

    if ($block -notmatch "@@index\(\[ruleSetId\]\)") {
        $block = [regex]::Replace($block, "(\r?\n\s*@@index\(\[employeeId\]\))", '$1' + "`r`n`r`n  @@index([ruleSetId])", 1)
    }

    $text = $text.Substring(0, $lineStart) + $block + $text.Substring($lineEnd)
    Set-Content -Path $schema -Value $text -NoNewline

    if (Test-Path $service) {
        $serviceText = Get-Content $service -Raw
        if ($serviceText -notmatch "ruleSetId\s*:\s*rules\.id") {
            Write-Warning "payroll.service.ts does not visibly contain ruleSetId: rules.id. Review it manually."
        }
        if ($serviceText -notmatch "ruleSet\s*:\s*true") {
            Write-Warning "payroll.service.ts does not visibly include ruleSet: true. Review it manually."
        }
    }

    Push-Location $ProjectRoot
    try {
        if (!(Get-Command npx -ErrorAction SilentlyContinue)) {
            Stop-WithMessage "Node.js/npm was not found. Install Node.js, then run this tool again."
        }

        npx prisma format
        npx prisma migrate dev --name add_payrun_line_ruleset_relation
        npx prisma generate
    }
    finally {
        Pop-Location
    }

    Write-Host "`nSUCCESS" -ForegroundColor Green
    Write-Host "Ruleset relation patched using model: $rulesetModel"
    Write-Host "Backup: $backup"
    Write-Host "`nNext steps:"
    Write-Host "1. Fix the dashboard date inputs to use controlled YYYY-MM-DD strings."
    Write-Host "2. Restart the backend and frontend."
    Write-Host "3. Create and calculate a NEW pay run for QA-RULESET-TEST-001."
    Write-Host "4. Confirm ruleSetId, ruleset province, and ruleset version are returned."
}
catch {
    Write-Host "`nFAILED: $($_.Exception.Message)" -ForegroundColor Red
}

Read-Host "Press Enter to exit"

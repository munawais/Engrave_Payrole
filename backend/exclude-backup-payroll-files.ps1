$tsconfigPath = Join-Path $PSScriptRoot 'tsconfig.json'
if (-not (Test-Path $tsconfigPath)) { throw 'Could not find tsconfig.json. Run this script from the backend folder.' }

$tsconfig = Get-Content $tsconfigPath -Raw | ConvertFrom-Json

if (-not $tsconfig.exclude) {
  $tsconfig | Add-Member -MemberType NoteProperty -Name exclude -Value @()
}

$existing = @($tsconfig.exclude)
$patterns = @(
  'src/**/backup*.ts',
  'src/**/backup*.tsx',
  'src/**/*.backup.ts',
  'src/**/*.backup.tsx'
)

foreach ($pattern in $patterns) {
  if ($existing -notcontains $pattern) {
    $existing += $pattern
  }
}
$tsconfig.exclude = $existing

$json = $tsconfig | ConvertTo-Json -Depth 20
Set-Content -Path $tsconfigPath -Value $json -Encoding utf8
Write-Host 'Updated tsconfig.json to exclude backup TypeScript files.'
Write-Host 'Restart npm run start:dev after this script completes.'

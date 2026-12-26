$tsconfigPath = Join-Path $PSScriptRoot 'tsconfig.json'
if (-not (Test-Path $tsconfigPath)) { throw 'Could not find tsconfig.json. Run this script from the backend folder.' }

$tsconfig = Get-Content $tsconfigPath -Raw | ConvertFrom-Json

if (-not $tsconfig.exclude) {
  $tsconfig | Add-Member -MemberType NoteProperty -Name exclude -Value @()
}

$existing = @($tsconfig.exclude)
foreach ($pattern in @('dist', 'node_modules')) {
  if ($existing -notcontains $pattern) { $existing += $pattern }
}
$tsconfig.exclude = $existing

if ($tsconfig.compilerOptions) {
  $tsconfig.compilerOptions.rootDir = './src'
  $tsconfig.compilerOptions.outDir = './dist'
}

$tsconfig | ConvertTo-Json -Depth 20 | Set-Content $tsconfigPath -Encoding utf8
Write-Host 'Updated tsconfig.json to exclude dist and node_modules.'
Write-Host 'Stop the running server, delete dist, then restart npm run start:dev.'

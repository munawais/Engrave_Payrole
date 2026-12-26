$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "This script will open the dashboard response in your default browser."
Write-Host "You will not need to copy or share an access token."
Write-Host ""

Start-Process "http://localhost:3000/dashboard"

Write-Host "1. Wait for the dashboard to load."
Write-Host "2. Press F12 in the browser."
Write-Host "3. Click Network."
Write-Host "4. Refresh the dashboard with Ctrl+R."
Write-Host "5. Type pay-runs in the Network filter."
Write-Host "6. Click the pay-runs request."
Write-Host "7. Click Response and copy the JSON."
Write-Host ""
Write-Host "Do not copy or share Authorization headers or tokens."

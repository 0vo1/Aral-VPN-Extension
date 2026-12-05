# Builds aral-vpn-host.exe with Go (https://go.dev/dl/).
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force -Path dist | Out-Null
go build -trimpath -ldflags "-s -w -H windowsgui" -o dist\aral-vpn-host.exe .
Write-Host "built native-host\dist\aral-vpn-host.exe" -ForegroundColor Green

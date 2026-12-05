# Aral VPN — browser helper installer.
# Per-user only: writes to %LOCALAPPDATA%\AralVPNExtension and HKCU. No admin.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 -Uninstall
[CmdletBinding()]
param(
    [switch]$Uninstall,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$HostName       = 'com.aral.vpn'
$ExtensionId    = 'anbgpjleecnpjgminpadmhnpanglabki'
$SingBoxVersion = '1.14.7'
$Repo           = '0vo1/Aral-VPN-Extension'
$InstallDir     = Join-Path $env:LOCALAPPDATA 'AralVPNExtension'
$HostExe        = Join-Path $InstallDir 'aral-vpn-host.exe'
$CoreExe        = Join-Path $InstallDir 'sing-box.exe'
$ManifestPath   = Join-Path $InstallDir 'com.aral.vpn.chrome.json'

$RegistryKeys = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName",
    "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName",
    "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$HostName",
    "HKCU:\Software\Chromium\NativeMessagingHosts\$HostName"
)

function Write-Step($text) { Write-Host "  $text" -ForegroundColor DarkGray }
function Write-Ok($text) { Write-Host "  [ok] $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "  [!] $text" -ForegroundColor Yellow }

Write-Host ''
Write-Host '  Aral VPN - browser helper' -ForegroundColor Yellow
Write-Host '  ---------------------------------------------' -ForegroundColor DarkGray

if ($Uninstall) {
    foreach ($key in $RegistryKeys) {
        if (Test-Path $key) { Remove-Item $key -Recurse -Force }
    }
    Get-Process 'sing-box', 'aral-vpn-host' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    if (Test-Path $InstallDir) { Remove-Item $InstallDir -Recurse -Force }
    Write-Ok 'Aral VPN helper removed. The extension itself can be removed from the browser.'
    return
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

# 1) Native messaging host ---------------------------------------------------
$localHost = Join-Path $PSScriptRoot 'aral-vpn-host.exe'
if (-not (Test-Path $localHost)) {
    $built = Join-Path $PSScriptRoot '..\native-host\dist\aral-vpn-host.exe'
    if (Test-Path $built) { $localHost = (Resolve-Path $built).Path }
}
if ((Test-Path $localHost) -and ($localHost -ne $HostExe)) {
    Copy-Item $localHost $HostExe -Force
    Write-Ok 'helper copied from the installer folder'
} elseif (-not (Test-Path $HostExe) -or $Force) {
    # The helper binary lives in the repository itself, so installation works
    # without publishing a release. The release URL is only a last resort.
    $urls = @(
        "https://raw.githubusercontent.com/$Repo/main/native-host/dist/aral-vpn-host.exe",
        "https://github.com/$Repo/raw/main/native-host/dist/aral-vpn-host.exe",
        "https://github.com/$Repo/releases/latest/download/aral-vpn-host.exe"
    )
    $downloaded = $false
    foreach ($url in $urls) {
        Write-Step "downloading helper from $url"
        try {
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $HostExe -TimeoutSec 120
            if ((Get-Item $HostExe).Length -gt 1MB) { $downloaded = $true; break }
            Write-Warn 'the downloaded helper looks truncated, trying another mirror'
        } catch {
            Write-Warn "  not available: $($_.Exception.Message)"
        }
    }
    if (-not $downloaded) {
        Remove-Item $HostExe -Force -ErrorAction SilentlyContinue
        Write-Warn 'could not download the helper.'
        Write-Warn 'Build it (native-host\build.ps1) and put aral-vpn-host.exe next to install.bat, then run this again.'
        throw
    }
    Write-Ok 'helper downloaded'
} else {
    Write-Ok 'helper already installed'
}

# 2) extension folder --------------------------------------------------------
$ExtDir   = Join-Path $InstallDir 'extension'
$localExt = Join-Path $PSScriptRoot '..\extension'
if (-not (Test-Path (Join-Path $localExt 'manifest.json'))) { $localExt = $null }
if ((Test-Path $localExt) -and ($localExt -ne $ExtDir)) { $localExt = (Resolve-Path $localExt).Path }

if (-not (Test-Path (Join-Path $ExtDir 'manifest.json')) -or $Force) {
    if (Test-Path $ExtDir) { Remove-Item $ExtDir -Recurse -Force }
    if (Test-Path $localExt) {
        Copy-Item $localExt $ExtDir -Recurse -Force
        Write-Ok 'extension copied from the project folder'
    } else {
        $zipUrl = "https://codeload.github.com/$Repo/zip/refs/heads/main"
        $zipPath = Join-Path $env:TEMP 'aral-vpn-extension-main.zip'
        $extractDir = Join-Path $env:TEMP ("aral-ext-" + [guid]::NewGuid().ToString('N'))
        Write-Step "downloading the extension from $zipUrl"
        Invoke-WebRequest -UseBasicParsing -Uri $zipUrl -OutFile $zipPath -TimeoutSec 180
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
        $found = Get-ChildItem -Path $extractDir -Filter 'manifest.json' -Recurse |
                 Where-Object { $_.Directory.Name -eq 'extension' } | Select-Object -First 1
        if (-not $found) { throw 'the extension folder was not found in the downloaded archive' }
        Copy-Item $found.Directory.FullName $ExtDir -Recurse -Force
        Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
        Remove-Item $extractDir -Recurse -Force -ErrorAction SilentlyContinue
        Write-Ok 'extension installed'
    }
} else {
    Write-Ok 'extension already installed'
}

# 3) sing-box core -----------------------------------------------------------
if (-not (Test-Path $CoreExe) -or $Force) {
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'amd64' }
    $zipName = "sing-box-$SingBoxVersion-windows-$arch.zip"
    $url = "https://github.com/SagerNet/sing-box/releases/download/v$SingBoxVersion/$zipName"
    $zipPath = Join-Path $env:TEMP $zipName
    $extractDir = Join-Path $env:TEMP ("aral-singbox-" + [guid]::NewGuid().ToString('N'))
    Write-Step "downloading sing-box $SingBoxVersion ($arch)"
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zipPath
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
    $found = Get-ChildItem -Path $extractDir -Filter 'sing-box.exe' -Recurse | Select-Object -First 1
    if (-not $found) { throw 'sing-box.exe was not found in the downloaded archive' }
    Copy-Item $found.FullName $CoreExe -Force
    Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
    Remove-Item $extractDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Ok "sing-box $SingBoxVersion installed"
} else {
    Write-Ok 'sing-box already installed'
}

# 4) Native messaging manifest ----------------------------------------------
$origin = "chrome-extension://$ExtensionId/"
$manifest = [ordered]@{
    name            = $HostName
    description     = 'Aral VPN browser helper'
    path            = $HostExe
    type            = 'stdio'
    allowed_origins = @($origin)
}
$json = $manifest | ConvertTo-Json -Depth 4
[IO.File]::WriteAllText($ManifestPath, $json, (New-Object Text.UTF8Encoding($false)))
Write-Ok 'manifest written'

foreach ($key in $RegistryKeys) {
    New-Item -Path $key -Force | Out-Null
    Set-ItemProperty -Path $key -Name '(default)' -Value $ManifestPath
}
Write-Ok 'registered for Chrome, Edge, Brave and Chromium'

Write-Host ''
Write-Host '  Done. One last step in the browser:' -ForegroundColor Yellow
Write-Host '    chrome://extensions  ->  Developer mode  ->  Load unpacked' -ForegroundColor Yellow
Write-Host "    folder: $ExtDir" -ForegroundColor Yellow
Write-Host '  Already installed? Just press Reload on Aral VPN.' -ForegroundColor DarkGray
Write-Host "  Install folder: $InstallDir" -ForegroundColor DarkGray
Write-Host ''

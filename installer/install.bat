@echo off
setlocal
title Aral VPN - browser helper
echo.
echo   Aral VPN - installing the browser helper...
echo.

if exist "%~dp0install.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$p = Join-Path $env:TEMP 'aral-install.ps1'; Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/0vo1/Aral-VPN-Extension/main/installer/install.ps1' -OutFile $p; & $p"
)

echo.
pause

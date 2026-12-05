@echo off
setlocal
title Aral VPN - browser helper
echo.
echo   Aral VPN - installing the browser helper...
echo.

if exist "%~dp0install.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
  goto done
)

echo   local installer not found, fetching it from GitHub...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $p = Join-Path $env:TEMP 'aral-install.ps1'; Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/0vo1/Aral-VPN-Extension/main/installer/install.ps1' -OutFile $p; & $p"
if errorlevel 1 (
  echo.
  echo   [x] Installation failed. Check your internet connection and run this file again.
)

:done
echo.
pause

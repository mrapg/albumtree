@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows-installer.ps1"
if errorlevel 1 (
  echo.
  echo Setup exited with an error. Press any key to close...
  pause >nul
)

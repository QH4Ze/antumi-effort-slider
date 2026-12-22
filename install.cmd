@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [Error] Node.js 20+ is required. Download from https://nodejs.org/
  pause
  exit /b 1
)
node tools\patch-asar.cjs install %*
pause

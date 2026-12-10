@echo off
title Webapp Studio WhatsApp Helper
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Opening the download page...
  start https://nodejs.org/en/download
  pause
  exit /b
)
if not exist config.json (
  echo config.json is missing. Copy config.example.json to config.json and fill it in.
  pause
  exit /b
)
if not exist node_modules\baileys (
  echo Installing the helper for the first time...
  call npm install --omit=dev
)
:run
node helper.js
echo The helper stopped. Restarting in 5 seconds...
timeout /t 5 >nul
goto run

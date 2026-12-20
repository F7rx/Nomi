@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 first. & pause & exit /b 1)
if not exist node_modules\.package-lock.json (
  call npm.cmd ci --ignore-scripts --omit=optional
  if errorlevel 1 (pause & exit /b 1)
)
node --env-file-if-exists=.env launch.js
if errorlevel 1 pause

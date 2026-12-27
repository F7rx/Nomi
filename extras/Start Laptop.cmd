@echo off
setlocal
cd /d "%~dp0.."
set "PATH=%PATH%;%ProgramFiles%\nodejs"
node -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS from https://nodejs.org/en/download and reopen this file.
  pause
  exit /b 1
)
if not exist "nomi-pair.env" (
  echo Copy nomi-pair.env privately from your desktop Nomi-9B folder into this folder first.
  pause
  exit /b 1
)
if /i "%~1"=="check" (
  node --env-file=nomi-pair.env remote\check.mjs
  pause
  exit /b
)
node --env-file=nomi-pair.env remote\laptop.mjs
if errorlevel 1 pause

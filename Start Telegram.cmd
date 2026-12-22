@echo off
setlocal
cd /d "%~dp0"
set "NOMI_USE_DESKTOP=1"
node --env-file=nomi-pair.env --env-file=phone.env remote\telegram.mjs
if errorlevel 1 pause

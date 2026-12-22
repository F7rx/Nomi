@echo off
setlocal
cd /d "%~dp0"
node --env-file=nomi-pair.env remote\rehearse.mjs --desktop
if errorlevel 1 pause

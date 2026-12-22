@echo off
setlocal
cd /d "%~dp0"
node remote\pair.mjs
pause
exit /b
if errorlevel 1 pause

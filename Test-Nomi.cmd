@echo off
setlocal
title Nomi - Main PC test
cd /d "%~dp0" || goto failed
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
node.exe remote\pc-test.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start the main PC test. Check the error above.
pause
exit /b 1



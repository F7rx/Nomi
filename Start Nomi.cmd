@echo off
setlocal
title Nomi - Keep this window open
cd /d "%~dp0" || goto failed
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
if exist "Nomi.exe" if /i not "%~1"=="--console" (
  start "" "%~dp0Nomi.exe"
  exit /b 0
)
echo Starting Nomi. Leave this window open while chatting.
where.exe node.exe >nul 2>&1 || (echo Node.js was not found. & goto failed)
where.exe ollama.exe >nul 2>&1 || (echo Ollama was not found. & goto failed)
if not exist "remote\rehearse.mjs" (echo The Nomi launcher is missing. & goto failed)
node.exe remote\rehearse.mjs --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Nomi could not start. Please share the error above.
pause
exit /b 1

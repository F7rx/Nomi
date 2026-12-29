@echo off
setlocal
title Nomi - Keep this window open
rem The only file to open. The first time it installs what is missing, then it starts Nomi.
rem   --setup    installs everything again
rem   --console  shows the details instead of the tray program
cd /d "%~dp0" || goto failed
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
node.exe -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1 || (echo Nomi needs Node.js 24. Install it from https://nodejs.org and open this file again. & goto failed)
set "SETUP="
if /i "%~1"=="--setup" set "SETUP=1"
for %%F in (
  "node_modules\kokoro-js\package.json"
  "src\workflow\engine\node_modules\n8n\bin\n8n"
  "weights\encoder\onnx\model_quantized.onnx"
  "weights\speech-tiny\onnx\encoder_model_quantized.onnx"
  "weights\kokoro\onnx\model.onnx"
  "weights\vad\onnx\model.onnx"
  "weights\wake\hey_jarvis_v0.1.onnx"
) do if not exist %%F set "SETUP=1"
if defined SETUP call :install || goto failed
if exist "Nomi.exe" if /i not "%~1"=="--console" (
  start "" "%~dp0Nomi.exe"
  exit /b 0
)
echo Starting Nomi. Leave this window open while chatting.
node.exe src\launcher\start.mjs --open
if errorlevel 1 goto failed
exit /b 0

:install
echo Installing Nomi. This happens once and downloads several GB.
call npm.cmd ci --ignore-scripts --no-audit --no-fund || exit /b 1
call npm.cmd ci --prefix src\workflow\engine --legacy-peer-deps --ignore-scripts --no-audit --no-fund || exit /b 1
node.exe src\workflow\setup-sqlite.mjs || exit /b 1
node.exe src\speech\packs.mjs || exit /b 1
node.exe src\workflow\n8n.mjs || exit /b 1
call npm.cmd test || exit /b 1
echo Everything is installed.
exit /b 0

:failed
echo Nomi could not start. Check the message above and open this file again.
pause
exit /b 1

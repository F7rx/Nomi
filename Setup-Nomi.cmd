@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
node.exe -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" || goto nodeError
echo Installing Nomi and its local voice and workflow components.
call npm.cmd ci --ignore-scripts --no-audit --no-fund || goto error
call npm.cmd ci --prefix src\workflow\engine --legacy-peer-deps --ignore-scripts --no-audit --no-fund || goto error
node src\workflow\setup-sqlite.mjs || goto error
node src\speech\packs.mjs || goto error
node src\workflow\n8n.mjs || goto error
call npm.cmd test || goto error
echo Setup complete. Open "Start Nomi.cmd". If you have no model yet, Nomi suggests one that fits this PC.
pause
exit /b 0
:nodeError
echo Install Node.js 24 x64 with npm.
goto error
:error
echo Setup did not finish. Check the error above and retry.
pause
exit /b 1

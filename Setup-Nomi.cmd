@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
node.exe -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" || goto nodeError
echo Installing Nomi and its local voice and workflow components.
call npm.cmd ci --ignore-scripts --no-audit --no-fund || goto error
call npm.cmd ci --prefix campus --ignore-scripts --no-audit --no-fund || goto error
call npm.cmd ci --prefix campus\workflow-engine --legacy-peer-deps --ignore-scripts --no-audit --no-fund || goto error
pushd campus || goto error
node setup-sqlite.mjs || goto suberror
node models.mjs || goto suberror
node automation.mjs || goto suberror
node prime.mjs || goto suberror
popd
call npm.cmd test || goto error
echo Setup complete. Start Nomi.cmd uses the local 9B model. See README.md for import and laptop setup.
pause
exit /b 0
:nodeError
echo Install Node.js 24 x64 with npm.
goto error
:suberror
popd
:error
echo Setup did not finish. Check the error above and retry.
pause
exit /b 1

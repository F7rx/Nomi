@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "Nomi.exe" call "desktop\Build.cmd"
if not exist "Nomi.exe" goto failed
"Nomi.exe" --install
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not install Nomi. Check that the project folder is writable.
pause
exit /b 1

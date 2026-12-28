@echo off
setlocal
rem Runs Nomi here and shows it on your laptop through Tailscale. See docs/laptop.md.
cd /d "%~dp0.."
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
node.exe remote\rehearse.mjs --open --present --laptop --no-browser
if errorlevel 1 pause

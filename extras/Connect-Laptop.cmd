@echo off
setlocal
cd /d "%~dp0.."
title Nomi - Connect laptop
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\Ollama"
node remote\connect.mjs
if errorlevel 1 pause

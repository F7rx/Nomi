@echo off
setlocal
cd /d "%~dp0"
set "N8N_LISTEN_ADDRESS=127.0.0.1"
set "N8N_HOST=localhost"
set "N8N_PORT=5678"
set "N8N_PROTOCOL=http"
set "N8N_DIAGNOSTICS_ENABLED=false"
set "N8N_VERSION_NOTIFICATIONS_ENABLED=false"
set "N8N_TEMPLATES_ENABLED=false"
set "EXECUTIONS_DATA_SAVE_ON_SUCCESS=none"
set "EXECUTIONS_DATA_SAVE_ON_ERROR=none"
set "GENERIC_TIMEZONE=Africa/Casablanca"
set "N8N_USER_FOLDER=%LOCALAPPDATA%\Nomi\automation"
set "N8N_LICENSE_ACTIVATION_KEY="
if not exist "%N8N_USER_FOLDER%" mkdir "%N8N_USER_FOLDER%"
where n8n.cmd >nul 2>nul
if errorlevel 1 (
  echo n8n is missing. See FIRST-RUN.md for the free local installation.
  pause
  exit /b 1
)
call n8n.cmd start
if errorlevel 1 pause

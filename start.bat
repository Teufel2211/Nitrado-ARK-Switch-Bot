@echo off
setlocal
cd /d "%~dp0"
if not exist ".env" (
  echo [FEHLER] .env fehlt. Bitte zuerst setup.bat ausfuehren.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo [INFO] Abhaengigkeiten fehlen. Installiere sie jetzt...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm start
pause

@echo off
setlocal
cd /d "%~dp0"
echo ==========================================
echo   ARKNerthavo - Setup
echo ==========================================
where node >nul 2>nul
if errorlevel 1 (
  echo [FEHLER] Node.js 24 oder neuer ist nicht installiert.
  echo Download: https://nodejs.org/
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [OK] .env wurde erstellt.
) else (
  echo [INFO] .env existiert bereits und bleibt unveraendert.
)
call npm install
if errorlevel 1 (
  echo [FEHLER] npm install ist fehlgeschlagen.
  pause
  exit /b 1
)
echo [FERTIG] Setup abgeschlossen.
echo Jetzt DISCORD_TOKEN und TOKEN_ENCRYPTION_KEY in .env eintragen.
echo Den Nitrado-Langzeit-Token gibst du nach dem Start in Discord mit /nitrado token ein.
start "" notepad ".env"
pause

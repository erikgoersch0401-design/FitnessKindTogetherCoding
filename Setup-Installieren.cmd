@echo off
chcp 65001 >nul
title FitnessKind Together Coding - Setup bauen
cd /d "%~dp0"

echo ========================================================
echo   FitnessKind Together Coding - Windows Setup erstellen
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [FEHLER] Node.js wurde nicht gefunden. Bitte Node.js 20+ installieren.
  pause
  exit /b 1
)

echo 1/2 Installiere Abhaengigkeiten...
call npm install
if errorlevel 1 (
  echo [FEHLER] npm install fehlgeschlagen.
  pause
  exit /b 1
)

echo 2/2 Erstelle Windows-Setup (.exe)...
call npm run build:win
if errorlevel 1 (
  echo [FEHLER] Build fehlgeschlagen.
  pause
  exit /b 1
)

echo.
echo [FERTIG] Das Windows-Setup liegt im Ordner "dist".
explorer "%~dp0dist"
pause

@echo off
chcp 65001 >nul
title FitnessKind Together Coding
cd /d "%~dp0"

echo ========================================================
echo   FitnessKind Together Coding - Starter
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [FEHLER] Node.js wurde nicht gefunden.
  echo Bitte Node.js (ab Version 20) von https://nodejs.org installieren.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Abhaengigkeiten fehlen - starte einmalige Installation...
  call npm install
  if errorlevel 1 (
    echo [FEHLER] npm install fehlgeschlagen.
    pause
    exit /b 1
  )
)

echo Starte FitnessKind Together Coding Desktop-App...
call npm start
if errorlevel 1 (
  echo.
  echo Desktop-Start fehlgeschlagen - starte stattdessen den Browser-Modus...
  start "" "http://127.0.0.1:4179"
  call npm run serve:web
)
pause

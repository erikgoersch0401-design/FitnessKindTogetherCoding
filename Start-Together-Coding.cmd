@echo off
chcp 65001 >nul
title FitnessKind Together Coding
cd /d "%~dp0"

REM 1) Schnellstart: bereits installierte Windows-App nutzen (sofort ohne CMD-Wartezeit)
set "INSTALLED_EXE=%LOCALAPPDATA%\Programs\FitnessKind Together Coding\FitnessKind Together Coding.exe"
if exist "%INSTALLED_EXE%" (
  start "" "%INSTALLED_EXE%"
  exit /b 0
)

REM 2) Lokal gebautes unpacked-Binary nutzen
if exist "%~dp0dist\win-unpacked\FitnessKind Together Coding.exe" (
  start "" "%~dp0dist\win-unpacked\FitnessKind Together Coding.exe"
  exit /b 0
)

echo ========================================================
echo   FitnessKind Together Coding - Starter
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [FEHLER] Node.js wurde nicht gefunden.
  echo Bitte Node.js (ab Version 20) von https://nodejs.org installieren
  echo oder das fertige Windows-Setup "FitnessKind-Together-Coding-Setup-1.0.0.exe" ausfuehren.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Abhaengigkeiten fehlen - starte einmalige Installation...
  call npm.cmd install
  if errorlevel 1 (
    echo [FEHLER] npm install fehlgeschlagen.
    pause
    exit /b 1
  )
)

echo Starte FitnessKind Together Coding Desktop-App...
call npm.cmd start
if errorlevel 1 (
  echo.
  echo Desktop-Start fehlgeschlagen - starte stattdessen den Browser-Modus...
  start "" "http://127.0.0.1:4179"
  call npm.cmd run serve:web
)
pause

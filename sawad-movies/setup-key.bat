@echo off
chcp 65001 >nul
title Sawad Movies - اعداد مفتاح TMDB
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [X] Node.js غير مثبت.
  echo     حمله من https://nodejs.org واختر LTS ثم اعد المحاولة.
  echo.
  pause
  exit /b
)
node set-key.js
echo.
echo بعد حفظ المفتاح: افتح start.bat لتشغيل الموقع
pause

@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js غير مثبت. حمله من https://nodejs.org
  pause
  exit /b
)
if not exist .env copy .env.example .env >nul
echo Sawad Movies يعمل على http://localhost:8080
node server/index.js
pause

@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. Once https://nodejs.org adresinden kur, sonra bu dosyayi tekrar ac.
  echo.
  pause
  exit /b 1
)
node server.js
echo.
echo Sunucu durdu.
pause

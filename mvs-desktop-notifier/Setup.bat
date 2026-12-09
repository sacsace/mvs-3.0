@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0Setup.ps1" %*
set "setupExit=%ERRORLEVEL%"
if not "%setupExit%"=="0" pause
endlocal & exit /b %setupExit%

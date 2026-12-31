@echo off
title TASKFORCE solo
cd /d "%~dp0"
echo Folder: %CD%
echo Building the game...
call npm.cmd run build >nul
if errorlevel 1 (
  echo The build failed. Run "npm run build" to see why.
  pause
  exit /b 1
)
echo Opening the game in your browser...
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:5200"
node server\host.mjs
pause

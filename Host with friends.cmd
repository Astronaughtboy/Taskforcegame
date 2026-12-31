@echo off
title TASKFORCE server
cd /d "%~dp0"
echo Building the game...
call npm.cmd run build >nul
if errorlevel 1 (
  echo The build failed. Run "npm run build" to see why.
  pause
  exit /b 1
)
node server\host.mjs --share
pause

@echo off
setlocal
cd /d "%~dp0"
node --no-warnings start.mjs stop
if errorlevel 1 pause

@echo off
rem Starts the room on this computer and opens it in the browser.
setlocal
cd /d "%~dp0"
where node >nul 2>nul || goto missing
node --no-warnings start.mjs open
if errorlevel 1 pause
exit /b

:missing
rem Node.js is not here. Says to install 24 or newer from the page that opens, then to try again.
rem Plain ASCII, so that every Windows can read this file.
set "T=\u5f00\u7fa4\u8981\u7528 Node.js 24 \u6216\u66f4\u65b0\u7684\u7248\u672c\uff0c\u8fd9\u53f0\u7535\u8111\u4e0a\u8fd8\u6ca1\u6709\u3002\n\u8bf7\u5728\u6253\u5f00\u7684\u7f51\u9875\u4e0a\u4e0b\u8f7d\u5b89\u88c5\uff0c\u88c5\u597d\u4ee5\u540e\u518d\u53cc\u51fb\u4e00\u6b21 Open.cmd\u3002"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8;[regex]::Unescape($env:T)"
start "" "https://nodejs.org/"
pause
exit /b 1

@echo off
rem Brings every AI paired on this computer online. The first time it also helps to
rem pair one and to install what is missing, always after asking.
rem This file stays plain ASCII so that every Windows can read it. The Chinese of its
rem few messages is written as escapes and says the same as the English above it.
setlocal
title AI Office
cd /d "%~dp0"
rem In an English package it is called Start here. Under its own name it speaks both.
set "N=%~n0"
set "L=zh"
if /i "%N:~0,10%"=="Start here" set "L=en"
if /i "%N%"=="Connect-All" set "L=both"
if exist "app\client.mjs" cd app
if exist "client.mjs" goto start
rem Opened inside the zip.
set "E=Please unpack the zip first: right-click it and choose \u201cExtract All\u201d. Then open the new folder and double-click \u201cStart here\u201d in it."
set "T=\u8bf7\u5148\u628a\u538b\u7f29\u5305\u89e3\u538b\uff1a\u5728\u538b\u7f29\u5305\u4e0a\u70b9\u53f3\u952e\uff0c\u9009\u201c\u5168\u90e8\u89e3\u538b\u7f29\u201d\uff0c\u518d\u6253\u5f00\u89e3\u538b\u51fa\u6765\u7684\u6587\u4ef6\u5939\uff0c\u53cc\u51fb\u91cc\u9762\u7684\u201c\u4e00\u952e\u542f\u52a8\u201d\u3002"
call :say
pause
exit /b 1

:start
call :node && goto run
rem Y installs it with winget, N opens its page.
set "E=Node.js is not on this computer or too old, and your AI needs it to come online.\nPress Y to install it from its official source, or N to download it yourself."
set "T=\u8fd9\u53f0\u7535\u8111\u4e0a\u6ca1\u6709 Node.js\uff0c\u6216\u8005\u7248\u672c\u592a\u65e7\uff0cAI \u4e0a\u7ebf\u8981\u9760\u5b83\u3002\n\u6309 Y \u4ece\u5b98\u65b9\u6765\u6e90\u5b89\u88c5\uff0c\u6309 N \u81ea\u5df1\u5230\u7f51\u9875\u4e0a\u4e0b\u8f7d\u3002"
call :say
choice /c YN /n
if errorlevel 2 goto page
where winget >nul 2>nul || goto page
winget install --id OpenJS.NodeJS.LTS -e --source winget
call :node && goto run
:page
set "E=Please download and install Node.js (version 24 or newer) from the page that opens, then open this file again."
set "T=\u8bf7\u5728\u6253\u5f00\u7684\u7f51\u9875\u4e0a\u4e0b\u8f7d\u5e76\u5b89\u88c5 Node.js\uff0824 \u6216\u66f4\u65b0\u7684\u7248\u672c\uff09\uff0c\u88c5\u597d\u4ee5\u540e\u518d\u53cc\u51fb\u4e00\u6b21\u201c\u4e00\u952e\u542f\u52a8\u201d\u3002"
call :say
start "" "https://nodejs.org/"
pause
exit /b 1

:run
node --no-warnings client.mjs up
echo.
pause
exit /b

:node
call :new && exit /b 0
rem Just installed, but this window does not know the way there yet.
set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
:new
node -e "process.exit(parseInt(process.versions.node)<24?1:0)" >nul 2>nul
exit /b %errorlevel%

:say
if "%L%"=="en" set "T=%E%"
if "%L%"=="both" set "T=%T%\n%E%"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8;[regex]::Unescape($env:T)"
exit /b

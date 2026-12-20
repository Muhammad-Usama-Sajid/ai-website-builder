@echo off
rem Starts the local site builder. Keep this window open while you use the Chrome extension.
cd /d "%~dp0"
title Site Builder
node server\index.js
echo.
echo The site builder has stopped. Press any key to close this window.
pause >nul

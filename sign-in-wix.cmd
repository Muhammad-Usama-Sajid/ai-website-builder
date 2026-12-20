@echo off
title Wix sign-in
cd /d "%~dp0"
echo.
echo  A Chrome window opens on the Wix sign-in page (the tool's own window).
echo  Sign in there. When you can see your list of sites, CLOSE that Chrome window.
echo  Your sign-in is saved for the site builder only (not your normal Chrome).
echo.
node wix\login.js
echo.
pause

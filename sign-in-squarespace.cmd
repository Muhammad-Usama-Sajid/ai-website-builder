@echo off
title Squarespace sign-in
cd /d "%~dp0"
echo.
echo  A Chrome window opens on the Squarespace login page.
echo  Sign in there. When you can see your dashboard, close that Chrome window.
echo  Your sign-in is saved for the site builder only (not your normal Chrome).
echo.
node squarespace\login.js
echo.
pause

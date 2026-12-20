@echo off
title Shopify sign-in
cd /d "%~dp0"
set STORE=%1
if "%STORE%"=="" set /p STORE=Store handle (the part before .myshopify.com, e.g. ruf28d-v0):
if /i "%2"=="cli" goto cli
echo.
echo  STEP 1 of 2: a Chrome window opens on the Shopify admin (the tool's own window).
echo  Sign in there. When you can see the store's Home page, CLOSE that window.
echo  (This sign-in is saved for the site builder only, not your normal browser.)
echo.
node shopify\login.js %STORE%
:cli
echo.
echo  STEP 2 of 2: Shopify CLI sign-in for theme files.
echo  Press a key when asked; your browser opens a Shopify login page. Sign in, then come back here.
echo  The list of the store's themes shows up when it worked.
echo.
node node_modules\@shopify\cli\bin\run.js theme list --store %STORE%.myshopify.com
echo.
echo  Done. You can close this window.
pause

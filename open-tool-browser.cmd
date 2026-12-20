@echo off
rem Opens the tool's own Chrome window (separate from your everyday Chrome) on the Squarespace login.
rem Sign in there once and leave it open; the tool works in this window.
cd /d "%~dp0"
node squarespace\browser.js

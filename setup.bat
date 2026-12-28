@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24 LTS or newer first: https://nodejs.org/
 pause
 exit /b 1
)
call npm.cmd ci --cache .npm-cache
if errorlevel 1 goto fail
call npm.cmd run build
if errorlevel 1 goto fail
echo Ready. Run start.bat and keep that window open.
pause
exit /b 0
:fail
echo Setup failed. Read the error above.
pause
exit /b 1

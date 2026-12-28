@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
 echo Run setup.bat first.
 pause
 exit /b 1
)
if not exist dist\index.html (
 call npm.cmd run build
 if errorlevel 1 exit /b 1
)
echo Keep this window open. Stop the server with Ctrl+C.
echo Players: open the LAN address printed below on your phones.
echo Host: enter the code from runtime\host-code.txt on your phone.
call npm.cmd start
pause

@echo off
rem The World Right Now - start the stream page on Windows.
rem Double-click this file. To start it after every reboot: press Win+R, type
rem shell:startup, and put a shortcut to this file in that folder.
cd /d "%~dp0"
echo The World Right Now: building...
call npm run build
if errorlevel 1 (
  echo Build failed. Run: npm run update
  pause
  exit /b 1
)
:loop
echo Starting http://localhost:4173  (close this window to stop)
call npm run preview
echo The page server stopped. Restarting in 5 seconds...
timeout /t 5 /nobreak >nul
goto loop

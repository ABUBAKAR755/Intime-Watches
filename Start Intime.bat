@echo off
title Intime Watches - keep this window open
cd /d "%~dp0"
if not exist "%~dp0server.py" goto notextracted
if not exist "%~dp0data\intime.db" goto notextracted
set "SHOP=%~dp0."
set "LOG=%~dp0start-log.txt"
echo Started %date% %time% > "%LOG%"

rem Find a Python 3 that really works
set "PYEXE="
for %%P in (py python python3) do (
  if not defined PYEXE (
    %%P -c "import sys; sys.exit(sys.version_info[0] - 3)" >nul 2>nul && set "PYEXE=%%P"
  )
)
if not defined PYEXE for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*" "%ProgramFiles%\Python3*" "C:\Python3*") do (
  if exist "%%~D\python.exe" set "PYEXE=%%~D\python.exe"
)
if not defined PYEXE goto nopython
echo Python: %PYEXE% >> "%LOG%"

echo Starting the Intime shop and admin panel...
echo The two pages open by themselves when the shop is ready.
echo KEEP THIS WINDOW OPEN. Close it to stop the shop.
echo.
start "" /min cmd /c "curl -s -o nul --retry 20 --retry-delay 1 --retry-connrefused http://127.0.0.1:5500/html/index.html && start http://127.0.0.1:5500/html/index.html && start http://127.0.0.1:5500/html/admin.html"
"%PYEXE%" -u "%SHOP%\server.py" 2>> "%LOG%"
echo Stopped with code %errorlevel% >> "%LOG%"
echo.
echo THE SHOP STOPPED. This is the reason:
echo ------------------------------------------------
type "%LOG%"
echo ------------------------------------------------
pause
exit /b

:nopython
echo Python was not found >> "%LOG%"
echo PYTHON IS NOT INSTALLED on this computer.
echo 1. Install it from https://www.python.org/downloads/
echo 2. Tick "Add python.exe to PATH" during the install
echo 3. Open this file again
pause
exit /b

:notextracted
echo THE ZIP WAS NOT EXTRACTED YET.
echo 1. Close this window
echo 2. Right-click the zip file and choose "Extract All"
echo 3. Open the extracted folder and double-click Start Intime
pause

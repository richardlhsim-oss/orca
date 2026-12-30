@echo off
setlocal
title Copy Orca data
set "APP=%LOCALAPPDATA%\Programs\My Orca\My Orca.exe"
set "COPY_TOOL=%~f0"
set ELECTRON_RUN_AS_NODE=1
if not exist "%APP%" (
  echo My Orca is not installed on this PC. Run the My Orca installer first, then start this again.
  goto stop
)

:menu
cls
echo  COPY ORCA DATA
echo.
echo   1  Official Orca  -^>  My Orca
echo   2  My Orca  -^>  Official Orca   (for going back)
echo   3  Restore a backup
echo   4  Close
echo.
set "PICK="
set /p "PICK=Type a number and press Enter: "
echo.
if "%PICK%"=="1" set "JOB=to-mine" & goto copy
if "%PICK%"=="2" set "JOB=to-official" & goto copy
if "%PICK%"=="3" goto restore
if "%PICK%"=="4" exit /b 0
goto menu

:copy
call :tool plan %JOB% || goto stop
call :sure || goto stop
call :tool run %JOB%
goto stop

:restore
call :tool list || goto stop
echo.
set "NUMBER="
set /p "NUMBER=Which one? Type its number: "
echo.
call :tool plan-restore "%NUMBER%" || goto stop
call :sure || goto stop
call :tool restore "%NUMBER%"
goto stop

:sure
echo.
set "ANSWER="
set /p "ANSWER=Type YES and press Enter to start, or just press Enter to stop: "
echo.
if /i "%ANSWER%"=="YES" exit /b 0
echo Nothing was changed.
exit /b 1

:tool
"%APP%" --no-warnings -e "const t=require('fs').readFileSync(process.env.COPY_TOOL,'utf8');eval(t.slice(t.lastIndexOf('\n//PROG'+'RAM')))" %*
exit /b %ERRORLEVEL%

:stop
echo.
pause
exit /b

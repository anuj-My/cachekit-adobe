@echo off
REM CacheKit installer for After Effects (Windows).
cd /d "%~dp0"

if not exist "ae-cep" (
  echo Could not find the ae-cep folder. Keep this file inside the dist folder.
  pause
  exit /b 1
)

echo Installing CacheKit...

REM Allow unsigned panels for every recent AE version.
for %%v in (9 10 11 12 13) do reg add HKCU\Software\Adobe\CSXS.%%v /v PlayerDebugMode /t REG_SZ /d 1 /f >nul

REM Copy the After Effects panel into place.
set "DEST=%APPDATA%\Adobe\CEP\extensions\com.cachekit.ae"
if exist "%DEST%" rmdir /s /q "%DEST%"
xcopy "ae-cep" "%DEST%\" /E /I /Y /Q >nul

echo.
echo Done!
echo After Effects: restart it, then Window ^> Extensions ^> CacheKit
echo.
pause

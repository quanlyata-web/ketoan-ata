@echo off
rem Sao luu CSDL Ke toan ATA vao OneDrive (giu 30 ban gan nhat). Khong can quyen Admin.
chcp 65001 >nul
cd /d "%~dp0..\.."
set "OD=%OneDriveCommercial%"
if "%OD%"=="" set "OD=%OneDrive%"
if not "%OD%"=="" if not exist "%OD%\" set "OD="
if "%OD%"=="" if exist "%USERPROFILE%\OneDrive\" set "OD=%USERPROFILE%\OneDrive"
set "BACKUP_DIR=%CD%\data\backup"
if not "%OD%"=="" set "BACKUP_DIR=%OD%\KetoanATA-SaoLuu"
if "%KEEP%"=="" set KEEP=30
node --no-warnings deploy\backup.js >> data\saoluu.log 2>&1
if errorlevel 1 goto loi
echo %date% %time% OK: %BACKUP_DIR% >> data\saoluu.log
exit /b 0
:loi
echo %date% %time% LOI sao luu >> data\saoluu.log
exit /b 1

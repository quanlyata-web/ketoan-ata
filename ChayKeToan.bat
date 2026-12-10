@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Chua cai Node.js. Vui long cai ban LTS tai https://nodejs.org roi chay lai. & start https://nodejs.org & pause & exit /b)
if not exist node_modules (echo Dang cai dat lan dau... & call npm install)
netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul
if errorlevel 1 (
  wscript "%~dp0deploy\windows\ChayNen.vbs"
  timeout /t 3 /nobreak >nul
)
start "" http://localhost:3000

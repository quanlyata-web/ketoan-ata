@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Chua cai Node.js. Vui long cai ban LTS tai https://nodejs.org roi chay lai. & start https://nodejs.org & pause & exit /b)
if not exist node_modules (echo Dang cai dat lan dau... & call npm install)
start "" http://localhost:3000
node --no-warnings server.js
pause

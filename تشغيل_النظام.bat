@echo off
title Car System Startup

echo ======================================================
echo    Car Dealership Management System - ERP
echo ======================================================
echo.

echo [1/4] Stopping previous instances...
taskkill /F /IM node.exe /T >nul 2>&1
rem Kill anything on port 3030
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3030') do taskkill /F /PID %%a >nul 2>&1

echo [2/4] Preparing Environment & Database...
if not exist ".env" if exist ".env.example" copy ".env.example" ".env" >nul
set "FRESH_DB=0"
if not exist "prisma\dev.db" set "FRESH_DB=1"
call npx prisma generate
call npx prisma db push
if "%FRESH_DB%"=="1" call npx prisma db seed

echo [3/4] Opening Browser (Port 3030)...
start "" "http://localhost:3030"

echo [4/4] Starting Server on Port 3030...
call npx next dev -p 3030

pause

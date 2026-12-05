@echo off
REM Windows: 두 번 누르면 jobvault가 켜진다
cd /d "%~dp0"
node scripts\launch.ts %*

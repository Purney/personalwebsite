@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --env-file=apps/crm/.env.local scripts/approve-first-owner.mjs
pause

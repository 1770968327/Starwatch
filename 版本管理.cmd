@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
where.exe node.exe >nul 2>nul || goto missing
where.exe git.exe >nul 2>nul || goto missing
node.exe scripts\repo.mjs menu
if errorlevel 1 pause
popd
endlocal
exit /b
:missing
echo 版本管理需要 Node.js 24 和 Git for Windows。可直接打开 docs\版本管理教程.html 查看说明。
pause
popd
endlocal
exit /b 1

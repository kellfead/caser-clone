@echo off
chcp 65001 > nul
echo ===================================================
echo   BOYKISSER CASER.ONE - Local Server Launcher :3
echo ===================================================
echo.
echo Запуск локального веб-сервера на http://localhost:8080 ...
echo Открываем браузер...
start http://localhost:8080
python -m http.server 8080
pause

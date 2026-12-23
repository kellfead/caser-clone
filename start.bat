@echo off
chcp 65001 > nul
echo ===================================================
echo   BOYKISSER CASER.ONE - Local Server Launcher :3
echo ===================================================
echo.
echo Для входа в админ-панель задайте пароль не короче 12 символов.
set /p CASER_ADMIN_PASSWORD=Пароль администратора:
if not defined CASER_ADMIN_PASSWORD (
  echo Пароль обязателен.
  pause
  exit /b 1
)
echo Запуск сайта и API на http://localhost:8080 ...
echo Открываем браузер...
start http://localhost:8080
python server.py
pause

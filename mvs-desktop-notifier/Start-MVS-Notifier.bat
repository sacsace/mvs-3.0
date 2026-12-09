@echo off
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File "%~dp0MVS-Notifier.ps1" %*

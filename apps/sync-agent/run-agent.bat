@echo off
rem Starts the Bill Check sync agent. Used by Windows Task Scheduler at startup.
cd /d "%~dp0"
python busy_agent.py sync

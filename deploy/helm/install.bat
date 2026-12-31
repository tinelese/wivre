@echo off
setlocal
set "RELEASE_NAME=%~1"
if not defined RELEASE_NAME set "RELEASE_NAME=wivre"
set "NAMESPACE=%~2"
if not defined NAMESPACE set "NAMESPACE=default"
helm install "%RELEASE_NAME%" "%~dp0." --namespace "%NAMESPACE%" --create-namespace --wait --timeout 10m
exit /b %ERRORLEVEL%

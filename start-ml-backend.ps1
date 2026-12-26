$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$python = 'backend/.venv/Scripts/python.exe'
if (-not (Test-Path $python)) { throw 'Backend environment missing. Run .\scripts\setup-ml-backend.ps1 first.' }
& $python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8765 --reload

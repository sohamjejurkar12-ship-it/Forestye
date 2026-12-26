$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Python launcher not found. Install Python 3.11+ and enable the Python launcher.' }
if (-not (Test-Path 'backend/.venv')) { py -3 -m venv backend/.venv }
& 'backend/.venv/Scripts/python.exe' -m pip install --upgrade pip
& 'backend/.venv/Scripts/python.exe' -m pip install -r backend/requirements.txt
Write-Host 'Forestye ML backend dependencies installed.' -ForegroundColor Green
Write-Host 'Start it with: .\scripts\start-ml-backend.ps1'

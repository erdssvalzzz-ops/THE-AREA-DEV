$ErrorActionPreference = 'Stop'

if (-not (Get-Command firebase -ErrorAction SilentlyContinue)) {
  throw "Firebase CLI belum terpasang. Jalankan: npm install -g firebase-tools"
}

Write-Host "Deploying database.rules.json to Firebase project discutions-forums..." -ForegroundColor Cyan
firebase deploy --only database --project discutions-forums
if ($LASTEXITCODE -ne 0) {
  throw "Firebase Rules deployment failed. Check the error above."
}
Write-Host "Realtime Database Rules deployment command completed." -ForegroundColor Green

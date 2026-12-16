# Settings
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Clear-Host
Write-Host " ╔══════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host " ║        نظام إدارة معرض السيارات - ERP System        ║" -ForegroundColor Cyan
Write-Host " ╚══════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# 1. Clean old processes
Write-Host " [1/5] تنظيف العمليات السابقة..." -ForegroundColor Yellow
$oldProcesses = Get-Process node -ErrorAction SilentlyContinue
if ($oldProcesses) {
    $oldProcesses | Stop-Process -Force
    Write-Host " [1/5] تم تنظيف العمليات ✓" -ForegroundColor Green
} else {
    Write-Host " [1/5] لا توجد عمليات نشطة ✓" -ForegroundColor Green
}

# 2. Check Node.js
Write-Host ""
Write-Host " [2/5] التحقق من Node.js..." -ForegroundColor Yellow
if (!(Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host " [خطأ] Node.js غير مثبت!" -ForegroundColor Red
    Pause
    exit
}
Write-Host " [2/5] Node.js موجود ✓" -ForegroundColor Green

# 3. Check Modules
Write-Host ""
Write-Host " [3/5] التحقق من المكتبات..." -ForegroundColor Yellow
if (!(Test-Path "node_modules")) {
    Write-Host " [3/5] تثبيت المكتبات (قد يستغرق بعض الوقت)..."
    npm install
} else {
    Write-Host " [3/5] المكتبات موجودة ✓" -ForegroundColor Green
}

# 4. Prepare Environment & Database
Write-Host ""
Write-Host " [4/5] إعداد البيئة وقاعدة البيانات..." -ForegroundColor Yellow
if (!(Test-Path ".env") -and (Test-Path ".env.example")) {
    Copy-Item ".env.example" ".env"
    Write-Host " [4/5] تم إنشاء ملف .env من .env.example ✓" -ForegroundColor Green
}
$isFreshDb = !(Test-Path "prisma\dev.db")
npx prisma generate
npx prisma db push
if ($isFreshDb) {
    npx prisma db seed
}
Write-Host " [4/5] قاعدة البيانات جاهزة ✓" -ForegroundColor Green

# 5. Start Server
Write-Host ""
Write-Host " ══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "  النظام يعمل الآن على: http://localhost:3030" -ForegroundColor White
Write-Host "  اضغط Ctrl+C لإيقاف النظام" -ForegroundColor White
Write-Host " ══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

Start-Sleep -Seconds 2
Start-Process "http://localhost:3030"

Write-Host " [5/5] تشغيل الخادم..." -ForegroundColor Yellow
npx next dev -p 3030

# Chay Node-RED voi cau hinh HiveMQ Cloud va Telegram tu nodered/.env
# Dung: powershell -ExecutionPolicy Bypass -File nodered\start-nodered.ps1

$ErrorActionPreference = 'Stop'
if (Get-NetTCPConnection -LocalPort 1880 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Node-RED dang chay tren 1880. Dung rieng Node-RED truoc khi chay lai; giu WebApp 3000.'
}

. (Join-Path $PSScriptRoot 'load-env.ps1')
Import-GasCheckEnvironment
$telegramState = Get-GasCheckTelegramState
if (!$telegramState.Enabled) { Write-Host 'Telegram đang tắt bằng cấu hình.' }
elseif (!$telegramState.Ready) { Write-Warning 'Telegram chưa đủ cấu hình token/chat ID; MQTT vẫn chạy. Dùng nodered/check-telegram.ps1 để chẩn đoán.' }
else { Write-Host 'Telegram đã đủ biến cấu hình; cần kiểm tra API và kết quả gửi để xác nhận hoạt động.' }

# HiveMQ Cloud: user/pass ghi vao file credential da ma hoa cua Node-RED (khong nam trong git) cho node mqtt-broker
if (-not ($env:HIVEMQ_USER -and $env:HIVEMQ_PASS)) {
    Write-Error "Thieu HIVEMQ_USER / HIVEMQ_PASS trong nodered/.env (copy tu .env.example va dien mat khau)"
    exit 1
}
$flowFile = if ($env:NODERED_FLOW_FILE) { (Resolve-Path -LiteralPath $env:NODERED_FLOW_FILE).Path } else { Join-Path $PSScriptRoot 'flows.json' }
node (Join-Path $PSScriptRoot 'set-credentials.mjs') $flowFile
if ($LASTEXITCODE -ne 0) { exit 1 }

$previousNodeOptions = $env:NODE_OPTIONS
try {
    $baseNodeOptions = ([string]$previousNodeOptions -replace '--dns-result-order=\S+', '').Trim()
    $env:NODE_OPTIONS = ($baseNodeOptions + ' --dns-result-order=ipv4first').Trim()
    $nodeRedCommand = Get-Command node-red.cmd -ErrorAction SilentlyContinue
    if ($nodeRedCommand) { & $nodeRedCommand.Source $flowFile }
    else {
        $nodeCommand = Get-Command node -ErrorAction Stop
        $resolvedNodeExe = & $nodeCommand.Source -p 'process.execPath'
        $entry = Join-Path (Split-Path -Parent $resolvedNodeExe) 'node_modules/node-red/red.js'
        if (!(Test-Path -LiteralPath $entry)) { throw 'Node-RED entry point not found.' }
        & $nodeCommand.Source $entry $flowFile
    }
    if ($LASTEXITCODE -ne 0) { throw "Node-RED exited with code $LASTEXITCODE" }
} finally {
    $env:NODE_OPTIONS = $previousNodeOptions
}

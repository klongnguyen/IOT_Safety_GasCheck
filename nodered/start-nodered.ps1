# Chay Node-RED voi cau hinh HiveMQ Cloud va Telegram tu nodered/.env
# Dung: powershell -ExecutionPolicy Bypass -File nodered\start-nodered.ps1

$ErrorActionPreference = 'Stop'
if (Get-NetTCPConnection -LocalPort 1880 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Node-RED dang chay tren 1880. Dung rieng Node-RED truoc khi chay lai; giu WebApp 3000.'
}

$envFile = Join-Path $PSScriptRoot '.env'
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?([^"]*)"?\s*$') {
            Set-Item "env:$($Matches[1])" $Matches[2]
        }
    }
} else {
    Write-Warning "Khong thay nodered/.env. Copy nodered/.env.example va dien mat khau HiveMQ Cloud; Telegram tuy chon."
}

# HiveMQ Cloud: user/pass ghi vao file credential da ma hoa cua Node-RED (khong nam trong git) cho node mqtt-broker
if (-not ($env:HIVEMQ_USER -and $env:HIVEMQ_PASS)) {
    Write-Error "Thieu HIVEMQ_USER / HIVEMQ_PASS trong nodered/.env (copy tu .env.example va dien mat khau)"
    exit 1
}
$flowFile = Join-Path $PSScriptRoot 'flows.json'
node (Join-Path $PSScriptRoot 'set-credentials.mjs') $flowFile
if ($LASTEXITCODE -ne 0) { exit 1 }

# Co token nhung chua co chat_id: liet ke cac chat da nhan tin cho bot de lay chat_id
if ($env:TELEGRAM_BOT_TOKEN -and -not $env:TELEGRAM_CHAT_ID) {
    Write-Host "Chua co TELEGRAM_CHAT_ID. Cac chat da nhan tin cho bot:" -ForegroundColor Yellow
    $u = Invoke-RestMethod "https://api.telegram.org/bot$($env:TELEGRAM_BOT_TOKEN)/getUpdates"
    $u.result | ForEach-Object { if ($_.message) { $_.message.chat } elseif ($_.my_chat_member) { $_.my_chat_member.chat } } |
        Sort-Object id -Unique |
        ForEach-Object { Write-Host "  TELEGRAM_CHAT_ID=$($_.id)   ($($_.type) $($_.first_name)$($_.title))" }
    Write-Host "Dien 1 dong tren vao nodered/.env roi chay lai script. (Trong rong? Hay nhan /start cho bot truoc.)"
    exit 1
}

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

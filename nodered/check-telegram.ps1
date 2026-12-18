[CmdletBinding()]
param([switch]$DiscoverChat,[switch]$SendTest)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'load-env.ps1')
Import-GasCheckEnvironment
$state=Get-GasCheckTelegramState
if (!$state.Enabled) { Write-Host 'Telegram đang tắt: TELEGRAM_ENABLED=false.'; exit 1 }
if (!$state.HasToken) { Write-Host 'Thiếu TELEGRAM_BOT_TOKEN trong nodered/.env hoặc môi trường hiện tại.'; exit 1 }
function Invoke-TelegramDiagnostic {
    param([string]$Method,[hashtable]$Body=@{})
    try {
        $json=$Body | ConvertTo-Json -Compress
        $bytes=[Text.Encoding]::UTF8.GetBytes($json)
        $result=Invoke-RestMethod -Uri ('https://api.telegram.org/bot'+$env:TELEGRAM_BOT_TOKEN+'/'+$Method) -Method Post -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 15 -ErrorAction Stop
        if (!$result.ok) { throw 'API_FAILURE' }
        return $result.result
    } catch {
        $code=0
        if ($_.Exception.Response) { try { $code=[int]$_.Exception.Response.StatusCode } catch {} }
        $message=switch($code) {
            401 {'Token bot không hợp lệ.'}
            403 {'Bot bị chặn hoặc không có quyền truy cập chat.'}
            400 {'Chat ID hoặc yêu cầu không hợp lệ. Mở bot và nhấn /start, hoặc kiểm tra quyền trong nhóm.'}
            429 {'Telegram đang giới hạn tốc độ; chờ rồi kiểm tra lại.'}
            default {'Không xác minh được API Telegram. Kiểm tra DNS, HTTPS và kết nối mạng.'}
        }
        Write-Host $message
        exit 1 # Do not echo exception URLs: they contain the token.
    }
}
$bot=Invoke-TelegramDiagnostic -Method 'getMe'
Write-Host ('Token hợp lệ. Bot: @'+$bot.username)
if ($DiscoverChat) {
    $updates=Invoke-TelegramDiagnostic -Method 'getUpdates' -Body @{timeout=0;limit=100}
    $chats=@($updates | ForEach-Object { if ($_.message) { $_.message.chat } elseif ($_.my_chat_member) { $_.my_chat_member.chat } } | Sort-Object id -Unique)
    if (!$chats.Count) { Write-Host 'Chưa thấy cuộc trò chuyện. Nhắn bot một tin rồi chạy lại -DiscoverChat.' }
    foreach ($chat in $chats) { Write-Host ('Chat ID: '+$chat.id+' | loại: '+$chat.type+' | '+$chat.title+$chat.first_name) }
}
if (!$state.HasChat) { Write-Host 'Chưa có TELEGRAM_CHAT_ID. Điền nodered/.env; có thể chạy thêm -DiscoverChat.'; exit 1 }
$chat=Invoke-TelegramDiagnostic -Method 'getChat' -Body @{chat_id=$env:TELEGRAM_CHAT_ID}
Write-Host ('Truy cập chat hợp lệ. Loại: '+$chat.type)
if ($SendTest) {
    $sent=Invoke-TelegramDiagnostic -Method 'sendMessage' -Body @{chat_id=$env:TELEGRAM_CHAT_ID;text="🧪 KIỂM TRA THÔNG BÁO GASCHECK`nĐây là tin kiểm tra kết nối, không phải sự cố gas."}
    if (!$sent.message_id) { Write-Host 'Telegram chưa xác nhận mã tin.'; exit 1 }
    Write-Host ('Telegram đã xác nhận gửi tin KIỂM TRA. Mã tin: '+$sent.message_id)
} else { Write-Host 'Chẩn đoán hoàn tất, không gửi tin nhắn.' }

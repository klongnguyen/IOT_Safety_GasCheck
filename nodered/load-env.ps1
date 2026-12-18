# Shared by launcher and diagnostics. Never execute values from .env as code.
function Import-GasCheckEnvironment {
    param([string]$Path = (Join-Path $PSScriptRoot '.env'))
    if (!(Test-Path -LiteralPath $Path)) { return }
    foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
        if ($line -notmatch '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') { continue }
        $key = $Matches[1]; $value = $Matches[2]
        if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
            $value = $value.Substring(1,$value.Length-2)
        } else { $value = ($value -replace '\s+#.*$', '').Trim() }
        # Empty local placeholders must not clear valid parent environment values.
        if (![string]::IsNullOrWhiteSpace($value)) { [Environment]::SetEnvironmentVariable($key,$value,'Process') }
    }
}
function Get-GasCheckTelegramState {
    $enabled = $env:TELEGRAM_ENABLED -ne 'false'
    $token = ![string]::IsNullOrWhiteSpace($env:TELEGRAM_BOT_TOKEN) -and $env:TELEGRAM_BOT_TOKEN -notmatch '^(YOUR_|<|dien-)'
    $chat = ![string]::IsNullOrWhiteSpace($env:TELEGRAM_CHAT_ID) -and $env:TELEGRAM_CHAT_ID -notmatch '^(YOUR_|<|dien-)'
    [pscustomobject]@{ Enabled=$enabled; HasToken=$token; HasChat=$chat; Ready=($enabled -and $token -and $chat) }
}

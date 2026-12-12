# Run from the same PowerShell session that defines Telegram environment variables.
# Does not stop any running Node-RED or the WebApp on port 3000.
$ErrorActionPreference = 'Stop'
if (Get-NetTCPConnection -LocalPort 1880 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Node-RED is already running on 1880. Stop only that Node-RED instance before using this launcher. Keep WebApp 3000 running.'
}
$previousNodeOptions = $env:NODE_OPTIONS
try {
    $baseNodeOptions = ([string]$previousNodeOptions -replace '--dns-result-order=\S+', '').Trim()
    $env:NODE_OPTIONS = ($baseNodeOptions + ' --dns-result-order=ipv4first').Trim()
    $nodeRedCommand = Get-Command node-red.cmd -ErrorAction SilentlyContinue
    if ($nodeRedCommand) { & $nodeRedCommand.Source @args }
    else {
        $nodeCommand = Get-Command node -ErrorAction Stop
        $resolvedNodeExe = & $nodeCommand.Source -p 'process.execPath'
        $entry = Join-Path (Split-Path -Parent $resolvedNodeExe) 'node_modules/node-red/red.js'
        if (!(Test-Path -LiteralPath $entry)) { throw 'Node-RED entry point not found. Use the Node.js installation where Node-RED is installed.' }
        & $nodeCommand.Source $entry @args
    }
    if ($LASTEXITCODE -ne 0) { throw "Node-RED exited with code $LASTEXITCODE" }
} finally {
    $env:NODE_OPTIONS = $previousNodeOptions
}

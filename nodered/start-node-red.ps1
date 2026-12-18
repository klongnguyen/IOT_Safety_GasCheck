# Compatibility alias: use the same Cloud credentials, flow and IPv4 settings.
& (Join-Path $PSScriptRoot 'start-nodered.ps1') @args

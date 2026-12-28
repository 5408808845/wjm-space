[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Upstream)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = (Resolve-Path -LiteralPath $Upstream).Path
if (!(Test-Path -LiteralPath "$source\assets\audio\sfx\SOURCES.md") -or !(Test-Path -LiteralPath "$source\vendor\three.module.js")) {
    throw 'Expected a local Deep-Space checkout with assets, vendor and worlds'
}
foreach ($name in 'assets','vendor','worlds') {
    $path = "$root\engine\$name"
    $target = (Resolve-Path -LiteralPath "$source\$name").Path
    if (Test-Path -LiteralPath $path) {
        $current = Get-Item -LiteralPath $path
        if ($current.LinkType -ne 'Junction' -or $current.Target -ne $target) {throw "Already present, not replacing $path"}
    } else {
        New-Item -ItemType Junction -Path $path -Target $target | Out-Null
    }
}

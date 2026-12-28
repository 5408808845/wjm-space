$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (!(Test-Path '.build\sdk\include\sl.h')) {
    python tools/sdk.py
    if ($LASTEXITCODE -ne 0) { throw 'Failed to obtain Streamline' }
}
New-Item -Type Directory -Force -Path licenses,artifacts | Out-Null
foreach ($name in 'sl.interposer','sl.common','sl.dlss','sl.dlss_g','sl.reflex','sl.pcl','nvngx_dlss','nvngx_dlssg') {
    $src = ".build\sdk\bin\x64\$name.dll"
    $cert = Get-AuthenticodeSignature $src
    if ($cert.Status -ne 'Valid' -or $cert.SignerCertificate.Subject -notmatch 'NVIDIA Corporation') { throw "Bad signature on $src" }
    Copy-Item -LiteralPath $src -Destination "$root\$name.dll" -Force
}
foreach ($name in 'nvngx_dlss.license.txt','reflex.license.txt') {
    Copy-Item -LiteralPath ".build\sdk\bin\x64\$name" -Destination licenses
}
Copy-Item -LiteralPath ".build\sdk\license.txt" -Destination licenses/Streamline.txt
Copy-Item -LiteralPath ".build\sdk\3rd-party-licenses.md" -Destination licenses/Streamline-3rd-party.md
Copy-Item -LiteralPath 'engine\LICENSE' -Destination licenses/Deep-Space.txt
Copy-Item -LiteralPath 'engine\THIRD_PARTY_NOTICES.md' -Destination licenses/Deep-Space-notices.md

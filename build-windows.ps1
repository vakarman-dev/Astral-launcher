[CmdletBinding()]
param([ValidateSet("nsis","msi","nsis,msi")][string]$Bundles = "nsis,msi")
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
function Invoke-AstralStep {
    param([string]$Tool, [string[]]$Arguments)
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool failed with code $LASTEXITCODE" }
}
try {
    Invoke-AstralStep npm.cmd @('ci')
    Invoke-AstralStep npm.cmd @('test')
    Invoke-AstralStep npm.cmd @('run','build')
    Invoke-AstralStep cargo.exe @('test','--locked','--release','--manifest-path','src-tauri/Cargo.toml')
    Invoke-AstralStep npm.cmd @('run','tauri','build','--','--bundles',$Bundles)
} finally {
    Pop-Location
}

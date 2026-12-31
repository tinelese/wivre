# Install both command-line tools from an exact Wivre release. Never start a gateway here.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$DataRoot = if ($env:WIVRE_HOME) { $env:WIVRE_HOME } else { Join-Path $env:LOCALAPPDATA 'Wivre' }
$BinaryRoot = if ($env:WIVRE_BIN_DIR) { $env:WIVRE_BIN_DIR } else { $DataRoot }
$Tag = $env:WIVRE_VERSION
$Upgrade = $false
$Beta = $false
foreach ($Option in $args) {
    switch -Regex ($Option) {
        '^--upgrade$' { $Upgrade = $true }
        '^(--beta|-b)$' { $Beta = $true }
        '^(-h|--help)$' {
            Write-Output 'Usage  install.ps1 [vX.Y.Z[-betaN] | --beta]'
            Write-Output 'Set WIVRE_HOME and WIVRE_BIN_DIR to change the installation directories.'
            return
        }
        '^v?[0-9]' { $Tag = $Option }
        '^(--yes|-y|--verbose|-v|--force|-f)$' { }
        default { throw 'Unrecognized option. Use --help for usage.' }
    }
}
$Machine = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
$Arch = $Machine.ToLowerInvariant()
if ($Arch -notin 'amd64','arm64') { throw "Unsupported architecture $Arch" }
$Pattern = '^v[0-9]+\.[0-9]+\.[0-9]+(-beta[0-9]+)?$'
$API = 'https://api.github.com/repos/tinelese/wivre/releases'
if (-not $Tag) {
    if ($Beta) {
        $Tag = (Invoke-RestMethod -Uri "${API}?per_page=100" -UserAgent 'Wivre' |
            ForEach-Object { $_ } | Where-Object { -not $_.draft -and $_.tag_name -cmatch $Pattern } |
            Select-Object -First 1).tag_name
    } else {
        try { $Tag = (Invoke-RestMethod -Uri "$API/latest" -UserAgent 'Wivre').tag_name }
        catch { throw 'No stable release found. Use --beta or supply a version.' }
    }
}
if ($Tag -match '^[0-9]') { $Tag = "v$Tag" }
if ($Tag -cnotmatch $Pattern) { throw 'Select a published Wivre version.' }
$Archive = "wivre-cli-$($Tag.Substring(1))-windows-$Arch.zip"
$Temp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $Temp | Out-Null
try {
    foreach ($Name in @($Archive, 'SHA256SUMS')) {
        $TargetFile = Join-Path $Temp $Name
        if ($env:WIVRE_ARTIFACT_DIR) {
            Copy-Item -LiteralPath (Join-Path $env:WIVRE_ARTIFACT_DIR $Name) -Destination $TargetFile
        } else {
            $Uri = "https://github.com/tinelese/wivre/releases/download/$Tag/$Name"
            Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $TargetFile
        }
    }
    $Rows = @(Get-Content -LiteralPath (Join-Path $Temp 'SHA256SUMS') |
        Where-Object { $_ -cmatch ('^[0-9a-f]{64}  ' + [Regex]::Escape($Archive) + '$') })
    $ZipFile = Join-Path $Temp $Archive
    if ($Rows.Count -ne 1 -or (Get-FileHash -LiteralPath $ZipFile -Algorithm SHA256).Hash -ne $Rows[0].Substring(0,64)) {
        throw 'Missing SHA-256 entry or archive checksum mismatch.'
    }
    $Kit = Join-Path $Temp 'cli'
    Expand-Archive -LiteralPath $ZipFile -DestinationPath $Kit
    $Wivre = Join-Path $Kit 'wivre.exe'
    if ((& $Wivre version) -cne $Tag) { throw 'Unexpected version in archive.' }
    foreach ($Tool in 'wivre.exe','wivre-plugin.exe') {
        if (-not (Test-Path -LiteralPath (Join-Path $Kit $Tool) -PathType Leaf)) { throw "Missing $Tool" }
        $Target = Join-Path $BinaryRoot $Tool
        if (-not $Upgrade -and (Test-Path -LiteralPath $Target)) { throw 'Already installed. Back up your data and use upgrade.ps1.' }
    }
    if ($Upgrade) {
        if (-not (Test-Path -LiteralPath (Join-Path $BinaryRoot 'wivre.exe') -PathType Leaf)) { throw 'Run install.ps1 first.' }
        if (Test-Path -LiteralPath (Join-Path $DataRoot 'wivre.pid')) { throw 'Stop the managed Wivre process before upgrading.' }
    }
    New-Item -ItemType Directory -Path $DataRoot -Force | Out-Null
    New-Item -ItemType Directory -Path $BinaryRoot -Force | Out-Null
    Push-Location -LiteralPath $DataRoot
    try {
        if (-not $Upgrade -and -not (Get-ChildItem -LiteralPath $DataRoot -Filter 'config.*')) {
            & $Wivre init
            if ($LASTEXITCODE -ne 0) { throw 'Failed to create configuration.' }
        }
        & $Wivre config validate
        if ($LASTEXITCODE -ne 0) { throw 'Check the existing configuration before installing.' }
    } finally { Pop-Location }
    foreach ($Tool in 'wivre.exe','wivre-plugin.exe') {
        $Target = Join-Path $BinaryRoot $Tool
        $Next = "$Target.new-" + [Guid]::NewGuid()
        Copy-Item -LiteralPath (Join-Path $Kit $Tool) -Destination $Next
        try {
            if (Test-Path -LiteralPath $Target -PathType Leaf) {
                [IO.File]::Replace($Next, $Target, "$Target.previous")
            } else {
                [IO.File]::Move($Next, $Target)
            }
        } finally {
            if (Test-Path -LiteralPath $Next) { Remove-Item -LiteralPath $Next }
        }
    }
    Write-Output "Wivre  $Tag   /   Windows $Arch"
    Write-Output "  Data     $DataRoot"
    Write-Output "  Tools    $BinaryRoot"
    Write-Output 'Start with start.ps1 or run wivre.exe serve from the data directory.'
} finally { Remove-Item -LiteralPath $Temp -Recurse -Force }

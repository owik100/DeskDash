<#
.SYNOPSIS
    Builds DeskDash for Windows, self-contained: it runs without .NET installed.

.DESCRIPTION
    Builds the admin panel and the dashboard preview, then publishes the server and the tray as single-file programs
    into one folder, and zips it with its SHA-256 checksum:

        artifacts\publish\DeskDash\                      the program folder
        artifacts\publish\DeskDash-<version>-win-x64.zip      for a GitHub release, or for scripts\install.ps1 -Source
        artifacts\publish\DeskDash-<version>-win-x64.zip.sha256

    Needs the .NET 10 SDK and Node.js; only where it is built.

.EXAMPLE
    .\scripts\publish.ps1
#>
param(
    # The Windows it is built for: win-x64 or win-arm64.
    [string]$Runtime = 'win-x64',
    # Keep the admin panel and preview already built in src\DeskDash.Server\wwwroot.
    [switch]$SkipWeb
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'artifacts\publish'
$folder = Join-Path $out 'DeskDash'

function Invoke-Step([string]$Name, [scriptblock]$Block) {
    Write-Host "== $Name" -ForegroundColor Cyan
    & $Block
    if ($LASTEXITCODE -ne 0) { throw "$Name failed (exit code $LASTEXITCODE)." }
}

if (-not $SkipWeb) {
    Invoke-Step 'Admin panel' { Push-Location (Join-Path $root 'web\admin'); try { npm run build } finally { Pop-Location } }
    Invoke-Step 'Dashboard preview' { Push-Location (Join-Path $root 'mobile'); try { npm run build:preview } finally { Pop-Location } }
    Invoke-Step 'Browser app' { Push-Location (Join-Path $root 'mobile'); try { npm run build:app } finally { Pop-Location } }
}

foreach ($page in 'admin', 'preview', 'app') {
    if (-not (Test-Path (Join-Path $root "src\DeskDash.Server\wwwroot\$page\index.html"))) {
        throw "src\DeskDash.Server\wwwroot\$page is not built: run without -SkipWeb."
    }
}

$server = Join-Path $root 'src\DeskDash.Server\DeskDash.Server.csproj'
$tray = Join-Path $root 'src\DeskDash.Tray\DeskDash.Tray.csproj'
$version = (dotnet msbuild $server -getProperty:Version).Trim()

if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }

# One .exe each with .NET inside (and native libraries); no debug files. Not compressed: a compressed one unpacks all of
# .NET into its own memory at every start (about 50 MB more for the server, 25 for the tray), and the .zip is as small.
$options = @(
    '-c', 'Release', '-r', $Runtime, '--self-contained', 'true',
    '-p:PublishSingleFile=true', '-p:IncludeNativeLibrariesForSelfExtract=true', '-p:EnableCompressionInSingleFile=false',
    '-p:DebugType=none', '-p:DebugSymbols=false', '-o', $folder
)
Invoke-Step 'Server' { dotnet publish $server @options }
Invoke-Step 'Tray' { dotnet publish $tray @options }

# Not for this use: debug files, IIS hosting, development settings.
Get-ChildItem $folder -Recurse -Include *.pdb | Remove-Item -Force
Remove-Item (Join-Path $folder 'web.config'), (Join-Path $folder 'appsettings.Development.json') -ErrorAction SilentlyContinue
Set-Content -Path (Join-Path $folder 'version.txt') -Value $version -Encoding ascii
Copy-Item (Join-Path $root 'LICENSE') (Join-Path $folder 'LICENSE.txt')

$zip = Join-Path $out "DeskDash-$version-$Runtime.zip"
Remove-Item $zip, "$zip.sha256" -ErrorAction SilentlyContinue
Write-Host '== Zip' -ForegroundColor Cyan
Compress-Archive -Path (Join-Path $folder '*') -DestinationPath $zip
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -Path "$zip.sha256" -Value "$hash  $(Split-Path -Leaf $zip)" -Encoding ascii
# install.ps1 is not copied: the install command takes it from the repository, and so does an install from this zip.
Remove-Item (Join-Path $out 'install.ps1') -ErrorAction SilentlyContinue

$size = { param($bytes) '{0:N1} MB' -f ($bytes / 1MB) }
Write-Host ''
Write-Host "DeskDash $version ($Runtime)" -ForegroundColor Green
Get-ChildItem $folder -Filter *.exe | ForEach-Object { Write-Host ("  {0,-22} {1}" -f $_.Name, (& $size $_.Length)) }
Write-Host ("  {0,-22} {1}" -f (Split-Path -Leaf $zip), (& $size (Get-Item $zip).Length))
Write-Host ''
Write-Host "Install from here: .\scripts\install.ps1 -Source '$zip'"

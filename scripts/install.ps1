<#
.SYNOPSIS
    Installs, updates or removes DeskDash for this Windows user: no admin rights, no .NET needed.

.DESCRIPTION
    Puts the program in %LOCALAPPDATA%\Programs\DeskDash, adds DeskDash to the Start menu and to the programs Windows
    starts at login (the tray, which starts the server), and starts it. Then it shows the admin panel's address, and on
    a first install opens the panel in the browser. Run it again to update: the running copy is closed first. Your
    settings, paired phones, dashboards and logs stay in %APPDATA%\DeskDash.

    One command (the newest release of DeskDash for Windows on GitHub, tag server-v...):
        irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1 | iex

    With options:
        & ([scriptblock]::Create((irm https://raw.githubusercontent.com/owik100/DeskDash/master/scripts/install.ps1))) -Uninstall

    From a .zip made by scripts\publish.ps1:
        .\install.ps1 -Source .\DeskDash-0.1.0-win-x64.zip
#>
param(
    # A .zip from publish.ps1, as a path or a link; empty: the newest release of DeskDash for Windows on GitHub.
    [string]$Source,
    # Where the program goes.
    [string]$Destination = (Join-Path $env:LOCALAPPDATA 'Programs\DeskDash'),
    # Don't start DeskDash at login.
    [switch]$NoAutostart,
    # No Start menu entry.
    [switch]$NoShortcut,
    # Don't start it now.
    [switch]$NoStart,
    # Don't open the admin panel in the browser after a first install (its address is still shown).
    [switch]$NoBrowser,
    # Remove the program, its Start menu entry and its login entry (your data stays).
    [switch]$Uninstall,
    # With -Uninstall: also remove %APPDATA%\DeskDash (settings, paired phones, dashboards, logs).
    [switch]$RemoveData
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Repository = 'owik100/DeskDash'
$Asset = '*-win-x64.zip'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunValue = 'DeskDash'
$Destination = [IO.Path]::GetFullPath($Destination)
$TrayExe = Join-Path $Destination 'DeskDash.Tray.exe'
$Shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'DeskDash.lnk'
$DataFolder = Join-Path $env:APPDATA 'DeskDash'

function Write-Step([string]$Text) { Write-Host "DeskDash: $Text" }

# Closes the copy in $Destination only: a tray or server started from somewhere else (e.g. Visual Studio) keeps
# running. The server started by the tray stops by itself when the tray is gone.
function Stop-Installed {
    $prefix = $Destination.TrimEnd('\') + '\'
    $ours = { param($name) Get-Process -Name $name -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) } }

    $trays = @(& $ours 'DeskDash.Tray')
    if ($trays.Count -gt 0) {
        Write-Step 'closing the running copy'
        $trays | Stop-Process -Force
    }

    $deadline = (Get-Date).AddSeconds(15)
    while ((@(& $ours 'DeskDash.Server')).Count -gt 0 -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }
    & $ours 'DeskDash.Server' | Stop-Process -Force
}

function Get-Package {
    $work = Join-Path ([IO.Path]::GetTempPath()) ('deskdash-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work | Out-Null
    try {
        return Get-PackageInto $work
    } catch {
        Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
        throw
    }
}

function Get-PackageInto([string]$work) {
    $zip = Join-Path $work 'DeskDash.zip'
    $checksum = $null

    if (-not $Source) {
        Write-Step "looking for the newest release of DeskDash for Windows in $Repository"
        # Not releases/latest: the app for Android has releases of its own (android-v...), Windows ones are server-v....
        # The list comes newest first; drafts and trials (pre-releases) are skipped.
        $releases = Invoke-RestMethod "https://api.github.com/repos/$Repository/releases?per_page=100" -Headers @{ 'User-Agent' = 'DeskDash-installer' }
        $release = $releases | Where-Object { -not $_.draft -and -not $_.prerelease -and $_.tag_name -like 'server-v*' } | Select-Object -First 1
        if (-not $release) { throw "$Repository has no release of DeskDash for Windows yet (a server-v... tag)." }
        $found = $release.assets | Where-Object { $_.name -like $Asset } | Select-Object -First 1
        if (-not $found) { throw "Release $($release.tag_name) has no $Asset." }
        $Source = $found.browser_download_url
        $sum = $release.assets | Where-Object { $_.name -eq "$($found.name).sha256" } | Select-Object -First 1
        if ($sum) { $checksum = (Invoke-RestMethod $sum.browser_download_url -Headers @{ 'User-Agent' = 'DeskDash-installer' }).ToString() }
    }

    if ($Source -match '^https?://') {
        Write-Step "downloading $Source"
        Invoke-WebRequest $Source -OutFile $zip -UseBasicParsing
        if (-not $checksum) {
            try { $checksum = (Invoke-WebRequest "$Source.sha256" -UseBasicParsing).Content } catch { $checksum = $null }
        }
    } else {
        $local = (Resolve-Path $Source).Path
        Copy-Item $local $zip
        if (Test-Path "$local.sha256") { $checksum = Get-Content "$local.sha256" -Raw }
    }

    if ($checksum) {
        if ($checksum -is [byte[]]) { $checksum = [Text.Encoding]::ASCII.GetString($checksum) }
        $expected = ($checksum.Trim() -split '\s+')[0].ToLowerInvariant()
        $actual = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($expected -ne $actual) { throw "The download is damaged: its SHA-256 is $actual, not $expected." }
        Write-Step 'checksum matches'
    } else {
        Write-Warning 'No .sha256 next to the package: it is not checked.'
    }

    $files = Join-Path $work 'files'
    Expand-Archive $zip -DestinationPath $files
    foreach ($exe in 'DeskDash.Tray.exe', 'DeskDash.Server.exe') {
        if (-not (Test-Path (Join-Path $files $exe))) { throw "The package has no $exe." }
    }

    return @{ Work = $work; Files = $files }
}

# The port of the running server, from the running.json it writes once it listens (in the data folder); null when no
# server answers within the time. A server started elsewhere (e.g. from Visual Studio) counts: the tray uses it too.
function Wait-ServerPort([int]$Seconds) {
    $running = Join-Path $DataFolder 'running.json'
    $deadline = (Get-Date).AddSeconds($Seconds)
    do {
        if (Test-Path $running) {
            try {
                $server = Get-Content $running -Raw | ConvertFrom-Json
                if ($server.port -and (Get-Process -Id $server.processId -ErrorAction SilentlyContinue)) { return [int]$server.port }
            } catch {
                # being written: read it again
            }
        }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)
    return $null
}

if ($Uninstall) {
    Stop-Installed
    $entry = (Get-ItemProperty $RunKey -Name $RunValue -ErrorAction SilentlyContinue).$RunValue
    if ($entry -and $entry.IndexOf($TrayExe, [StringComparison]::OrdinalIgnoreCase) -ge 0) { Remove-ItemProperty $RunKey -Name $RunValue }
    if ((Test-Path $Shortcut) -and (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut).TargetPath -eq $TrayExe) { Remove-Item $Shortcut -Force }
    if (Test-Path $Destination) { Remove-Item $Destination -Recurse -Force }
    if ($RemoveData) {
        $data = Join-Path $env:APPDATA 'DeskDash'
        if (Test-Path $data) { Remove-Item $data -Recurse -Force }
        Write-Step "removed, with its data"
    } else {
        Write-Step "removed; your data stays in $(Join-Path $env:APPDATA 'DeskDash')"
    }
    return
}

$firstInstall = -not (Test-Path $TrayExe)
$package = Get-Package
try {
    Stop-Installed
    if (Test-Path $Destination) { Remove-Item $Destination -Recurse -Force }
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    Copy-Item (Join-Path $package.Files '*') $Destination -Recurse -Force
    Get-ChildItem $Destination -Recurse -File | Unblock-File
} finally {
    Remove-Item $package.Work -Recurse -Force -ErrorAction SilentlyContinue
}

$version = if (Test-Path (Join-Path $Destination 'version.txt')) { (Get-Content (Join-Path $Destination 'version.txt') -Raw).Trim() } else { '' }
Write-Step "installed $version in $Destination"

if (-not $NoShortcut) {
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($Shortcut)
    $link.TargetPath = $TrayExe
    $link.WorkingDirectory = $Destination
    $link.Description = 'DeskDash: the server for your phone dashboard'
    $link.Save()
    Write-Step 'added to the Start menu'
}

if (-not $NoAutostart) {
    # The same entry as the tray's "Run at login".
    if (-not (Test-Path $RunKey)) { New-Item -Path $RunKey | Out-Null }
    Set-ItemProperty -Path $RunKey -Name $RunValue -Value ('"' + $TrayExe + '"')
    Write-Step 'starts at login (turn it off in the tray menu: Run at login)'
}

if ($NoStart) {
    Write-Step 'not started: start it from the Start menu, then open the admin panel from its icon next to the clock'
    return
}

Start-Process -FilePath $TrayExe -WorkingDirectory $Destination
Write-Step 'started: look for its icon next to the clock'

$port = Wait-ServerPort 30
if (-not $port) {
    Write-Step 'the server is still starting: open the admin panel from the icon next to the clock (Open admin panel)'
    return
}

$panel = "http://localhost:$port/admin/"
Write-Step "admin panel: $panel (or the icon next to the clock: Open admin panel)"
if ($firstInstall -and -not $NoBrowser) {
    # With the admin key, as the tray opens it: the browser gets the key's cookie and the link drops it from the address.
    $keyFile = Join-Path $DataFolder 'admin.key'
    $key = if (Test-Path $keyFile) { (Get-Content $keyFile -Raw).Trim() } else { '' }
    $link = if ($key) { $panel + '?key=' + [Uri]::EscapeDataString($key) } else { $panel }
    Start-Process $link
    Write-Step 'opened the admin panel in your browser: pair your phone there (Devices, Pair a device)'
}

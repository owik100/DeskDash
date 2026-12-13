<#
.SYNOPSIS
    Makes a draft GitHub release for a tag with every file of a folder, for the release workflow.

.DESCRIPTION
    The notes list the changes since -Previous, the last release of the same one (server-v… or android-v…), so the
    other one's releases don't count; without it GitHub lists them since the start. A tag with a suffix after the
    version (server-v0.2.0-test) makes a pre-release. Needs the gh CLI and GH_TOKEN.
#>
param(
    [Parameter(Mandatory)] [string]$Tag,
    [Parameter(Mandatory)] [string]$Title,
    [Parameter(Mandatory)] [string]$Folder,
    [string]$Previous
)

$ErrorActionPreference = 'Stop'

$files = Get-ChildItem $Folder -File | ForEach-Object FullName
if (-not $files) { throw "Nothing to release in $Folder." }

$options = @('--draft', '--generate-notes', '--title', $Title)
if ($Previous) { $options += @('--notes-start-tag', $Previous) }
if ($Tag -match '^[a-z]+-v\d+\.\d+\.\d+-') { $options += '--prerelease' }

gh release create $Tag @files @options
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

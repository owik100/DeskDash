<#
.SYNOPSIS
    Makes a draft GitHub release for a tag with every file of a folder, for the release workflow.

.DESCRIPTION
    -Notes is a Markdown file at the top, how to install it; {version} in it becomes -Version. Under it go the changes:
    the -Changes file written for this version (.github/release-notes/changes), with a link to the commits since
    -Previous, the last release of the same one (server-v… or android-v…, so the other one's releases don't count).
    Without that file GitHub's generated list of merged pull requests stands in, with a warning. A tag with a suffix
    after the version (server-v0.2.0-test) makes a pre-release. Needs the gh CLI and GH_TOKEN (GITHUB_REPOSITORY for
    the link, set in Actions).
#>
param(
    [Parameter(Mandatory)] [string]$Tag,
    [Parameter(Mandatory)] [string]$Title,
    [Parameter(Mandatory)] [string]$Folder,
    [Parameter(Mandatory)] [string]$Notes,
    [Parameter(Mandatory)] [string]$Version,
    [string]$Changes,
    [string]$Previous
)

$ErrorActionPreference = 'Stop'

$files = Get-ChildItem $Folder -File | ForEach-Object FullName
if (-not $files) { throw "Nothing to release in $Folder." }

$text = (Get-Content $Notes -Raw).Replace('{version}', $Version).TrimEnd()
$options = @('--draft', '--title', $Title)
if ($Changes -and (Test-Path $Changes)) {
    $text += "`n`n" + (Get-Content $Changes -Raw).Replace('{version}', $Version).TrimEnd()
    if ($Previous -and $env:GITHUB_REPOSITORY) {
        $text += "`n`n**Full changelog:** https://github.com/$env:GITHUB_REPOSITORY/compare/$Previous...$Tag"
    }
} else {
    # GitHub puts its generated list (merged pull requests only) under the notes given.
    Write-Host "::warning::No changes written for $Version ($Changes): the draft lists GitHub's merged pull requests instead."
    $options += '--generate-notes'
    if ($Previous) { $options += @('--notes-start-tag', $Previous) }
}
$notesFile = Join-Path ([IO.Path]::GetTempPath()) "release-notes-$Tag.md"
Set-Content -Path $notesFile -Value $text -Encoding utf8
$options += @('--notes-file', $notesFile)
if ($Tag -match '^[a-z]+-v\d+\.\d+\.\d+-') { $options += '--prerelease' }

gh release create $Tag @files @options
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

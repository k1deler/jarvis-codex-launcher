param(
    [string] $Destination = (Join-Path $PSScriptRoot '..\dist'),
    [string] $ElectronDirectory = (Join-Path $PSScriptRoot '..\node_modules\electron\dist')
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$manifest = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$threeLicense = Join-Path $root 'node_modules\three\LICENSE'
$defaultRuntime = Join-Path $root 'node_modules\electron\dist'

if (-not (Test-Path -LiteralPath $threeLicense -PathType Leaf)) {
    throw 'Run npm ci in the project directory before packaging.'
}
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The .NET Framework C# compiler is required on the Windows build machine.'
}

Push-Location -LiteralPath $root
try {
    if ([IO.Path]::GetFullPath($ElectronDirectory) -eq $defaultRuntime -and
        -not (Test-Path -LiteralPath (Join-Path $ElectronDirectory 'electron.exe') -PathType Leaf)) {
        & node.exe -e "require('electron')"
        if ($LASTEXITCODE -ne 0) { throw 'Downloading the locked Electron runtime failed.' }
    }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'The browser bundle build failed.' }
} finally {
    Pop-Location
}

$runtime = (Resolve-Path -LiteralPath $ElectronDirectory).Path
$runtimeVersion = (Get-Content -LiteralPath (Join-Path $runtime 'version') -Raw).Trim().TrimStart('v')
if ($runtimeVersion -ne $manifest.devDependencies.electron) {
    throw "Expected Electron $($manifest.devDependencies.electron), found $runtimeVersion."
}

[void](New-Item -ItemType Directory -Force -Path $Destination)
$output = (Resolve-Path -LiteralPath $Destination).Path
$launcher = Join-Path $output 'JARVIS.exe'
$icon = Join-Path $root 'media\launcher.ico'
$bootstrap = Join-Path $root 'src\bootstrap.cs'
& $compiler /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ `
    /reference:System.Windows.Forms.dll "/win32icon:$icon" "/out:$launcher" $bootstrap
if ($LASTEXITCODE -ne 0) { throw 'The Windows launcher build failed.' }

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$archiveName = "JARVIS-Windows-x64-v$($manifest.version).zip"
$finalPath = Join-Path $output $archiveName
$temporary = Join-Path $output (".jarvis-" + [guid]::NewGuid().ToString('N') + '.zip')

function Add-ZipFile($Archive, [string] $Source, [string] $Name) {
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $Archive, $Source, "JARVIS/$Name", [IO.Compression.CompressionLevel]::Optimal
    )
}

try {
    $zip = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
    try {
        Add-ZipFile $zip $launcher 'JARVIS.exe'
        foreach ($relative in @(
            'README.md', 'THIRD_PARTY_NOTICES.md', 'preview.html', 'placeholder.html',
            'app.js', 'style.css', 'cinematic.css', 'src/main.cjs', 'src/preload.cjs', 'src/bridge.ps1'
        )) {
            Add-ZipFile $zip (Join-Path $root $relative) $relative
        }
        Add-ZipFile $zip $threeLicense 'licenses/three-LICENSE.txt'
        foreach ($file in Get-ChildItem -LiteralPath (Join-Path $root 'media') -File) {
            Add-ZipFile $zip $file.FullName "media/$($file.Name)"
        }
        foreach ($file in Get-ChildItem -LiteralPath $runtime -File -Recurse) {
            $relative = $file.FullName.Substring($runtime.Length + 1).Replace('\', '/')
            Add-ZipFile $zip $file.FullName "runtime/$relative"
        }
    } finally {
        $zip.Dispose()
    }
    Move-Item -LiteralPath $temporary -Destination $finalPath -Force
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}

Write-Output $finalPath

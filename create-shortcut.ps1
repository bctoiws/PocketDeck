$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop 'PocketDeck.lnk'
$pythonw = (Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source
if (-not $pythonw) { $pythonw = 'pythonw.exe' }

$shell = New-Object -ComObject WScript.Shell
$sc = $shell.CreateShortcut($shortcutPath)
$sc.TargetPath = $pythonw
$sc.Arguments = "`"$root\tray.pyw`""
$sc.WorkingDirectory = $root
$ico = Join-Path $root 'data\app.ico'
if (Test-Path $ico) { $sc.IconLocation = $ico }
$sc.Description = 'PocketDeck LAN Server for iPhone'
$sc.Save()

Write-Host "Created shortcut: $shortcutPath"

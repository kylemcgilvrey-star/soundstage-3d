# Test machines have no sound card. This gives one a virtual 7.1 device (VB-CABLE), trusting its publisher first so that no window waits for a click.
param([switch]$trustOnly)
$ErrorActionPreference = 'Stop'; $z = "$env:TEMP\cable.zip"; $d = "$env:TEMP\cable"
Invoke-WebRequest https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack43.zip -OutFile $z; Expand-Archive $z $d -Force
$cat = Get-ChildItem $d -Filter *.cat | ForEach-Object { Get-AuthenticodeSignature $_.FullName } | Where-Object SignerCertificate
$s = New-Object Security.Cryptography.X509Certificates.X509Store 'TrustedPublisher', 'LocalMachine'; $s.Open('ReadWrite'); $cat | ForEach-Object { $_.SignerCertificate.Subject; $s.Add($_.SignerCertificate) }; $s.Close()
Start-Service audiosrv; if ($trustOnly) { return } $p = Start-Process "$d\VBCABLE_Setup_x64.exe" '-i', '-h' -PassThru; $p.WaitForExit(60000) | Out-Null; Start-Sleep 5; Restart-Service audiosrv -Force; Start-Sleep 3
Get-CimInstance Win32_SoundDevice | Format-Table Name, Status; & "$PSScriptRoot\windows-sound.ps1"

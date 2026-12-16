# Tests windows/install-myrio-driver.ps1. Runs on Windows as administrator, as
# on CI's Windows runner. No myRIO is plugged in there, so the install is
# checked by adding the driver package for the board's hardware ID to the
# driver store, and then removing it with the setup guide's command (remove-driver.ps1).
$ErrorActionPreference = 'Stop'
$installer = Join-Path $PSScriptRoot '..\..\windows\install-myrio-driver.ps1'
. $installer

$failed = 0
function Check([string]$name, [bool]$ok, [string]$detail = '') {
  if ($ok) { Write-Host "ok - $name" } else { Write-Host "not ok - $name $detail"; $script:failed++ }
}
function Device($id, $service, $hardware, $compatible) {
  [pscustomobject]@{ InstanceId = $id; Service = $service; HardwareID = $hardware; CompatibleID = $compatible }
}
function Get-OurDrivers {
  (pnputil.exe /enum-drivers | Out-String) -split '\r?\n\s*\r?\n' | Where-Object { $_ -match 'rtcbook-myrio\.inf' }
}

$eem = @('USB\Class_02&SubClass_0c&Prot_07', 'USB\Class_02&SubClass_0c', 'USB\Class_02')
$board = Device 'USB\VID_3923&PID_762F\0305A1B2' $null @('USB\VID_3923&PID_762F&REV_0404', 'USB\VID_3923&PID_762F') $eem
$mouse = Device 'USB\VID_046D&PID_C52B\5&1A2B' 'HidUsb' @('USB\VID_046D&PID_C52B') @('USB\Class_03')

Check 'finds the myRIO that has no driver' ((Find-Board @($mouse, $board)).InstanceId -eq $board.InstanceId)
Check "the hardware ID is the board's, without its revision" ((Get-TargetHardwareId $board) -eq 'USB\VID_3923&PID_762F')
foreach ($service in 'WinUSB', 'niusblan') {
  $taken = Device $board.InstanceId $service $board.HardwareID $eem
  Check "leaves a myRIO alone that has a driver ($service)" ($null -eq (Find-Board @($taken)))
}
$daq = Device 'USB\VID_3923&PID_7166\01ABCDEF' $null @('USB\VID_3923&PID_7166') @('USB\Class_FF&SubClass_00&Prot_00')
Check "leaves another NI device alone that has no driver" ($null -eq (Find-Board @($daq)))

# If the board is a composite device, Windows' usbccgp has the device, and each
# interface is a device of its own.
$parent = Device 'USB\VID_3923&PID_762F\0305A1B2' 'usbccgp' $board.HardwareID @('USB\DevClass_00&SubClass_00&Prot_00', 'USB\COMPOSITE')
$other = Device 'USB\VID_3923&PID_762F&MI_01\6&1' $null @('USB\VID_3923&PID_762F&REV_0404&MI_01', 'USB\VID_3923&PID_762F&MI_01') @('USB\Class_FF&SubClass_00&Prot_00')
$network = Device 'USB\VID_3923&PID_762F&MI_00\6&2' $null @('USB\VID_3923&PID_762F&REV_0404&MI_00', 'USB\VID_3923&PID_762F&MI_00') $eem
Check 'on a composite device, finds the network interface' ((Find-Board @($parent, $other, $network)).InstanceId -eq $network.InstanceId)
Check "and uses the interface's hardware ID" ((Get-TargetHardwareId $network) -eq 'USB\VID_3923&PID_762F&MI_00')

$inf = New-DriverInf 'USB\VID_3923&PID_762F'
Check "the INF uses Windows' WinUSB" (($inf -match 'Include = winusb\.inf') -and ($inf -match 'Needs = WINUSB\.NT\.Services'))
Check 'the INF has the board for x64 and Arm64' ((([regex]::Matches($inf, 'USB_Install, USB\\VID_3923&PID_762F')).Count) -eq 2)
Check 'the INF names its catalog' ($inf -match 'CatalogFile = rtcbook-myrio\.cat')
Check 'the INF begins its version section with the signature' ($inf -match 'Signature = "\$Windows NT\$"')

$logFile = Join-Path ([IO.Path]::GetTempPath()) 'd1a-driver-test.log'
Remove-Item -LiteralPath $logFile -ErrorAction SilentlyContinue
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer -Log $logFile
$code = $LASTEXITCODE
Check 'with no myRIO plugged in, exits with 2' ($code -eq 2) "exit code $code"
Check 'and says so in the log' ((Get-Content -LiteralPath $logFile -Raw -ErrorAction SilentlyContinue) -match 'No myRIO without a driver') 'no such line in the log'

Remove-Item -LiteralPath $logFile -ErrorAction SilentlyContinue
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer -Log $logFile -HardwareId 'USB\VID_3923&PID_762F'
$code = $LASTEXITCODE
Get-Content -LiteralPath $logFile -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  log: $_" }
Check 'adds the driver package' ($code -eq 0) "exit code $code"
Check 'Windows took the signed package into its driver store' (@(Get-OurDrivers).Count -ge 1)
$ours = { Get-ChildItem Cert:\LocalMachine\Root, Cert:\LocalMachine\TrustedPublisher, Cert:\LocalMachine\My | Where-Object Subject -eq $CertSubject }
Check "this computer trusts the package's certificate" (@(& $ours | Where-Object { $_.PSParentPath -notmatch '\\My$' }).Count -eq 2)
Check "the certificate's private key is deleted" (@(& $ours | Where-Object { $_.PSParentPath -match '\\My$' -or $_.HasPrivateKey }).Count -eq 0)

# The removal command in the setup guide (A.3 of the book). test/guide-check.py
# checks that the guide's command is this file's.
$remove = (Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'remove-driver.ps1')).Trim()
Check 'remove-driver.ps1 has the removal command' ($remove -match 'pnputil /delete-driver')
if ($remove) {
  Invoke-Expression $remove | Out-Null
  Check 'the removal command removes the driver package' (@(Get-OurDrivers).Count -eq 0)
  Check 'and the certificate' (@(& $ours).Count -eq 0)
}

if ($failed) { Write-Host "$failed failed" } else { Write-Host 'all passed' }
exit $failed

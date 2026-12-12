<#
Installs WinUSB for a myRIO that has no driver, so that the RTC Book D1a Link
extension can open it. The extension runs this as administrator, with one
Windows prompt, when "D1a: needs driver" is clicked.

It writes a driver package that uses Windows' own WinUSB driver: an INF file
for the board's hardware ID, and a catalog file signed with a certificate made
for it on this computer. It trusts that certificate on this computer, deletes
the certificate's private key so that nothing else can be signed with it, and
installs the package with pnputil. Zadig installs WinUSB the same way.

A board that has a driver, such as NI's, is left alone.

Exit codes: 0, installed; 2, no myRIO without a driver is plugged in; 1, it
failed. Progress and errors go to the -Log file.
#>
param(
  # The file to write progress and errors to.
  [string]$Log,
  # For tests: add the driver package for this hardware ID, without looking for a board.
  [string]$HardwareId
)

$InfName = 'rtcbook-myrio.inf'
$CatName = 'rtcbook-myrio.cat'
$CertSubject = 'CN=RTC Book D1a myRIO driver'
# The device interface that WinUSB registers for the board, which the extension opens.
$InterfaceGuid = '{172062ae-55bb-4227-8930-9245fb364452}'

function Write-Log([string]$line) {
  if ($Log) { Add-Content -LiteralPath $Log -Value $line -Encoding UTF8 }
  Write-Host $line
}

# The NI USB devices that are plugged in, with what Find-Board needs.
function Get-NiDevices {
  Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
    Where-Object { $_.InstanceId -like 'USB\VID_3923&*' } |
    ForEach-Object {
      $id = $_.InstanceId
      [pscustomobject]@{
        InstanceId = $id
        Service = $_.Service
        HardwareID = @((Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_Device_HardwareIds -ErrorAction SilentlyContinue).Data)
        CompatibleID = @((Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_Device_CompatibleIds -ErrorAction SilentlyContinue).Data)
      }
    }
}

# The myRIO to install the driver for: an NI USB device with no driver that is
# the board's CDC EEM network interface (class 2, subclass 12, protocol 7), or
# else a whole myRIO-1900 (product 762F).
function Find-Board($devices) {
  $free = @($devices | Where-Object { $_.InstanceId -like 'USB\VID_3923&*' -and -not $_.Service })
  $eem = @($free | Where-Object { @($_.CompatibleID) -match '^USB\\Class_02&SubClass_0c&Prot_07$' })
  if ($eem.Count -gt 0) { return $eem[0] }
  $whole = @($free | Where-Object { $_.InstanceId -like 'USB\VID_3923&PID_762F\*' })
  if ($whole.Count -gt 0) { return $whole[0] }
  return $null
}

# The device's hardware ID without its revision, such as USB\VID_3923&PID_762F,
# so that the driver is for every myRIO of that kind.
function Get-TargetHardwareId($device) {
  $ids = @($device.HardwareID | Where-Object { $_ })
  $plain = @($ids | Where-Object { $_ -notmatch '&REV_' })
  if ($plain.Count -gt 0) { return $plain[0] }
  return $ids[0]
}

# The INF file: Microsoft's WinUSB template, for the board's hardware ID.
function New-DriverInf([string]$hardwareId) {
  $date = (Get-Date).ToString('MM/dd/yyyy', [Globalization.CultureInfo]::InvariantCulture)
  @"
; WinUSB for the myRIO, made by the RTC Book D1a Link extension.

[Version]
Signature = "`$Windows NT`$"
Class = USBDevice
ClassGUID = {88BAE032-5A81-49f0-BC3D-A4FF138216D6}
Provider = %Provider%
CatalogFile = $CatName
DriverVer = $date,1.0.0.0

[Manufacturer]
%Provider% = Board,NTamd64,NTarm64

[Board.NTamd64]
%DeviceName% = USB_Install, $hardwareId

[Board.NTarm64]
%DeviceName% = USB_Install, $hardwareId

[ClassInstall32]
AddReg = ClassInstall_AddReg

[ClassInstall_AddReg]
HKR,,,,%ClassName%
HKR,,NoInstallClass,,1
HKR,,IconPath,%REG_MULTI_SZ%,"%systemroot%\system32\setupapi.dll,-20"
HKR,,LowerLogoVersion,,5.2

[USB_Install]
Include = winusb.inf
Needs = WINUSB.NT

[USB_Install.Services]
Include = winusb.inf
Needs = WINUSB.NT.Services

[USB_Install.HW]
AddReg = Dev_AddReg

[Dev_AddReg]
HKR,,DeviceInterfaceGUIDs,0x10000,"$InterfaceGuid"

[Strings]
Provider = "RTC Book"
DeviceName = "NI myRIO (WinUSB)"
ClassName = "Universal Serial Bus devices"
REG_MULTI_SZ = 0x00010000
"@
}

function Install-DriverPackage([string]$hardwareId) {
  $dir = Join-Path ([IO.Path]::GetTempPath()) ('d1a-driver-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $dir | Out-Null
  try {
    $inf = Join-Path $dir $InfName
    $cat = Join-Path $dir $CatName
    Set-Content -LiteralPath $inf -Value (New-DriverInf $hardwareId) -Encoding Ascii
    New-FileCatalog -Path $inf -CatalogFilePath $cat -CatalogVersion 2.0 | Out-Null
    Write-Log "made a driver package for $hardwareId"

    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $CertSubject -CertStoreLocation Cert:\LocalMachine\My -NotAfter (Get-Date).AddYears(30)
    try {
      foreach ($name in 'Root', 'TrustedPublisher') {
        $store = New-Object System.Security.Cryptography.X509Certificates.X509Store($name, 'LocalMachine')
        $store.Open('ReadWrite')
        $store.Add([System.Security.Cryptography.X509Certificates.X509Certificate2]::new($cert.RawData))
        $store.Close()
      }
      $signature = Set-AuthenticodeSignature -FilePath $cat -Certificate $cert -HashAlgorithm SHA256
      if ($signature.Status -ne 'Valid') { throw "signing the driver package failed: $($signature.Status) $($signature.StatusMessage)" }
    } finally {
      Remove-Item -LiteralPath "Cert:\LocalMachine\My\$($cert.Thumbprint)" -DeleteKey
    }
    Write-Log "signed it with a certificate made for it, which this computer now trusts; the certificate's private key is deleted"

    $out = & pnputil.exe /add-driver $inf /install 2>&1 | Out-String
    $code = $LASTEXITCODE
    foreach ($line in ($out -split '\r?\n')) { if ($line.Trim()) { Write-Log "pnputil: $($line.Trim())" } }
    if ($code -ne 0 -and $code -ne 3010) { throw "pnputil failed with exit code $code" }
  } finally {
    Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Invoke-Main {
  if (-not (Test-Administrator)) {
    Write-Log 'installing a driver needs an administrator'
    return 1
  }
  if ($HardwareId) {
    Install-DriverPackage $HardwareId
    Write-Log 'added the driver package'
    return 0
  }
  $devices = @(Get-NiDevices)
  $board = Find-Board $devices
  if (-not $board) {
    Write-Log 'No myRIO without a driver is plugged in.'
    foreach ($d in $devices) { Write-Log "NI USB device $($d.InstanceId), driver '$($d.Service)'" }
    return 2
  }
  Write-Log "found $($board.InstanceId), which has no driver"
  Install-DriverPackage (Get-TargetHardwareId $board)
  # Windows restarts the board with its new driver.
  $service = ''
  for ($i = 0; $i -lt 30; $i++) {
    $service = (Get-PnpDevice -InstanceId $board.InstanceId -ErrorAction SilentlyContinue).Service
    if ($service -eq 'WinUSB') {
      Write-Log 'the myRIO now uses WinUSB'
      return 0
    }
    Start-Sleep -Milliseconds 500
  }
  Write-Log "the driver package is installed, but the myRIO's driver is '$service'"
  return 1
}

# Run, unless the file is dot-sourced (by its test).
if ($MyInvocation.InvocationName -ne '.') {
  try {
    $code = Invoke-Main | Select-Object -Last 1
    exit $code
  } catch {
    Write-Log "failed: $_"
    exit 1
  }
}

param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('obs', 'vbcable')]
  [string]$Target
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$IsNativeArm64 = ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') -or ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')

function Assert-AuthenticExecutable {
  param(
    [Parameter(Mandatory = $true)]
    [string]$ExePath,
    [Parameter(Mandatory = $true)]
    [string[]]$AllowedSubjects
  )

  $sig = Get-AuthenticodeSignature -LiteralPath $ExePath
  if (-not $sig -or $sig.Status -ne 'Valid' -or -not $sig.SignerCertificate) {
    throw "Authenticode signature check failed for '$ExePath' (status: $($sig.Status))."
  }

  $subject = [string]$sig.SignerCertificate.Subject
  $matched = $false
  foreach ($pattern in $AllowedSubjects) {
    if ($subject -match [regex]::Escape($pattern)) {
      $matched = $true
      break
    }
  }
  if (-not $matched) {
    throw "Unexpected publisher certificate for '$ExePath': $subject"
  }
}

function Invoke-ObsInstall {
  $tmpDir = Join-Path $env:TEMP 'fv-obs-setup'
  $downloadedAndLaunched = $false

  try {
    if (Test-Path -LiteralPath $tmpDir) {
      Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

    try {
      $headers = @{ 'User-Agent' = 'FakeVisualStudio-Installer/1.0' }
      $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/obsproject/obs-studio/releases/latest' -Headers $headers -TimeoutSec 30

      if ($IsNativeArm64) {
        $asset = $release.assets | Where-Object { $_.name -match 'OBS-Studio-.*-Windows-arm64-Installer\.exe$' } | Select-Object -First 1
        if (-not $asset) {
          $asset = $release.assets | Where-Object { $_.name -match 'OBS-Studio-.*arm64.*\.exe$' } | Select-Object -First 1
        }
        if (-not $asset -or -not $asset.browser_download_url) {
          throw 'No matching Windows ARM64 OBS Studio installer asset found.'
        }
      } else {
        $asset = $release.assets | Where-Object { $_.name -match 'OBS-Studio-.*-Windows-x64-Installer\.exe$' } | Select-Object -First 1
        if (-not $asset) {
          $asset = $release.assets | Where-Object { $_.name -match 'OBS-Studio-.*-Full-Installer-x64\.exe$' } | Select-Object -First 1
        }
        if (-not $asset) {
          $asset = $release.assets | Where-Object { $_.name -match 'OBS-Studio-.*x64.*\.exe$' } | Select-Object -First 1
        }
        if (-not $asset -or -not $asset.browser_download_url) {
          throw 'No matching Windows x64 OBS Studio installer asset found.'
        }
      }

      $installerPath = Join-Path $tmpDir 'OBS-Studio-Installer.exe'
      Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $installerPath -Headers $headers -UseBasicParsing -TimeoutSec 180

      if (-not (Test-Path -LiteralPath $installerPath) -or (Get-Item -LiteralPath $installerPath).Length -lt 1048576) {
        throw 'Downloaded OBS Studio installer appears incomplete.'
      }

      Assert-AuthenticExecutable -ExePath $installerPath -AllowedSubjects @('OBS Project', 'Hugh Bailey', 'Wizards of OBS')
      $proc = Start-Process -FilePath $installerPath -Wait -PassThru
      if ($null -ne $proc -and $proc.ExitCode -eq 0) {
        $downloadedAndLaunched = $true
        return 0
      }
      Write-Warning "OBS Studio installer exited with code $($proc.ExitCode)."
    } catch {
      Write-Warning "Direct OBS Studio download failed: $($_.Exception.Message)"
    }

    if (-not $downloadedAndLaunched) {
      $winget = Get-Command winget -ErrorAction SilentlyContinue
      if ($winget) {
        $proc = Start-Process -FilePath 'winget' -ArgumentList 'install -e --id OBSProject.OBSStudio --interactive --accept-package-agreements --accept-source-agreements' -Wait -PassThru
        if ($proc.ExitCode -eq 0) {
          return 0
        }
        Write-Warning "winget OBS Studio install exited with code $($proc.ExitCode)."
      }
    }

    return 1
  } finally {
    Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Invoke-VbCableInstall {
  if ($IsNativeArm64) {
    Write-Warning 'VB-Audio Virtual Cable kernel-mode driver (x64) is not supported on Windows ARM64.'
    return 1
  }

  $tmpDir = Join-Path $env:TEMP 'fv-vbcable-setup'
  $fallbackUrl = 'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack45.zip'

  try {
    if (Test-Path -LiteralPath $tmpDir) {
      Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

    $downloadUrl = $fallbackUrl
    try {
      $page = Invoke-WebRequest -Uri 'https://vb-audio.com/Cable/' -UseBasicParsing -TimeoutSec 20
      $match = [regex]::Match($page.Content, 'https://download\.vb-audio\.com/Download_CABLE/VBCABLE_Driver_Pack\d+\.zip')
      if ($match.Success) {
        $downloadUrl = $match.Value
      }
    } catch {
      $downloadUrl = $fallbackUrl
    }

    $zipPath = Join-Path $tmpDir 'vbcable.zip'
    Invoke-WebRequest -Uri $downloadUrl -OutFile $zipPath -UseBasicParsing -TimeoutSec 120

    if (-not (Test-Path -LiteralPath $zipPath) -or (Get-Item -LiteralPath $zipPath).Length -lt 102400) {
      throw 'Downloaded VB-Audio Virtual Cable archive appears incomplete.'
    }

    $extractDir = Join-Path $tmpDir 'extracted'
    Expand-Archive -LiteralPath $zipPath -DestinationPath $extractDir -Force

    $setupExe = Get-ChildItem -LiteralPath $extractDir -Filter 'VBCABLE_Setup_x64.exe' -Recurse -File | Select-Object -First 1
    if (-not $setupExe) {
      $setupExe = Get-ChildItem -LiteralPath $extractDir -Filter 'VBCABLE_Setup.exe' -Recurse -File | Select-Object -First 1
    }
    if (-not $setupExe) {
      throw 'VBCABLE_Setup_x64.exe was not found in the extracted archive.'
    }

    Assert-AuthenticExecutable -ExePath $setupExe.FullName -AllowedSubjects @('VB-AUDIO', 'VB-Audio', 'Vincent Burel')
    $proc = Start-Process -FilePath $setupExe.FullName -WorkingDirectory $setupExe.DirectoryName -Wait -PassThru
    if ($null -ne $proc -and $proc.ExitCode -eq 0) {
      return 0
    }
    Write-Warning "VB-Audio Virtual Cable installer exited with code $($proc.ExitCode)."
    return 1
  } catch {
    Write-Warning "VB-Audio Virtual Cable download/install failed: $($_.Exception.Message)"
    return 1
  } finally {
    Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

$exitCode = 1
if ($Target -eq 'obs') {
  $exitCode = Invoke-ObsInstall
} elseif ($Target -eq 'vbcable') {
  $exitCode = Invoke-VbCableInstall
}

exit $exitCode

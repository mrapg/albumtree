Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

[System.Windows.Forms.Application]::EnableVisualStyles()

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

function Get-NodeVersion {
  try {
    $v = (& node -v 2>$null)
    if ($v -match '^v(\d+)\.(\d+)') {
      return [Version]::new([int]$Matches[1], [int]$Matches[2], 0)
    }
  } catch {}
  return $null
}

function Read-EnvMap($path) {
  $map = @{}
  if (Test-Path $path) {
    foreach ($line in Get-Content $path) {
      if ($line -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') {
        $map[$Matches[1].Trim()] = $Matches[2].Trim()
      }
    }
  }
  return $map
}

function New-RandomHex($bytes = 32) {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $buf = New-Object byte[] $bytes
  $rng.GetBytes($buf)
  return ([System.BitConverter]::ToString($buf) -replace '-', '').ToLower()
}

$envFile = Join-Path $RootDir ".env.local"
$existingEnv = Read-EnvMap $envFile
$nodeVer = Get-NodeVersion
$nodeOk = ($null -ne $nodeVer) -and ($nodeVer -ge [Version]::new(22, 13, 0))
$hasDeps = Test-Path (Join-Path $RootDir "node_modules")
$hasBuild = Test-Path (Join-Path $RootDir ".next")

# Build native Windows Setup Dialog
$form = New-Object System.Windows.Forms.Form
$form.Text = "AlbumTree - Windows Installer & Launcher"
$form.Size = New-Object System.Drawing.Size(560, 470)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.BackColor = [System.Drawing.Color]::FromArgb(250, 249, 247)
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

$titleLbl = New-Object System.Windows.Forms.Label
$titleLbl.Text = "AlbumTree Setup for Windows"
$titleLbl.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
$titleLbl.Location = New-Object System.Drawing.Point(22, 18)
$titleLbl.Size = New-Object System.Drawing.Size(500, 28)
$form.Controls.Add($titleLbl)

$subLbl = New-Object System.Windows.Forms.Label
$subLbl.Text = "Install dependencies, connect your Google Photos account, and launch AlbumTree locally."
$subLbl.ForeColor = [System.Drawing.Color]::FromArgb(100, 95, 88)
$subLbl.Location = New-Object System.Drawing.Point(22, 48)
$subLbl.Size = New-Object System.Drawing.Size(500, 22)
$form.Controls.Add($subLbl)

$nodeStatus = New-Object System.Windows.Forms.Label
if ($nodeOk) {
  $nodeStatus.Text = "Runtime check: Node.js v$($nodeVer.Major).$($nodeVer.Minor) detected (Ready)"
  $nodeStatus.ForeColor = [System.Drawing.Color]::FromArgb(15, 118, 110)
} else {
  $nodeStatus.Text = "Runtime check: Node.js 22.13+ required (will install automatically via winget)"
  $nodeStatus.ForeColor = [System.Drawing.Color]::FromArgb(180, 83, 9)
}
$nodeStatus.Location = New-Object System.Drawing.Point(22, 80)
$nodeStatus.Size = New-Object System.Drawing.Size(500, 22)
$form.Controls.Add($nodeStatus)

$group = New-Object System.Windows.Forms.GroupBox
$group.Text = "Google Photos & AI Keys (optional now - can also be set inside the app)"
$group.Location = New-Object System.Drawing.Point(22, 112)
$group.Size = New-Object System.Drawing.Size(500, 200)
$form.Controls.Add($group)

$btnImportJson = New-Object System.Windows.Forms.Button
$btnImportJson.Text = "Import JSON"
$btnImportJson.Location = New-Object System.Drawing.Point(388, 18)
$btnImportJson.Size = New-Object System.Drawing.Size(96, 25)
$btnImportJson.Add_Click({
  $ofd = New-Object System.Windows.Forms.OpenFileDialog
  $ofd.Filter = "Google OAuth JSON (*.json)|*.json"
  $ofd.Title = "Select client_secret_*.json downloaded from Google Cloud Console"
  if ($ofd.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    try {
      $json = Get-Content $ofd.FileName -Raw | ConvertFrom-Json
      $creds = if ($json.web) { $json.web } else { $json.installed }
      if ($creds.client_id -and $creds.client_secret) {
        $txtClientId.Text = $creds.client_id
        $txtSecret.Text = $creds.client_secret
      } else {
        [System.Windows.Forms.MessageBox]::Show("Could not find client_id / client_secret in that file.", "Invalid JSON") | Out-Null
      }
    } catch {
      [System.Windows.Forms.MessageBox]::Show("Failed to parse JSON file.", "Error") | Out-Null
    }
  }
})
$group.Controls.Add($btnImportJson)

$lblId = New-Object System.Windows.Forms.Label
$lblId.Text = "Google OAuth Client ID:"
$lblId.Location = New-Object System.Drawing.Point(14, 28)
$lblId.Size = New-Object System.Drawing.Size(180, 20)
$group.Controls.Add($lblId)

$txtClientId = New-Object System.Windows.Forms.TextBox
$txtClientId.Location = New-Object System.Drawing.Point(14, 48)
$txtClientId.Size = New-Object System.Drawing.Size(470, 25)
$txtClientId.Text = $existingEnv["GOOGLE_CLIENT_ID"]
$group.Controls.Add($txtClientId)

$lblSecret = New-Object System.Windows.Forms.Label
$lblSecret.Text = "Google OAuth Client Secret:"
$lblSecret.Location = New-Object System.Drawing.Point(14, 80)
$lblSecret.Size = New-Object System.Drawing.Size(200, 20)
$group.Controls.Add($lblSecret)

$txtSecret = New-Object System.Windows.Forms.TextBox
$txtSecret.Location = New-Object System.Drawing.Point(14, 100)
$txtSecret.Size = New-Object System.Drawing.Size(470, 25)
$txtSecret.UseSystemPasswordChar = $true
$txtSecret.Text = $existingEnv["GOOGLE_CLIENT_SECRET"]
$group.Controls.Add($txtSecret)

$lblGemini = New-Object System.Windows.Forms.Label
$lblGemini.Text = "Gemini API Key (optional, for AI photo search & OCR):"
$lblGemini.Location = New-Object System.Drawing.Point(14, 132)
$lblGemini.Size = New-Object System.Drawing.Size(340, 20)
$group.Controls.Add($lblGemini)

$txtGemini = New-Object System.Windows.Forms.TextBox
$txtGemini.Location = New-Object System.Drawing.Point(14, 152)
$txtGemini.Size = New-Object System.Drawing.Size(470, 25)
$txtGemini.UseSystemPasswordChar = $true
$txtGemini.Text = $existingEnv["GEMINI_API_KEY"]
$group.Controls.Add($txtGemini)

$chkShortcut = New-Object System.Windows.Forms.CheckBox
$chkShortcut.Text = "Create an AlbumTree shortcut on my Desktop"
$chkShortcut.Location = New-Object System.Drawing.Point(22, 322)
$chkShortcut.Size = New-Object System.Drawing.Size(340, 24)
$chkShortcut.Checked = $true
$form.Controls.Add($chkShortcut)

$btnHelp = New-Object System.Windows.Forms.Button
$btnHelp.Text = "Google Setup Guide"
$btnHelp.Location = New-Object System.Drawing.Point(22, 368)
$btnHelp.Size = New-Object System.Drawing.Size(150, 36)
$btnHelp.Add_Click({
  [System.Windows.Forms.MessageBox]::Show(
    "To connect Google Photos:`n`n" +
    "1. Open https://console.cloud.google.com/ and create a project.`n" +
    "2. Enable 'Photos Library API'.`n" +
    "3. Configure OAuth Consent Screen and add your email under Test Users.`n" +
    "4. Create Credentials -> OAuth Client ID -> Web application.`n" +
    "5. Add Authorized Redirect URI:`n   http://localhost:3000/api/auth/google/callback`n`n" +
    "Paste the Client ID and Client Secret here, then click Install & Launch!",
    "Google Photos OAuth Setup",
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Information
  ) | Out-Null
})
$form.Controls.Add($btnHelp)

$btnCancel = New-Object System.Windows.Forms.Button
$btnCancel.Text = "Cancel"
$btnCancel.Location = New-Object System.Drawing.Point(270, 368)
$btnCancel.Size = New-Object System.Drawing.Size(95, 36)
$btnCancel.Add_Click({ $form.DialogResult = [System.Windows.Forms.DialogResult]::Cancel; $form.Close() })
$form.Controls.Add($btnCancel)

$btnInstall = New-Object System.Windows.Forms.Button
if ($hasDeps -and $hasBuild) {
  $btnInstall.Text = "Launch AlbumTree"
} else {
  $btnInstall.Text = "Install & Launch"
}
$btnInstall.BackColor = [System.Drawing.Color]::FromArgb(15, 118, 110)
$btnInstall.ForeColor = [System.Drawing.Color]::White
$btnInstall.FlatStyle = "Flat"
$btnInstall.Location = New-Object System.Drawing.Point(375, 368)
$btnInstall.Size = New-Object System.Drawing.Size(147, 36)
$btnInstall.Add_Click({ $form.DialogResult = [System.Windows.Forms.DialogResult]::OK; $form.Close() })
$form.Controls.Add($btnInstall)

$form.AcceptButton = $btnInstall
$result = $form.ShowDialog()

if ($result -ne [System.Windows.Forms.DialogResult]::OK) {
  exit 0
}

# Step 1: Ensure Node.js 22+ is installed
if (-not $nodeOk) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "Installing Node.js LTS via winget..." -ForegroundColor Cyan
    & winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    $nodeVer = Get-NodeVersion
    if (($null -eq $nodeVer) -or ($nodeVer -lt [Version]::new(22, 13, 0))) {
      [System.Windows.Forms.MessageBox]::Show(
        "Node.js 22+ was installed. Please close this window and double-click AlbumTree.bat again so the new PATH takes effect.",
        "Restart Required",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Information
      ) | Out-Null
      exit 0
    }
  } else {
    Start-Process "https://nodejs.org/"
    [System.Windows.Forms.MessageBox]::Show(
      "Please install Node.js 22 LTS from nodejs.org (opened in your browser), then double-click AlbumTree.bat again.",
      "Node.js 22+ Required",
      [System.Windows.Forms.MessageBoxButtons]::OK,
      [System.Windows.Forms.MessageBoxIcon]::Warning
    ) | Out-Null
    exit 1
  }
}

# Step 2: Save .env.local
$appSecret = $existingEnv["APP_SECRET"]
if (-not $appSecret -or $appSecret -eq "change-me-to-a-long-random-secret") {
  $appSecret = New-RandomHex 32
}

$clientId = $txtClientId.Text.Trim()
$clientSecret = $txtSecret.Text.Trim()
$geminiKey = $txtGemini.Text.Trim()

$envLines = @(
  "APP_URL=http://localhost:3000"
  "APP_SECRET=$appSecret"
  "DATA_DIR=./data"
  "STORAGE_MODE=auto"
  "GOOGLE_CLIENT_ID=$clientId"
  "GOOGLE_CLIENT_SECRET=$clientSecret"
  "GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback"
  "GEMINI_API_KEY=$geminiKey"
  "GEMINI_VISION_MODEL=gemini-2.5-flash"
  "GEMINI_EMBEDDING_MODEL=text-embedding-004"
)
Set-Content -Path $envFile -Value $envLines -Encoding UTF8

# Step 3: Optional Desktop Shortcut
if ($chkShortcut.Checked) {
  try {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut((Join-Path $desktop "AlbumTree.lnk"))
    $sc.TargetPath = Join-Path $RootDir "AlbumTree.bat"
    $sc.WorkingDirectory = $RootDir
    $sc.Description = "Launch AlbumTree Google Photos Wrapper"
    $sc.Save()
  } catch {}
}

# Step 4: Install & Build if needed
if (-not (Test-Path (Join-Path $RootDir "node_modules"))) {
  Write-Host "Installing AlbumTree dependencies (first run only)..." -ForegroundColor Cyan
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) { exit 1 }
}

if (-not (Test-Path (Join-Path $RootDir ".next"))) {
  Write-Host "Building AlbumTree..." -ForegroundColor Cyan
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { exit 1 }
}

# Step 5: Start server if not already running on port 3000
$alreadyUp = $false
try {
  $null = Invoke-RestMethod "http://127.0.0.1:3000/api/status" -TimeoutSec 2
  $alreadyUp = $true
} catch {}

if (-not $alreadyUp) {
  Write-Host "Starting AlbumTree server on http://localhost:3000 ..." -ForegroundColor Cyan
  Start-Process -FilePath "cmd.exe" -ArgumentList "/c title AlbumTree Server (Keep open while using) && npm run start" -WorkingDirectory $RootDir -WindowStyle Minimized
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
      $status = Invoke-RestMethod "http://127.0.0.1:3000/api/status" -TimeoutSec 2
      break
    } catch {}
  }
}

# Step 6: Open browser — straight to Google login if configured & not yet connected
try {
  $status = Invoke-RestMethod "http://127.0.0.1:3000/api/status" -TimeoutSec 3
  if ($status.googleConfigured -and -not $status.googleConnected) {
    Start-Process "http://localhost:3000/api/auth/google"
  } else {
    Start-Process "http://localhost:3000"
  }
} catch {
  Start-Process "http://localhost:3000"
}

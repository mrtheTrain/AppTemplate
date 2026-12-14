<#
.SYNOPSIS
    One-command launcher to create a new Firebase web app from your GitHub template,
    log into Firebase, provision the Firebase project, build the starter app, and deploy it live.

.EXAMPLE
    .\new-firebase-app.ps1
.EXAMPLE
    .\new-firebase-app.ps1 -TemplateRepo "your-username/firebase-app-template" -TargetRoot "C:\Source"
.EXAMPLE
    .\new-firebase-app.ps1 -DryRun
#>
[CmdletBinding()]
param(
    [string]$TemplateRepo = "",
    [string]$TargetRoot = (Get-Location).Path,
    [switch]$SkipGitPush,
    [switch]$OpenBrowser,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Write-Step([string]$Message) {
    Write-Host "`n==> $Message" -ForegroundColor Cyan
}

function Require-Command([string]$Name, [string]$InstallHint) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Write-Host "`nMissing required tool: $Name" -ForegroundColor Red
        Write-Host "Install hint: $InstallHint`n" -ForegroundColor Yellow
        exit 1
    }
}

function ConvertTo-Slug([string]$Text) {
    $s = $Text.ToLower().Trim()
    $s = [regex]::Replace($s, '[^a-z0-9-]+', '-')
    $s = $s.Trim('-')
    $s = [regex]::Replace($s, '-{2,}', '-')
    return $s
}

function Test-FirebaseProjectId([string]$Id) {
    return $Id -match '^[a-z][a-z0-9-]{4,28}[a-z0-9]$'
}

Write-Host "`n==============================================" -ForegroundColor DarkYellow
Write-Host "  New Firebase App Launcher" -ForegroundColor Yellow
Write-Host "==============================================" -ForegroundColor DarkYellow
if ($DryRun) {
    Write-Host "  [DRY-RUN MODE] No repos, projects, or deployments will be created." -ForegroundColor Magenta
}

# 1. Check required CLIs
Write-Step "Checking prerequisites (git, gh, node, pnpm, firebase)"
Require-Command "git" "https://git-scm.com/download/win"
Require-Command "gh" "winget install --id GitHub.cli"
Require-Command "node" "https://nodejs.org/"
Require-Command "pnpm" "corepack enable; corepack prepare pnpm@latest --activate"
Require-Command "firebase" "npm install -g firebase-tools"

# 2. Authenticate GitHub CLI & Firebase CLI
Write-Step "Checking GitHub CLI authentication"
if (-not $DryRun) {
    & gh auth status *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "GitHub CLI is not logged in. Starting `gh auth login`..." -ForegroundColor Yellow
        & gh auth login
        if ($LASTEXITCODE -ne 0) { throw "GitHub authentication failed." }
    } else {
        Write-Host "GitHub CLI is authenticated." -ForegroundColor Green
    }
}

Write-Step "Checking Firebase CLI authentication"
if (-not $DryRun) {
    $fbLogin = (& firebase login:list 2>&1) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $fbLogin -match "No authorized accounts") {
        Write-Host "Firebase CLI is not logged in. Starting `firebase login`..." -ForegroundColor Yellow
        & firebase login
        if ($LASTEXITCODE -ne 0) { throw "Firebase authentication failed." }
    } else {
        Write-Host "Firebase CLI is authenticated." -ForegroundColor Green
    }
}

# 3. Resolve & remember GitHub Template Repo
$configPath = Join-Path $HOME ".firebase-app-launcher.json"
if (-not $TemplateRepo -and (Test-Path $configPath)) {
    try {
        $saved = Get-Content $configPath -Raw | ConvertFrom-Json
        if ($saved.templateRepo) { $TemplateRepo = $saved.templateRepo }
    } catch {}
}

if (-not $TemplateRepo) {
    $ghUser = ""
    if (-not $DryRun) {
        $ghUser = (& gh api user --jq ".login" 2>$null).Trim()
    }
    $suggestedTemplate = if ($ghUser) { "$ghUser/firebase-app-template" } else { "your-username/firebase-app-template" }
    $inputTemplate = Read-Host "`nGitHub template repo (owner/repo) [$suggestedTemplate]"
    $TemplateRepo = if ([string]::IsNullOrWhiteSpace($inputTemplate)) { $suggestedTemplate } else { $inputTemplate.Trim() }

    if (-not $DryRun) {
        @{ templateRepo = $TemplateRepo } | ConvertTo-Json | Set-Content -Path $configPath -Encoding UTF8
        Write-Host "Saved default template repo to $configPath" -ForegroundColor DarkGray
    }
} else {
    Write-Host "`nUsing template repo: $TemplateRepo" -ForegroundColor DarkGray
}

# 4. Ask project questions once up front
Write-Host ""
$appName = ""
while ([string]::IsNullOrWhiteSpace($appName)) {
    $appName = (Read-Host "App display name (e.g. Pantry Ledger)").Trim()
}

$defaultSlug = ConvertTo-Slug $appName
$slugInput = Read-Host "GitHub repo & folder name [$defaultSlug]"
$appSlug = if ([string]::IsNullOrWhiteSpace($slugInput)) { $defaultSlug } else { ConvertTo-Slug $slugInput }

$visInput = Read-Host "GitHub repo visibility (private/public) [private]"
$visibility = if ($visInput.Trim().ToLower() -eq "public") { "public" } else { "private" }

$projectId = ""
while (-not (Test-FirebaseProjectId $projectId)) {
    $defaultProjectId = if ($appSlug.Length -ge 6 -and $appSlug.Length -le 30) { $appSlug } else { ("$appSlug-app").Substring(0, [Math]::Min(30, ("$appSlug-app").Length)) }
    $idInput = Read-Host "Firebase Project ID (6-30 lowercase letters/numbers/hyphens) [$defaultProjectId]"
    $candidate = if ([string]::IsNullOrWhiteSpace($idInput)) { $defaultProjectId } else { $idInput.Trim().ToLower() }
    if (Test-FirebaseProjectId $candidate) {
        $projectId = $candidate
    } else {
        Write-Host "  Invalid Firebase Project ID. Must start with a letter, end with a letter/number, and be 6-30 chars." -ForegroundColor Yellow
    }
}

$fsInput = Read-Host "Create default Firestore database automatically? (y/N) [N]"
$createFirestore = ($fsInput.Trim().ToLower() -eq "y")

$targetDir = Join-Path $TargetRoot $appSlug
if ((Test-Path $targetDir) -and -not $DryRun) {
    throw "Target directory already exists: $targetDir"
}

# 5. Create new GitHub repo from template and clone it
Write-Step "Creating GitHub repo '$appSlug' from '$TemplateRepo' into $targetDir"
if ($DryRun) {
    Write-Host "  [dry-run] gh repo create $appSlug --template $TemplateRepo --$visibility --clone"
} else {
    Push-Location $TargetRoot
    try {
        & gh repo create $appSlug --template $TemplateRepo "--$visibility" --clone
        if ($LASTEXITCODE -ne 0) { throw "Failed to create repository from template." }
    } finally {
        Pop-Location
    }
}

# 6. Install dependencies, provision Firebase, build, and deploy
Write-Step "Installing dependencies with pnpm"
if ($DryRun) {
    Write-Host "  [dry-run] cd $targetDir && pnpm install"
} else {
    Push-Location $targetDir
    try {
        & pnpm install
        if ($LASTEXITCODE -ne 0) { throw "pnpm install failed." }

        Write-Step "Provisioning Firebase project, building, and deploying starter page"
        $setupArgs = @(
            "scripts/setup.mjs",
            "--name", $appName,
            "--slug", $appSlug,
            "--project-id", $projectId,
            "--yes",
            "--deploy"
        )
        if ($createFirestore) {
            $setupArgs += "--create-firestore"
        }

        & node @setupArgs
        if ($LASTEXITCODE -ne 0) { throw "Firebase setup/deploy failed." }

        # 7. Commit and push personalized starter files to GitHub
        if (-not $SkipGitPush) {
            Write-Step "Committing and pushing initialized project to GitHub"
            & git add .
            & git commit -m "Bootstrap $appName ($projectId)"
            if ($LASTEXITCODE -eq 0) {
                & git push
            }
        }
    } finally {
        Pop-Location
    }
}

$liveUrl = "https://$projectId.web.app"
Write-Host "`n==============================================" -ForegroundColor Green
Write-Host "  ALL DONE! '$appName' is live!" -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Green
Write-Host "  Local Folder: $targetDir"
Write-Host "  Live Page:    $liveUrl"
Write-Host "  Console:      https://console.firebase.google.com/project/$projectId/overview`n"

if ($OpenBrowser -and -not $DryRun) {
    Start-Process $liveUrl
}

#Requires -Version 5.1
# Deliberately NOT [CmdletBinding()], and no [Parameter()] attribute on any
# parameter below: either one makes this an *advanced* script, whose binder
# treats a leading "-" on any token (e.g. the "--all" a user is told on
# screen to pass to purge) as an attempt to match a declared parameter name
# and hard-errors when nothing matches. As a plain script, an unmatched
# dash-token just falls through to $args untouched, while $Command and
# $Argument still bind positionally (by declaration order) and -Bind /
# -BootBudget / -ShellBudget still bind by name -- both verified empirically
# against this exact param block, see task-6-report.md.
param(
  [string]$Command = 'help',
  [string]$Argument,
  [string]$Bind,
  [int]$BootBudget,
  [int]$ShellBudget
)

# A basic script/function's binder tries named matching FIRST for any token
# starting with "-": if nothing matches, it drops straight into $args and is
# skipped for positional purposes entirely -- it does not fall through to
# fill $Argument. So "purge --all" (verified empirically) binds $Command to
# 'purge' but leaves $Argument empty and stashes '--all' in $args alone.
# Recover it here, same as sim's own "${2:-}" would. `up` takes several, in any
# order, so it reads the whole list.
$Rest = @(@($Argument) + @($args) | Where-Object { $_ })
if (-not $Argument -and $args.Count -gt 0) { $Argument = [string]$args[0] }

# Mirrors sim's `cmd=${1:-help}`: an explicitly empty first argument -- a
# wrapper passing "$cmd" with $cmd unset -- is the help path there, not an
# unknown command, and the two launchers must exit the same way for it.
if (-not $Command) { $Command = 'help' }

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

# Podman is what ./sim supports. Ignoring the variable would run another engine
# than the one asked for.
if ($env:SIM_ENGINE -and $env:SIM_ENGINE -cne 'docker') {
  Write-Host "sim.ps1 runs on Docker only, not: $($env:SIM_ENGINE). For Podman, use ./sim on macOS or Linux."
  exit 1
}

$COMMANDS = @('up', 'open', 'down', 'update', 'purge', 'doctor', 'reset', 'logs', 'ssh', 'status', 'grade', 'help')

# The port of the last `up` counts until another one is given.
$PORT = $env:SIM_PORT
if (-not $PORT -and (Test-Path -LiteralPath '.sim/port')) { $PORT = (Get-Content -LiteralPath '.sim/port' -Raw) -replace '[^0-9]' }
if (-not $PORT) { $PORT = '8080' }
$UI = "http://localhost:$PORT"
$LOG = Join-Path (Join-Path $PSScriptRoot '.sim') 'last-run.log'
$USAGE = 'usage: .\sim.ps1 {up [exam] [--build] [--verbose]|open|down|update|reset|purge [--all]|doctor|logs [service]|ssh [instance]|status|grade}'

# Mirrors json_field() in sim: a missing key yields '' rather than throwing.
function Get-Field($Object, [string]$Name) {
  if ($null -eq $Object) { return '' }
  $prop = $Object.PSObject.Properties[$Name]
  if ($null -eq $prop -or $null -eq $prop.Value) { return '' }
  return [string]$prop.Value
}

# curl -fsS --max-time 5 "$UI/api/boot", returning $null instead of failing.
function Get-Json([string]$Path, [int]$TimeoutSec = 5) {
  try {
    return Invoke-RestMethod -Uri "$UI$Path" -TimeoutSec $TimeoutSec -ErrorAction Stop
  } catch {
    return $null
  }
}

# $ErrorActionPreference does not catch a native binary's exit code -- that's
# what the explicit check below is for. This is a *basic* function (no
# param() block at all, so no [CmdletBinding()] and no [Parameter()]
# attribute anywhere) on purpose: an advanced function's parameter binder
# prefix-matches dashed tokens against its own declared parameters before
# they ever reach docker -- "-d" would bind to a same-named/prefixed
# parameter instead of passing through, "-v" would bind to the built-in
# -Verbose switch and silently vanish. Using the automatic $args variable
# means nothing passed here is ever a parameter-binding candidate; it all
# reaches docker byte for byte. Reserved for callers that must abort on
# failure (up, purge) -- see the dispatch tail for the down/ssh/status/grade
# pass-through commands, which call docker directly and propagate its exit
# code instead of throwing.
function Invoke-Docker {
  & docker @args
  if ($LASTEXITCODE -ne 0) {
    throw "docker $($args -join ' ') exited $LASTEXITCODE"
  }
}

# Two 5.1-only failure modes converge on the same fix, so both use this:
#   1. doctor must degrade gracefully, never crash, when docker isn't even
#      on PATH -- that's the single most likely reason someone runs it.
#   2. On Windows PowerShell 5.1, a native command that writes to stderr
#      WHILE stderr is redirected (exactly what "2>$null" does) raises a
#      terminating NativeCommandError under $ErrorActionPreference = 'Stop'.
#      purge's project-name lookup, label read, and volume removal all
#      redirect stderr for a command that can legitimately fail (an in-use
#      volume's "docker volume rm" ALWAYS writes to stderr) -- without this,
#      5.1 would abort mid-loop instead of printing the friendly "still in
#      use?" message and moving on to the next volume, the way sim does.
# In both cases 2>$null cannot suppress the error itself (case 1: no child
# process ever existed to redirect; case 2: the redirection is what
# triggers it), so it has to be caught. Basic function, same reasoning as
# Invoke-Docker: no param() block, so dashed probe args (--format, -v, -f,
# -q) are never parameter-binding candidates.
function Invoke-DockerSafe {
  try {
    & docker @args 2>$null
  } catch {
    $global:LASTEXITCODE = 1
  }
}

# Same trap as Invoke-DockerSafe, same fix, for git instead of docker: a
# missing `git` (GitHub Desktop's bundled copy never lands on PATH; a ZIP
# download has no git at all) raises a *terminating* CommandNotFoundException
# under $ErrorActionPreference = 'Stop' that 2>$null cannot suppress -- there
# is no process yet to redirect. On Windows PowerShell 5.1, `git rev-parse`
# outside a work tree hits the same NativeCommandError trap: it writes to
# stderr while stderr is redirected. Repair-LineEndings and Invoke-Doctor's
# line-endings check both depend on "git missing or outside a work tree"
# failing safely (non-zero exit, no throw) to keep their documented "no-op
# outside a git work tree" contract instead of aborting `up`/`doctor` on
# their very first line.
function Invoke-GitSafe {
  try {
    & git @args 2>$null
  } catch {
    $global:LASTEXITCODE = 1
  }
}

function Set-Env([string]$Name, $Value) {
  # Assigning $null to $env:X, or passing it to .NET, leaves an empty variable in
  # some versions and none in others.
  if ($null -eq $Value) { Remove-Item -LiteralPath "Env:$Name" -ErrorAction SilentlyContinue }
  else { [Environment]::SetEnvironmentVariable($Name, [string]$Value, 'Process') }
}

function Get-Budget([int]$Param, [string]$EnvName, [int]$Default) {
  if ($Param -gt 0) { return $Param }
  $fromEnv = [Environment]::GetEnvironmentVariable($EnvName, 'Process')
  if ($fromEnv) { return [int]$fromEnv }
  return $Default
}

# Shared by Repair-LineEndings and Invoke-Doctor so both agree on what "has
# CRLF" means: a lone CR (mid-line, or as a file's final byte) is not
# something the collapse loop below rewrites, so a predicate that only checks
# "does byte 13 appear anywhere" would make doctor report N script(s) have
# CRLF on the same tree the repair just reported 0 script(s) for.
function Test-HasCrlfPair([byte[]]$Bytes) {
  for ($i = 0; $i -lt $Bytes.Length - 1; $i++) {
    if ($Bytes[$i] -eq 13 -and $Bytes[$i + 1] -eq 10) { return $true }
  }
  return $false
}

# Mirrors normalize_line_endings() in sim -- see the long comment there for why
# a Windows clone keeps CRLF forever and what it breaks. Byte-level CRLF -> LF
# rather than Get-Content/Set-Content: Set-Content re-encodes on write and
# would put the CRLFs straight back on Windows, and would add a BOM under 5.1.
function Repair-LineEndings {
  $null = Invoke-GitSafe rev-parse --is-inside-work-tree
  if ($LASTEXITCODE -ne 0) { return 0 }

  $listed = Invoke-GitSafe ls-files -- 'sim' '*.sh' 'images/k8s-env/preload.txt'
  if ($LASTEXITCODE -ne 0 -or -not $listed) { return 0 }

  $fixed = 0
  foreach ($rel in $listed) {
    if (-not (Test-Path -LiteralPath $rel)) { continue }
    # Resolve once, up front, and read/write that same absolute path.
    # [System.IO.File]::ReadAllBytes/WriteAllBytes resolve a relative path
    # against [Environment]::CurrentDirectory, which Set-Location
    # $PSScriptRoot (above) does NOT update -- so on a real Windows
    # PowerShell that started elsewhere and cd'd into the repo, Test-Path
    # (which DOES follow Set-Location) passes here while a bare
    # ReadAllBytes($rel) throws MethodInvocationException: "Could not find
    # file". Reproduced empirically: Test-Path -LiteralPath "sim" = True,
    # ReadAllBytes("sim") THREW "Could not find file
    # '<CurrentDirectory>\sim'". Resolve-Path follows Set-Location like
    # Test-Path does, so resolving first keeps every byte-level call below
    # looking at the file the guard above just confirmed exists.
    $full = (Resolve-Path -LiteralPath $rel).Path
    $bytes = [System.IO.File]::ReadAllBytes($full)
    if (-not (Test-HasCrlfPair $bytes)) { continue }
    $out = New-Object System.Collections.Generic.List[byte]
    for ($i = 0; $i -lt $bytes.Length; $i++) {
      if ($bytes[$i] -eq 13 -and $i + 1 -lt $bytes.Length -and $bytes[$i + 1] -eq 10) { continue }
      $out.Add($bytes[$i])
    }
    # Belt-and-suspenders against Test-HasCrlfPair and this loop ever
    # disagreeing again: only write, and only count as fixed, if the byte
    # count actually shrank.
    if ($out.Count -eq $bytes.Length) { continue }
    [System.IO.File]::WriteAllBytes($full, $out.ToArray())
    $fixed++
  }
  return $fixed
}

# -------------------------------------------------------------------- screen
#
# `up` shows one line per step and keeps the output of docker in $LOG. A step
# that fails shows the end of that file. $env:SIM_VERBOSE = 1, or --verbose,
# prints everything instead. ASCII only: 5.1 reads this file in the machine's
# own code page, and its console may not have anything else.
$Tty = $false
try { $Tty = -not [Console]::IsOutputRedirected } catch { $Tty = $false }
$VerboseSteps = ($env:SIM_VERBOSE -eq '1')

function Get-SimVersion {
  $line = Select-String -Path 'deploy/helm/kubestronaut-sim/Chart.yaml' -Pattern '^appVersion:\s*"?([^"\s]+)' | Select-Object -First 1
  if ($line) { return $line.Matches[0].Groups[1].Value }
  return ''
}
function Format-Duration([double]$Seconds) {
  $s = [int][math]::Floor($Seconds)
  if ($s -lt 60) { return "${s}s" }
  return '{0}m {1}s' -f [int][math]::Floor($s / 60), ($s % 60)
}
# One less than the window: a line that wraps cannot be redrawn.
function Get-Width {
  $width = 0
  try { $width = [Console]::WindowWidth - 1 } catch { $width = 0 }
  if ($width -lt 20) { return 79 }
  return [math]::Min($width, 100)
}
function Clear-Line { if ($Tty) { Write-Host -NoNewline ("`r" + (' ' * (Get-Width)) + "`r") } }
# The line of the step in progress. Only a terminal can redraw one.
function Show-Working([string]$Text, [double]$Seconds) {
  if (-not $Tty) { return }
  $width = Get-Width
  $end = "... $(Format-Duration $Seconds)"
  $line = "  $Text"
  if ($line.Length + $end.Length -gt $width) { $line = $line.Substring(0, [math]::Max(0, $width - $end.Length)) }
  Write-Host -NoNewline ("`r" + ($line + $end).PadRight($width))
}
function Write-Mark([string]$Mark, [string]$Color) {
  if ($Tty -and -not $env:NO_COLOR) { Write-Host -NoNewline "  $Mark" -ForegroundColor $Color }
  else { Write-Host -NoNewline "  $Mark" }
}
function Show-Done([string]$Text, [double]$Seconds) {
  Clear-Line
  Write-Mark 'ok' 'Green'
  if ($Seconds -ge 1) { Write-Host " $Text ($(Format-Duration $Seconds))" } else { Write-Host " $Text" }
}
function Show-Failed([string]$Text) { Clear-Line; Write-Mark '!!' 'Red'; Write-Host " $Text" }
function Add-Log([string]$Text) { [System.IO.File]::AppendAllText($LOG, $Text) }
function Clear-Log { [System.IO.File]::WriteAllText($LOG, '') }

# What to do about the failures people really hit, from the words docker uses.
function Show-Advice {
  $text = [System.IO.File]::ReadAllText($LOG)
  if ($text -match 'port is already allocated|address already in use|ports are not available') {
    Write-Host 'Another program is using a port the simulator needs.'
    Write-Host 'Stop it, or move the exam page to another port:  $env:SIM_PORT=8090; .\sim.ps1 up'
  } elseif ($text -match 'no space left on device') {
    Write-Host 'Docker has run out of disk space. See what uses it with:  docker system df'
  } elseif ($text -match 'toomanyrequests|too many requests|rate limit') {
    Write-Host "Docker Hub limits downloads without an account. Run 'docker login', or try again later."
  } elseif ($text -match 'cannot connect to the docker daemon|is the docker daemon running|error during connect') {
    Write-Host 'Docker stopped answering. Start it again, then run .\sim.ps1 up.'
  } elseif ($text -match 'no such host|timeout|timed out|connection refused|network is unreachable|TLS handshake') {
    Write-Host 'This looks like a network problem. Check the connection and run .\sim.ps1 up again:'
    Write-Host 'what was already downloaded is kept.'
  }
}
function Stop-WithLog {
  if (-not $VerboseSteps) {
    Write-Host ''
    # The lines that say what went wrong, or the last ones when none does.
    $all = @(Get-Content -LiteralPath $LOG | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    $lines = @($all | Where-Object { $_ -match 'error|failed|denied|no space|429' } | Select-Object -Last 4)
    if ($lines.Count -eq 0) { $lines = @($all | Select-Object -Last 12) }
    foreach ($line in $lines) { Write-Host ('    ' + $(if ($line.Length -gt 240) { $line.Substring(0, 240) } else { $line })) }
  }
  Write-Host ''
  Show-Advice
  Write-Host "Everything docker printed is in $LOG"
  exit 1
}

# What a running program has added to its output file since the last look.
function Read-New([string]$Path, [hashtable]$At) {
  $file = [System.IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
  try {
    $null = $file.Seek([int64]$At[$Path], 'Begin')
    $text = (New-Object System.IO.StreamReader($file)).ReadToEnd()
    $At[$Path] = $file.Position
    return $text
  } finally { $file.Dispose() }
}

# Runs docker as one step and returns whether it worked. Start-Process, and not
# a job or a redirection: 5.1 turns a redirected stderr into an error, and
# docker writes its progress there. No argument here holds a space, so joining
# them the way Start-Process does is safe.
function Invoke-Step([string]$Doing, [string]$Finished, [string[]]$Docker, [scriptblock]$Note) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  Add-Log "`n$ docker $($Docker -join ' ')`n"
  if (-not $Tty -or $VerboseSteps) { Write-Host "  $Doing..." }
  $out = [System.IO.Path]::GetTempFileName()
  $err = [System.IO.Path]::GetTempFileName()
  try {
    $at = @{}
    $p = Start-Process -FilePath 'docker' -ArgumentList $Docker -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    # Without this, 5.1 forgets the exit code of a process that has ended.
    $null = $p.Handle
    try {
      while (-not $p.WaitForExit(1000)) {
        if ($VerboseSteps) { foreach ($f in $out, $err) { Write-Host -NoNewline (Read-New $f $at) }; continue }
        $more = ''
        if ($Note -and $Tty) { $more = ', ' + (& $Note) }
        Show-Working "$Doing$more" $sw.Elapsed.TotalSeconds
      }
      $p.WaitForExit()
    } finally {
      if (-not $p.HasExited) { try { $p.Kill() } catch { $null = $_ } }
    }
    if ($VerboseSteps) { foreach ($f in $out, $err) { Write-Host -NoNewline (Read-New $f $at) } }
    Add-Log ([System.IO.File]::ReadAllText($out))
    Add-Log ([System.IO.File]::ReadAllText($err))
    if ($p.ExitCode -ne 0) { return $false }
  } finally {
    Remove-Item -LiteralPath $out, $err -Force -ErrorAction SilentlyContinue
  }
  Show-Done $Finished $sw.Elapsed.TotalSeconds
  return $true
}

# ------------------------------------------------------------------------ up
$IMAGES = @('k8s-env', 'instance', 'desktop', 'docs-proxy', 'conductor', 'facilitator')
$IMAGE_SOURCES = @('images/k8s-env', 'images/instance', 'images/desktop', 'proxy', 'conductor', 'facilitator', 'ui', '.dockerignore')

function Get-ImageRefs {
  foreach ($i in $IMAGES) { "cjoga/kubestronaut-sim-${i}:$env:SIM_VERSION" }
  'registry:2'
}
function Get-ImagesHere {
  $refs = @(Get-ImageRefs)
  return @(Invoke-DockerSafe image inspect --format '{{.Id}}' @refs | Where-Object { $_ }).Count
}

# Published images belong to the release this checkout is on. Files changed since
# then are only in images built here.
function Test-SourcesChanged([string]$Version) {
  # Its own .git: a copy from a ZIP file may lie inside another repository.
  if (-not (Test-Path -LiteralPath '.git') -or -not (Get-Command git -ErrorAction SilentlyContinue)) { return $false }
  $tag = "refs/tags/$Version"
  $null = Invoke-GitSafe rev-parse -q --verify $tag
  if ($LASTEXITCODE -ne 0) {
    # A shallow clone has no tags. Ask for this one, without a question and
    # without waiting for a connection that has stalled.
    $before = @{}
    foreach ($name in 'GIT_TERMINAL_PROMPT', 'GCM_INTERACTIVE', 'GIT_SSH_COMMAND') { $before[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
    Set-Env 'GIT_TERMINAL_PROMPT' '0'
    Set-Env 'GCM_INTERACTIVE' 'never'
    try {
      if (-not $env:GIT_SSH_COMMAND -and -not $env:GIT_SSH -and -not (Invoke-GitSafe config core.sshCommand)) {
        Set-Env 'GIT_SSH_COMMAND' 'ssh -o BatchMode=yes -o ConnectTimeout=10'
      }
      $null = Invoke-GitSafe -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=20 fetch --quiet --no-tags origin "${tag}:$tag"
    } finally {
      foreach ($name in @($before.Keys)) { Set-Env $name $before[$name] }
    }
    $null = Invoke-GitSafe rev-parse -q --verify $tag
    if ($LASTEXITCODE -ne 0) { return $true }
  }
  # Quoted: PowerShell keeps a bare -- for itself when it calls a function.
  $null = Invoke-GitSafe diff --quiet $Version '--' @IMAGE_SOURCES
  if ($LASTEXITCODE -ne 0) { return $true }
  return [bool](Invoke-GitSafe ls-files --others --exclude-standard '--' @IMAGE_SOURCES)
}

function Invoke-ImageBuild {
  Set-Env 'SIM_VERSION' 'local'
  if (-not (Invoke-Step 'Building the images' 'Images built' @('compose', 'build'))) {
    Show-Failed 'The images could not be built'
    Stop-WithLog
  }
}

function Get-Images([string]$Version, [bool]$Build) {
  if ($Build) { Invoke-ImageBuild; return }
  if (Test-SourcesChanged $Version) {
    Write-Host '  This copy has changes to the images, so they are built here.'
    Invoke-ImageBuild
    return
  }
  Set-Env 'SIM_VERSION' $Version
  $total = $IMAGES.Count + 1
  if ((Get-ImagesHere) -eq $total) { return }
  Clear-Log
  $note = { "$(Get-ImagesHere) of $($IMAGES.Count + 1) images" }
  if (Invoke-Step "Downloading $Version, a few GB the first time" "Images for $Version downloaded" @('compose', 'pull') $note) { return }
  if ([System.IO.File]::ReadAllText($LOG) -match 'manifest unknown|manifest for .* not found|cjoga/[^ ]*: not found') {
    Show-Failed "The images for $Version are not published yet"
    Write-Host '  Building them here instead.'
    Invoke-ImageBuild
    return
  }
  Show-Failed 'The images could not be downloaded'
  Stop-WithLog
}

function Test-PortBusy([int]$Port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try { $client.Connect('127.0.0.1', $Port); return $true } catch { return $false } finally { $client.Close() }
}
function Assert-Ports {
  if (Invoke-DockerSafe compose ps -q --status running) { return }
  foreach ($p in @($PORT, 8081, 8443, 30080, 30081, 30082)) {
    if (-not (Test-PortBusy $p)) { continue }
    $owner = ''
    if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) {
      try {
        $id = @(Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop)[0].OwningProcess
        $owner = ' by ' + (Get-Process -Id $id -ErrorAction Stop).ProcessName
      } catch { $owner = '' }
    }
    Show-Failed "Port $p is already in use$owner"
    Write-Host ''
    if ("$p" -eq "$PORT") {
      Write-Host 'Stop that program, or move the exam page to another port:  $env:SIM_PORT=8090; .\sim.ps1 up'
    } else {
      Write-Host 'The simulator needs it for the exercises. Stop that program, then run .\sim.ps1 up again.'
    }
    exit 1
  }
}

# A docker daemon that is starting, or stuck, accepts a call and never answers.
function Get-DockerMemory {
  $out = [System.IO.Path]::GetTempFileName()
  $err = [System.IO.Path]::GetTempFileName()
  try {
    $p = Start-Process -FilePath 'docker' -ArgumentList @('info', '--format', '{{.MemTotal}}') `
      -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    if (-not $p.WaitForExit(20000)) { try { $p.Kill() } catch { $null = $_ }; return 0 }
    $p.WaitForExit()
    Add-Log ([System.IO.File]::ReadAllText($err))
    $text = [System.IO.File]::ReadAllText($out).Trim()
    if ($text -match '^\d+$') { return [int64]$text }
    return 0
  } finally {
    Remove-Item -LiteralPath $out, $err -Force -ErrorAction SilentlyContinue
  }
}

# `ckad` is enough to say ckad-mock-01.
function Find-Exam([string]$Name) {
  $name = $Name.ToLowerInvariant()
  if ($name -notmatch '^[a-z0-9-]+$') { return '' }
  foreach ($d in @($name) + @(Get-ChildItem -Path 'banks' -Directory -Filter "$name-*" | Sort-Object Name | ForEach-Object { $_.Name })) {
    if (Test-Path -LiteralPath "banks/$d/exam.yaml") { return $d }
  }
  return ''
}
function Get-ExamNames {
  Get-ChildItem -Path 'banks' -Directory | Sort-Object Name | ForEach-Object {
    $file = Join-Path $_.FullName 'exam.yaml'
    if ((Test-Path -LiteralPath $file) -and (Select-String -LiteralPath $file -Pattern '^  certification:' -Quiet)) { $_.Name }
  }
}

function Stop-Environment([string]$Reason) {
  Show-Failed 'The environment did not start'
  Write-Host ''
  Write-Host "    $(if ($Reason) { $Reason } else { 'no reason was given' })"
  Write-Host ''
  Write-Host 'Full output:  .\sim.ps1 logs k8s-env'
  exit 1
}
function Stop-Waiting([int]$Seconds, [string]$Name) {
  Show-Failed "Still not ready after $(Format-Duration $Seconds)"
  Write-Host ''
  Write-Host 'It may still be working. Watch it with:  .\sim.ps1 logs k8s-env'
  Write-Host "Wait longer with:  .\sim.ps1 up -$Name $($Seconds * 2)"
  exit 1
}
function Get-ActiveExam { return Get-Field (Get-Json '/api/catalog') 'active' }
function Get-Attempt { return Get-Field (Get-Json '/api/session') 'state' }

# Whether the containers hold an attempt, being prepared or running: replacing
# them would replace the machines being worked on. Moves $UI to where it is.
# Answers yes, no, or unknown when they do not say.
function Find-Attempt {
  # Made but never started: a start that failed. Nobody has worked in them.
  if (-not (Invoke-DockerSafe compose ps -a -q facilitator)) { return 'no' }
  if (Invoke-DockerSafe compose ps -a -q --status created facilitator) { return 'no' }
  # Stopped but not removed, as after a restart of the computer. Only the
  # simulator itself knows what they hold.
  if (-not (Invoke-DockerSafe compose ps -q --status running facilitator)) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path $LOG)
    Clear-Log
    if (-not (Invoke-Step 'Looking for an attempt in the stopped containers' 'Looked for an attempt in the stopped containers' @('compose', 'start'))) {
      return 'unknown'
    }
  }
  $address = @(Invoke-DockerSafe compose port facilitator 8080)[0]
  if ("$address" -notmatch ':([0-9]+)\s*$') { return 'unknown' }
  $port = $Matches[1]
  $session = $null
  for ($try = 0; $try -lt 15; $try++) {
    try { $session = Invoke-RestMethod -Uri "http://localhost:$port/api/session" -TimeoutSec 5 -ErrorAction Stop; break }
    catch { Start-Sleep -Seconds 1 }
  }
  if ($null -eq $session) { return 'unknown' }
  # Preparing is told apart from the state, which is still `idle` then.
  if ((Get-Field $session 'state') -cne 'running' -and -not (Get-Field $session 'preparing')) { return 'no' }
  $script:PORT = $port
  $script:UI = "http://localhost:$port"
  Set-Env 'SIM_PORT' $port
  return 'yes'
}
function Stop-NothingReplaced {
  Show-Failed 'The simulator does not say whether it holds an attempt, so nothing is replaced'
  Write-Host ''
  Write-Host 'To give up an attempt that may be there and start with new machines:'
  Write-Host '  .\sim.ps1 down, then .\sim.ps1 up'
  Stop-WithLog
}

# Waits until the stack is up: `idle` with no exam loaded, `ready` with one.
function Wait-Boot {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $last = ''
  $line = 'Starting'
  while ($true) {
    # With an exam loaded, its cluster is part of this wait.
    if (Get-ActiveExam) { $name = 'BootBudget'; $limit = Get-Budget $BootBudget 'SIM_BOOT_BUDGET' 3600 }
    else { $name = 'ShellBudget'; $limit = Get-Budget $ShellBudget 'SIM_SHELL_BUDGET' 300 }
    if ($sw.Elapsed.TotalSeconds -ge $limit) { Stop-Waiting $limit $name }
    $boot = Get-Json '/api/boot'
    if ($null -ne $boot) {
      $state = Get-Field $boot 'state'
      if ($state -ceq 'idle' -or $state -ceq 'ready') { break }
      if ($state -ceq 'failed') { Stop-Environment (Get-Field $boot 'error') }
      $line = Get-Field $boot 'label'
      $detail = Get-Field $boot 'detail'
      if ($detail) { $line = "$line, $detail" }
      if (-not $Tty -and $line -and $line -ne $last) { Write-Host "  $line"; $last = $line }
    }
    Show-Working $line $sw.Elapsed.TotalSeconds
    Start-Sleep -Seconds 1
  }
  Show-Done 'Simulator ready' $sw.Elapsed.TotalSeconds
}

# What the simulator says in a refusal, or nothing. PowerShell 7 puts it in ErrorDetails; 5.1 may leave it
# in the response.
function Get-Refusal($ErrorRecord) {
  $body = ''
  if ($ErrorRecord.ErrorDetails) { $body = $ErrorRecord.ErrorDetails.Message }
  if (-not $body) {
    try {
      $reader = New-Object System.IO.StreamReader($ErrorRecord.Exception.Response.GetResponseStream())
      $body = $reader.ReadToEnd()
    } catch { $body = '' }
  }
  try { return Get-Field ($body | ConvertFrom-Json) 'error' } catch { return '' }
}

# Asks the simulator to load an exam, the way the Exams page does.
function Invoke-LoadExam([string]$Exam) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $jobId = ''
  # The page can be up before the service that builds clusters is: until that one
  # has taken the request there is nothing to wait for.
  while (-not $jobId) {
    $said = ''
    try {
      $answer = Invoke-RestMethod -Uri "$UI/api/control/switch" -Method Post -ContentType 'application/json' `
        -Body (@{ bank = $Exam } | ConvertTo-Json -Compress) -TimeoutSec 30 -ErrorAction Stop
      $jobId = Get-Field $answer.job 'id'
    } catch { $said = Get-Refusal $_ }
    if ($said) {
      # Refused because it is loading this exam already: the answer to an earlier
      # request got lost, or an earlier `up` was stopped.
      $now = Get-Json '/api/control/status'
      if ($null -ne $now -and (Get-Field $now.job 'bank') -ceq $Exam) { $jobId = Get-Field $now.job 'id' }
    }
    if ($jobId) { break }
    if (-not $said -and $sw.Elapsed.TotalSeconds -ge 60) { $said = 'the simulator did not take the request' }
    if ($said) {
      Show-Failed "$Exam was not loaded: $said"
      if ((Get-Attempt) -ceq 'running') {
        Write-Host ''
        Write-Host "An attempt on $(Get-ActiveExam) is in progress. End it at $UI first."
      }
      exit 1
    }
    Show-Working "Loading $Exam" $sw.Elapsed.TotalSeconds
    Start-Sleep -Seconds 1
  }
  $limit = Get-Budget $BootBudget 'SIM_BOOT_BUDGET' 3600
  $last = ''
  $line = "Loading $Exam"
  while ($true) {
    if ($sw.Elapsed.TotalSeconds -ge $limit) { Stop-Waiting $limit 'BootBudget' }
    # The page restarts on the way, so an answer that does not come is normal.
    $status = Get-Json '/api/control/status'
    if ($null -ne $status) {
      if (-not $status.busy) {
        $job = $status.PSObject.Properties['lastJob']
        if (-not $job -or (Get-Field $job.Value 'id') -cne $jobId) {
          Stop-Environment 'loading was interrupted. Run .\sim.ps1 up again.'
        }
        $err = Get-Field $job.Value 'error'
        if ($err) { Stop-Environment $err }
        break
      }
      $phase = @($status.job.phases | Where-Object { $_.state -ceq 'running' })[0]
      if ($phase) {
        $label = Get-Field $phase 'label'
        $detail = Get-Field $phase 'detail'
        $line = if ($detail) { "$label, $detail" } else { $label }
        if (-not $Tty -and $label -ne $last) { Write-Host "  $line"; $last = $label }
      }
    }
    Show-Working $line $sw.Elapsed.TotalSeconds
    Start-Sleep -Seconds 1
  }
  Show-Done "$Exam loaded" $sw.Elapsed.TotalSeconds
}

function Invoke-Up([string[]]$Words) {
  $exam = ''
  $build = ($env:SIM_BUILD -eq '1')
  foreach ($word in $Words) {
    if ($word -ceq '--build') { $build = $true }
    elseif ($word -ceq '--verbose') { $script:VerboseSteps = $true }
    elseif ($word.StartsWith('-')) { Write-Host "unknown option: $word"; Write-Host $USAGE; exit 1 }
    else {
      $exam = Find-Exam $word
      if (-not $exam) {
        Write-Host "There is no exam called $word. Choose one of: $((Get-ExamNames) -join ' ')"
        exit 1
      }
    }
  }
  if ($Bind) { Set-Env 'SIM_BIND' $Bind }
  $version = Get-SimVersion
  $null = New-Item -ItemType Directory -Force -Path (Split-Path $LOG)
  Clear-Log
  Write-Host "Kubestronaut Simulator $version"

  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Show-Failed 'Docker is not installed'
    Write-Host ''
    Write-Host 'See docs/install.md'
    exit 1
  }
  $mem = Get-DockerMemory
  if ($mem -le 0) {
    Show-Failed 'Docker is not answering'
    Write-Host ''
    $denied = @(Get-Content -LiteralPath $LOG | Where-Object { $_ -match 'permission denied|access is denied' })[-1]
    if ($denied) {
      Write-Host "    $($denied.Trim())"
      Write-Host ''
      Write-Host 'This user may not use docker. An administrator can add it to the docker-users group'
      Write-Host '(on Linux: https://docs.docker.com/engine/install/linux-postinstall/).'
      exit 1
    }
    Write-Host 'Start Docker Desktop, wait until it says it is running, then run .\sim.ps1 up again.'
    exit 1
  }
  Show-Done 'Docker is running' 0
  $repaired = Repair-LineEndings
  if ($repaired -gt 0) {
    Write-Host "  Repaired CRLF line endings in $repaired script(s) - they cannot run inside the containers."
  }
  $held = Find-Attempt
  if ($held -ceq 'unknown') { Stop-NothingReplaced }
  if ($held -ceq 'yes') {
    Write-Host '  An attempt is in progress, so nothing is replaced.'
    $start = @('compose', 'start')
  } else {
    Assert-Ports
    Get-Images $version $build
    $start = @('compose', 'up', '-d', '--no-build', '--remove-orphans')
  }
  if (-not (Invoke-Step 'Starting the containers' 'Containers started' $start)) {
    Show-Failed 'The containers did not start'
    Stop-WithLog
  }
  Set-Content -LiteralPath '.sim/port' -Value $PORT
  Wait-Boot
  $active = Get-ActiveExam
  if ($held -ceq 'yes' -and $exam -and $active -cne $exam) {
    Show-Failed "$exam was not loaded"
    Write-Host ''
    Write-Host "An attempt on $active is in progress. End it at $UI first."
    exit 1
  }
  if ($exam -and $active -cne $exam) { Invoke-LoadExam $exam; $active = $exam }

  Write-Host ''
  if ($active) { Write-Host "$active is ready at $UI" }
  else { Write-Host "Choose an exam at $UI. Its environment is built when you pick one." }
  if (-not $active -and $mem -lt 8053063680) {
    Write-Host "Docker has $([math]::Floor($mem / 1000000000)) GB of memory. That may be too little for CKA; see docs/install.md."
  }
}

function Invoke-Open {
  if ($null -eq (Get-Json '/api/boot')) {
    Write-Host 'The simulator is not running. Start it with .\sim.ps1 up'
    exit 1
  }
  try { Start-Process $UI -ErrorAction Stop; Write-Host "Opened $UI" }
  catch { Write-Host "Open $UI in your browser." }
}

# Images of releases this checkout has moved on from. They hold nothing but what
# was downloaded; one still in use is refused by docker and stays.
function Remove-OldImages([string]$Keep) {
  $n = 0
  foreach ($ref in @(Invoke-DockerSafe image ls --filter 'reference=cjoga/kubestronaut-sim-*' --format '{{.Repository}}:{{.Tag}}')) {
    # Only what a release publishes: a tag somebody made is theirs.
    if ($ref -notmatch ':(v[0-9]+\.[0-9]+\.[0-9]+)(-amd64|-arm64)?$' -or $Matches[1] -ceq $Keep) { continue }
    $null = Invoke-DockerSafe image rm $ref
    if ($LASTEXITCODE -eq 0) { $n++ }
  }
  if ($n -gt 0) { Write-Host "Removed $n images of earlier versions." }
}

function Invoke-Update {
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host 'git is not installed, and the update needs it. See docs/install.md'
    exit 1
  }
  if (-not (Test-Path -LiteralPath '.git')) {
    Write-Host 'This copy was not made with git, so it cannot update itself.'
    Write-Host 'Download the new version from https://github.com/Camilool8/kubestronaut-sim'
    exit 1
  }
  $held = Find-Attempt
  if ($held -ceq 'unknown') { Stop-NothingReplaced }
  if ($held -ceq 'yes') {
    Write-Host "An attempt is in progress. Finish or end it at $UI, then update."
    exit 1
  }
  $before = Get-SimVersion
  & git pull --ff-only --quiet
  if ($LASTEXITCODE -ne 0) {
    Write-Host ''
    Write-Host 'Nothing was changed. Resolve the above, then run .\sim.ps1 update again.'
    exit 1
  }
  $now = Get-SimVersion
  if ($now -ceq $before) { Write-Host "$before is the newest version." } else { Write-Host "Updated from $before to $now." }
  # The new launcher, not the one already in memory.
  $global:LASTEXITCODE = 0
  & (Join-Path $PSScriptRoot 'sim.ps1') up
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Remove-OldImages $now
}

function Show-Help {
  Write-Host $USAGE
  Write-Host @'

  up        start the simulator, and load an exam if you name one: .\sim.ps1 up ckad
  open      open it in the browser
  down      stop it; attempts and downloads stay
  update    get the newest version and start it
  reset     rebuild the environment of the current exam
  purge     delete everything except your attempt history
  doctor    check that this computer can run it
  logs      follow what the containers print
  ssh       open a shell on an exam machine
  status    list the containers
  grade     score the environment as it stands
'@
}

function Invoke-Purge([string]$Mode) {
  # -ceq, not -eq: PowerShell's -eq on strings is case-INSENSITIVE, so
  # `--ALL`/`--All`/`--aLL` all reached `docker compose down -v` and deleted
  # every volume including `state` (every attempt ever graded, no backup, no
  # undo). sim:166 dispatches this through a shell `case` arm `--all)`, which
  # is byte-exact, so `./sim purge --ALL` falls through to `*)` and refuses.
  # Only the exact lowercase flag may be destructive, on both launchers.
  if ($Mode -ceq '--all') {
    Write-Host 'Removing EVERY volume, including attempt history: every attempt graded on'
    Write-Host 'this machine is deleted, there is no backup, and there is no undo.'
    Write-Host '(Export it first from the app if you want to keep it.)'
    Invoke-Docker compose down -v --remove-orphans
    Write-Host 'Purged, attempt history included.'
    return
  }
  if ($Mode) { Write-Host 'usage: .\sim.ps1 purge [--all]' ; exit 1 }

  $project = ''
  $raw = (Invoke-DockerSafe compose config --format json) -join "`n"
  if ($LASTEXITCODE -eq 0 -and $raw) {
    $project = Get-Field ($raw | ConvertFrom-Json) 'name'
  }
  if (-not $project) {
    Write-Host 'Could not determine the compose project name; refusing to guess which'
    Write-Host 'volumes are ours. Nothing was removed - the environment is untouched.'
    Write-Host 'Remove everything, attempt history included, with: .\sim.ps1 purge --all'
    exit 1
  }

  Invoke-Docker compose down --remove-orphans

  $kept = $false
  $unreadable = 0
  $volumes = & docker volume ls -q --filter "label=com.docker.compose.project=$project"
  foreach ($vol in $volumes) {
    if (-not $vol) { continue }
    # NOT '{{index .Labels "com.docker.compose.volume"}}': Windows
    # PowerShell 5.1 wraps a native argument in "..." whenever it contains
    # whitespace, but does not escape double quotes already inside it -- an
    # argument with both (like that template) reaches docker.exe truncated
    # at the embedded quote, "docker volume inspect" exits non-zero, 2>$null
    # hides it, and the state volume looks unlabeled and gets deleted along
    # with everything else. "{{json .Labels}}" has whitespace but no
    # embedded double quote, so 5.1's plain wrap-in-quotes is safe; decoding
    # the label map ourselves sidesteps the native templating quoting
    # entirely.
    $labelsRaw = Invoke-DockerSafe volume inspect -f '{{json .Labels}}' $vol
    # Fail closed: a read failure here means we do NOT know whether $vol is
    # the attempt-history volume, so it must NOT be deleted. Defaulting
    # $key to '' and letting it silently miss the 'state' comparison below
    # (the old code did exactly that) is how the state volume itself gets
    # destroyed by nothing worse than a transient inspect error.
    if ($LASTEXITCODE -ne 0 -or -not $labelsRaw) {
      Write-Host "  could not read ${vol}'s label (docker volume inspect failed) - leaving it in place"
      $unreadable++
      continue
    }
    $labels = ($labelsRaw -join '') | ConvertFrom-Json
    $key = Get-Field $labels 'com.docker.compose.volume'
    # Deliberately -eq and NOT -ceq, unlike the user-facing `--all` and
    # $COMMANDS tests: this is a docker label, not something anybody typed,
    # and the two operators fail in opposite directions here. A hypothetical
    # 'State' misses a case-sensitive test, leaves $kept false, and the
    # attempt-history volume is DELETED; it matches the case-insensitive one
    # and the volume is kept. Same fail-closed rule as the label-read guard
    # above -- when in doubt, keep the volume.
    if ($key -eq 'state') { $kept = $true; continue }
    # An in-use volume ALWAYS makes "docker volume rm" write to stderr --
    # exactly the case Invoke-DockerSafe exists to survive on 5.1, and
    # exactly the case the line below exists to report instead of crashing
    # the whole loop out from under the remaining volumes.
    Invoke-DockerSafe volume rm $vol | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "  could not remove ${vol} (still in use?)" }
  }

  if ($kept) {
    Write-Host 'Purged. Attempt history was kept - remove it too with: .\sim.ps1 purge --all'
  } elseif ($unreadable -gt 0) {
    Write-Host "Purged. $unreadable volume(s) could not be checked and were left in place, just in case - see: docker volume ls"
  } else {
    Write-Host 'Purged. There was no attempt history to keep.'
  }
}

function Invoke-Reset {
  Write-Host 'Resetting exam state via conductor (cluster + instances, cached images kept)...'
  try {
    Invoke-RestMethod -Uri "$UI/api/control/reset" -Method Post -TimeoutSec 30 -ErrorAction Stop | Out-Null
  } catch {
    Write-Host "The conductor would not accept a reset: $($_.Exception.Message)"
    Write-Host 'It is busy while a bank switch, a reseed, or the preparation of a drawn'
    Write-Host 'attempt is running. See what it is doing with:'
    Write-Host "  Invoke-RestMethod $UI/api/control/status"
    exit 1
  }

  $status = $null
  while ($true) {
    Start-Sleep -Seconds 3
    $status = Get-Json '/api/control/status'
    if ($null -eq $status) { continue }
    if ($status.busy -eq $false) { break }
  }

  $lastJob = $status.PSObject.Properties['lastJob']
  if ($lastJob -and $lastJob.Value) {
    $err = Get-Field $lastJob.Value 'error'
    if ($err) { Write-Host "Reset failed: $err"; exit 1 }
  }
  Write-Host 'Fresh exam ready.'
}

function Invoke-Doctor {
  Write-Host 'kubestronaut-sim preflight'
  Write-Host ''
  Write-Host ('host              : Windows ({0})' -f $PSVersionTable.PSEdition)
  Write-Host ('powershell        : {0}' -f $PSVersionTable.PSVersion)

  $crlf = 0
  $null = Invoke-GitSafe rev-parse --is-inside-work-tree
  if ($LASTEXITCODE -eq 0) {
    $listed = Invoke-GitSafe ls-files -- 'sim' '*.sh' 'images/k8s-env/preload.txt'
    foreach ($rel in $listed) {
      if (-not (Test-Path -LiteralPath $rel)) { continue }
      # Same predicate Repair-LineEndings uses to decide what it would
      # actually rewrite -- see Test-HasCrlfPair -- so this never reports a
      # count `.\sim.ps1 up` wouldn't also report as repaired. And the same
      # CurrentDirectory trap as Repair-LineEndings applies here too: resolve
      # before reading, or ReadAllBytes throws for anyone who cd'd in rather
      # than starting a shell already rooted at the repo.
      $full = (Resolve-Path -LiteralPath $rel).Path
      if (Test-HasCrlfPair ([System.IO.File]::ReadAllBytes($full))) { $crlf++ }
    }
  }
  if ($crlf -eq 0) {
    Write-Host 'line endings      : LF   ok'
  } else {
    Write-Host ("line endings      : {0} script(s) have CRLF   << they cannot run in the containers; .\sim.ps1 up repairs them" -f $crlf)
  }

  $server = Invoke-DockerSafe version --format '{{.Server.Version}}'
  Write-Host ('docker            : {0}' -f $(if ($LASTEXITCODE -eq 0 -and $server) { $server } else { 'NOT REACHABLE' }))

  $compose = Invoke-DockerSafe compose version --short
  Write-Host ('compose           : {0}' -f $(if ($LASTEXITCODE -eq 0 -and $compose) { $compose } else { 'MISSING' }))

  $ostype = Invoke-DockerSafe info --format '{{.OSType}}'
  if (-not $ostype) { $ostype = 'unknown' }
  if ($ostype -eq 'linux') {
    Write-Host 'container OS      : linux   ok'
  } else {
    Write-Host ("container OS      : {0}   << must be linux - switch Docker Desktop to Linux containers" -f $ostype)
  }

  $mem = Invoke-DockerSafe info --format '{{.MemTotal}}'
  if ($LASTEXITCODE -ne 0 -or -not $mem) { $mem = 0 }
  $memgb = [math]::Floor(([int64]$mem + 512MB) / 1GB)
  if ($memgb -lt 4) {
    Write-Host ("RAM to docker     : {0}GB   << LOW: raise it in %UserProfile%\.wslconfig (memory=4GB, or 8GB for CKA), then wsl --shutdown" -f $memgb)
  } elseif ($memgb -lt 8) {
    Write-Host ("RAM to docker     : {0}GB   ok, but CKA needs 8GB" -f $memgb)
  } else {
    Write-Host ("RAM to docker     : {0}GB   ok" -f $memgb)
  }

  # NOT 'df -Pk /var/lib/docker | awk "NR==2{print int(\$4/1024/1024)}"':
  # that argument has both whitespace and an embedded double quote, which
  # Windows PowerShell 5.1 mangles the same way the volume-label template
  # above did (see the comment in Invoke-Purge). Single-quoting the awk
  # program instead needs no embedded double quote at all -- only single
  # quotes, which 5.1's argv construction never touches -- so $4 needs no
  # backslash escaping either, since single quotes already stop the
  # container's own shell from expanding it.
  $awkArg = 'df -Pk /var/lib/docker | awk ''NR==2{print int($4/1024/1024)}'''
  $avail = Invoke-DockerSafe run --rm -v /var/lib/docker alpine:3.21 sh -c $awkArg
  # Guard the [int] cast, not just the exit code: multi-line or otherwise
  # non-numeric output would otherwise throw under $ErrorActionPreference =
  # 'Stop' and take doctor down -- the one tool meant to survive things
  # already being broken. Two traps here, both found empirically rather
  # than reasoned about, so both are commented in full:
  #   - joining a MULTI-line result before validating turns two genuinely
  #     low readings like "9" and "9" into the digit string "99", which
  #     passes ^\d+$ and reports a false "99GB ok" -- worse than the crash
  #     it replaced, since a crash sends you looking and a false ok sends
  #     you away. So: collapse only a single-element (or empty) result:
  #     anything with more than one line is unusable, full stop.
  if ($LASTEXITCODE -ne 0) {
    $avail = '?'
  } elseif ($avail -is [array]) {
    if ($avail.Count -eq 1) { $avail = [string]$avail[0] } else { $avail = '?' }
  } elseif ($null -eq $avail) {
    $avail = ''
  }
  #   - "$avail -notmatch '^\d+$'" looked equivalent to "-not ($avail
  #     -match ...)" but is not when $avail is empty: -notmatch applies
  #     PowerShell's collection-filter semantics and returns an empty
  #     Object[] rather than $true, and [bool]@() is $false, so the '?'
  #     fallback silently never fires and doctor prints a blank value
  #     inside a LOW warning. Forcing scalar boolean coercion with -not
  #     (... -match ...) avoids that; $mem/$cg/$ostype's sibling guards
  #     use "-not $var" for the same reason and were never at risk.
  if ($avail -ne '?' -and -not ($avail -match '^\d+$')) { $avail = '?' }
  if ($avail -eq '?') {
    Write-Host 'disk for images   : could not be read'
  } elseif ([int]$avail -lt 25) {
    Write-Host ("disk for images   : {0}GB   << LOW: CKAD needs 25GB, and CKA 40GB" -f $avail)
  } elseif ([int]$avail -lt 40) {
    Write-Host ("disk for images   : {0}GB   ok, but CKA needs 40GB" -f $avail)
  } else {
    Write-Host ("disk for images   : {0}GB   ok" -f $avail)
  }

  $cg = Invoke-DockerSafe info --format '{{.CgroupVersion}}'
  if ($LASTEXITCODE -ne 0 -or -not $cg) { $cg = 'unknown' }
  if ($cg -eq '1') {
    Write-Host 'cgroup version    : 1   << the instances need cgroup v2 (compose sets cgroup: host)'
  } else {
    Write-Host ("cgroup version    : {0}" -f $cg)
  }

  $warm = @(Invoke-DockerSafe volume ls -q --filter name=kubestronaut-sim).Count
  if ($warm -eq 0) {
    Write-Host 'warm volumes      : none - this will be a cold first boot (slowest path)'
  } else {
    Write-Host ("warm volumes      : {0} present - boot will resume rather than rebuild" -f $warm)
  }

  $boot = Get-Json '/api/boot' 3
  if ($null -eq $boot) {
    Write-Host 'exam UI           : not running'
  } else {
    Write-Host ("exam UI           : up (state: {0})" -f (Get-Field $boot 'state'))
  }
}

# -cnotcontains, not -notcontains: -contains/-notcontains compare
# case-INSENSITIVELY, so `.\sim.ps1 DOCTOR` (or PURGE, or UP) used to run
# where `./sim DOCTOR` prints usage and exits 1 -- sim dispatches on a shell
# `case` whose arms are byte-exact. The command names are the lowercase
# strings in $COMMANDS and nothing else, on both launchers.
if ($COMMANDS -cnotcontains $Command) {
  Write-Host $USAGE
  exit 1
}

# down/ssh/status/grade call docker directly and exit with its own code,
# instead of going through Invoke-Docker: sim under `set -e` propagates
# docker's own exit status for these with no extra message, and Invoke-
# Docker's throw would flatten that to a generic terminating-error exit (1)
# regardless of what docker actually returned -- e.g. a candidate's Ctrl-C
# out of `ssh` (exit 130) would look like a launcher crash instead of an
# interrupted session. up and purge keep throwing: they have follow-on logic
# (the boot-poll loop, volume cleanup) that must not run after a failure.
#
# -casesensitive: a bare `switch` matches its arms case-INSENSITIVELY. The
# guard above already rejects anything that is not one of the exact
# lowercase names, so nothing reaches here in the wrong case today -- this
# keeps the two guards independent, so a future edit to either one cannot
# quietly re-open dispatch on `PURGE`/`DOWN`/`RESET` on its own. Every arm
# below is a lowercase literal drawn from $COMMANDS, so case-sensitive
# matching can never fall through to no arm at all.
# These belong to this run, not to the PowerShell session it was started from.
$mine = @{}
foreach ($name in 'SIM_PORT', 'SIM_BIND', 'SIM_VERSION') { $mine[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
Set-Env 'SIM_PORT' $PORT
try {
switch -casesensitive ($Command) {
  'up'     { Invoke-Up $Rest; exit 0 }
  'open'   { Invoke-Open }
  'update' { Invoke-Update }
  'down'   { & docker compose down --remove-orphans; exit $LASTEXITCODE }
  'purge'  { Invoke-Purge $Argument }
  'doctor' { Invoke-Doctor }
  'reset'  { Invoke-Reset }
  'ssh'    {
    $instance = if ($Argument) { $Argument } else { 'instance-1' }
    & docker compose exec $instance su - candidate
    exit $LASTEXITCODE
  }
  'logs'   {
    & docker compose logs --follow --tail 200 @Rest
    exit $LASTEXITCODE
  }
  'status' { & docker compose ps; exit $LASTEXITCODE }
  'grade'  { & docker compose exec facilitator /entrypoint.sh grade; exit $LASTEXITCODE }
  'help'   { Show-Help; exit 0 }
}
} finally {
  foreach ($name in @($mine.Keys)) { Set-Env $name $mine[$name] }
}

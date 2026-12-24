<#
隔离 H5 构建入口：生成配置包后复制完整的客户端与构建工具依赖，使用同一套 Creator 构建钩子验收。
临时目录保留仓库的 client/tools/config 相对结构，不借用当前编辑器；仅校验通过的完整产物写入本地验收目录。
PrepareOnly 只准备并核验隔离输入，不启动 Creator，也不替换已发布的本地验收包。
#>
param(
    [string]$CreatorPath = $env:MXZG_CREATOR_PATH,
    [string]$ResourceServer,
    [string]$PythonPath = $env:MXZG_PYTHON,
    [switch]$PrepareOnly,
    [string]$IsolationRoot = $env:MXZG_H5_ISOLATION_ROOT
)
$ErrorActionPreference = 'Stop'
$clientRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $clientRoot '..'))
# 只接受盘符绝对路径。即使目标尚不存在，祖先目录也不能绕过仓库边界。
$defaultRoot = Join-Path $clientRoot 'temp/remake-h5-project'
if (-not $IsolationRoot) {
    $IsolationRoot = $defaultRoot
}
if ($IsolationRoot -notmatch '^[a-z]:[\\/]' -or $IsolationRoot -match '[^\x20-\x7E]' -or
    $IsolationRoot.Substring(2) -match '[:*?"<>|]|[. ]([\\/]|$)') {
    throw 'IsolationRoot requires an absolute ASCII drive path without aliases or relative segments.'
}
$isolationRoot = [IO.Path]::GetFullPath($IsolationRoot).TrimEnd('\')
if ($isolationRoot.Length -le 2 -or $isolationRoot -eq $repositoryRoot -or
    $repositoryRoot.StartsWith($isolationRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or
    ($isolationRoot -ne $defaultRoot -and $isolationRoot.StartsWith($repositoryRoot + '\', [StringComparison]::OrdinalIgnoreCase))) {
    throw "Unsafe IsolationRoot: $isolationRoot"
}
$creatorVersion = '3.8.8'
$schemaVersion = 1
$healthFile = Join-Path $isolationRoot '.mxzg-cache-ok.json'
$timeoutMinutes = 60.0
if ($env:MXZG_CREATOR_TIMEOUT_MINUTES) {
    $value = $env:MXZG_CREATOR_TIMEOUT_MINUTES
    if ($value -notmatch '^[0-9]+(\.[0-9]+)?$' -or [double]$value -le 0) {
        throw 'MXZG_CREATOR_TIMEOUT_MINUTES must be a positive number.'
    }
    $timeoutMinutes = [double]$value
}
$timeoutMs = [TimeSpan]::FromMinutes($timeoutMinutes).TotalMilliseconds
$elapsed = [Diagnostics.Stopwatch]::StartNew()

# 每段结束输出增量与累计时间，避免调用方只能从 Creator 输出猜测准备或发布耗时。
function Write-BuildTiming([string]$stage) {
    $now = $elapsed.ElapsedMilliseconds
    Write-Host "[TIMING] $stage $($now - $script:lastMs) ms (elapsed $now ms)"
    $script:lastMs = $now
}
$script:lastMs = 0

$workspace = Join-Path $isolationRoot 'client'
$published = Join-Path $clientRoot 'build/remake-h5'
$logs = Join-Path $clientRoot 'temp/remake-h5-build'
$buildOptions = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'remake-h5.build.json') -Raw | ConvertFrom-Json
if ($ResourceServer) {
    $buildOptions.server = $ResourceServer
}
$resourceUri = $null
if (-not [Uri]::TryCreate($buildOptions.server, [UriKind]::Absolute, [ref]$resourceUri) -or
    $resourceUri.Scheme -notin @('http', 'https') -or $resourceUri.UserInfo -or $resourceUri.Query -or $resourceUri.Fragment) {
    throw 'ResourceServer must be an absolute HTTP/HTTPS resource root without credentials, query or fragment.'
}
$buildOptions.server = $resourceUri.AbsoluteUri.TrimEnd('/') + '/'
if (-not $PythonPath) {
    $PythonPath = 'python'
}
if (-not $CreatorPath) {
    $CreatorPath = 'C:/ProgramData/cocos/editors/Creator/3.8.8/CocosCreator.exe'
}
if (-not $PrepareOnly) {
    if (-not (Test-Path -LiteralPath $CreatorPath -PathType Leaf)) {
        throw 'Creator 3.8.8 was not found. Set MXZG_CREATOR_PATH to its CocosCreator.exe.'
    }
    if ((Get-Item -LiteralPath $CreatorPath).VersionInfo.ProductVersion -ne $creatorVersion) {
        throw 'This build configuration requires Creator 3.8.8.'
    }
}

# 检查从目标（含文件）到盘根的每一层，不能只检查最末目录。
function Assert-BuildPath([string]$path) {
    while ($path) {
        try {
            if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) {
                throw "Build path must not contain a junction: $path"
            }
        } catch [IO.FileNotFoundException], [IO.DirectoryNotFoundException] {
            # 新建目标可能尚未出现，继续检查其父目录。
        }
        $path = [IO.Path]::GetDirectoryName($path)
    }
}

# 先检查子项属性，再进入真实子目录。旧工程、产物及缓存中的联接一律拒绝，不能交给 /MIR 或递归清理。
function Assert-BuildTree([string]$path) {
    Assert-BuildPath $path
    if (-not [IO.Directory]::Exists($path)) { return }
    $pending = [Collections.Generic.Stack[IO.DirectoryInfo]]::new()
    $pending.Push([IO.DirectoryInfo]::new($path))
    while ($pending.Count) {
        foreach ($item in $pending.Pop().EnumerateFileSystemInfos()) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "Unexpected reparse point: $($item.FullName)"
            }
            if ($item -is [IO.DirectoryInfo]) { $pending.Push($item) }
        }
    }
}

# 跨工作副本共用的缓存锁也标识目录归属。自定义目录只能首次接管空目录，默认目录兼容旧版工程。
function Open-CacheLock {
    Assert-BuildPath $isolationRoot
    [IO.Directory]::CreateDirectory($isolationRoot) | Out-Null
    $lock = Join-Path $isolationRoot '.mxzg-h5-cache.lock'
    Assert-BuildPath $lock
    if ($isolationRoot -ne $defaultRoot -and -not [IO.File]::Exists($lock) -and
        [IO.Directory]::GetFileSystemEntries($isolationRoot).Length) {
        throw "Refusing to mirror into an unmanaged non-empty IsolationRoot: $isolationRoot"
    }
    return [IO.File]::Open($lock, 'OpenOrCreate', 'ReadWrite', 'None')
}

# 标记随本次尝试撤销。即使只准备输入或在导入期间断电，下次也不能将半写缓存视作健康缓存。
function Initialize-BuildCache {
    Assert-BuildTree $isolationRoot
    $valid = $false
    if ([IO.File]::Exists($healthFile)) {
        try {
            $health = Get-Content -LiteralPath $healthFile -Raw | ConvertFrom-Json -ErrorAction Stop
            $valid = $health -is [pscustomobject] -and $health.creatorVersion -is [string] -and
                $health.creatorVersion -ceq $creatorVersion -and
                ($health.schemaVersion -is [int] -or $health.schemaVersion -is [long]) -and
                $health.schemaVersion -eq $schemaVersion -and
                [IO.Directory]::Exists((Join-Path $workspace 'library')) -and
                [IO.Directory]::Exists((Join-Path $workspace 'temp'))
        } catch {
            Write-Host "[BUILD] Invalid health marker: $($_.Exception.Message)"
        }
        Remove-Item -LiteralPath $healthFile -Force
    }
    $targets = @('build/remake-h5')
    if (-not $valid) { $targets += 'library', 'temp' }
    foreach ($name in $targets) {
        $target = [IO.Path]::GetFullPath((Join-Path $workspace $name))
        if (-not $target.StartsWith($workspace + '\', [StringComparison]::OrdinalIgnoreCase)) {
            throw "Unsafe cleanup path: $target"
        }
        if ([IO.Directory]::Exists($target)) {
            Remove-Item -LiteralPath $target -Recurse -Force
        }
    }
    Write-Host "[BUILD] IsolationRoot=$isolationRoot cacheHit=$valid"
    return $valid
}

# 只转发上轮之后的文本，半行留到下次，进程结束时补齐无换行尾部。
function Write-CreatorOutput($channel, [switch]$Final) {
    $lines = ($channel.pending + $channel.reader.ReadToEnd()) -split "\r?\n"
    $channel.pending = $lines[-1]
    for ($i = 0; $i -lt $lines.Length - 1; $i++) {
        Write-Host ($channel.prefix + $lines[$i])
    }
    if ($Final -and $channel.pending) {
        Write-Host ($channel.prefix + $channel.pending)
    }
}

# 只等待 Creator 主进程。Electron 子进程可能继承日志句柄，不能等待所有写方关闭。
function Wait-CreatorBuild([Diagnostics.Process]$process) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $channels = @(
        @{ file = $stdout; prefix = '[CREATOR] '; pending = '' },
        @{ file = $stderr; prefix = '[CREATOR-ERR] '; pending = '' }
    )
    try {
        foreach ($channel in $channels) {
            $stream = [IO.File]::Open($channel.file, 'Open', 'Read', ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
            $channel.reader = [IO.StreamReader]::new($stream)
        }
        do {
            $remaining = [Math]::Max(0.0, $timeoutMs - $timer.ElapsedMilliseconds)
            $exited = $process.WaitForExit([int][Math]::Min(2000.0, $remaining))
            if (-not $exited -and $timer.ElapsedMilliseconds -ge $timeoutMs) {
                & taskkill.exe /PID $process.Id /T /F
                throw "Creator PID $($process.Id) timed out after $timeoutMinutes minutes (taskkill $LASTEXITCODE). See $logs"
            }
            foreach ($channel in $channels) { Write-CreatorOutput $channel }
        } while (-not $exited)
        # 给 Start-Process 的异步重定向留出一次末尾刷新，不能使用无限期 WaitForExit。
        Start-Sleep -Milliseconds 250
    } finally {
        foreach ($channel in $channels) {
            if ($channel.reader) {
                try { Write-CreatorOutput $channel -Final } finally { $channel.reader.Dispose() }
            }
        }
    }
}

# 镜像仅允许写入隔离仓库子目录或固定发布目录，沿途检查覆盖外置缓存。
function Sync-BuildDirectory([string]$source, [string]$destination) {
    $resolved = [IO.Path]::GetFullPath($destination)
    $insideWorkspace = $resolved.StartsWith($isolationRoot + '\', [StringComparison]::OrdinalIgnoreCase)
    if (-not $insideWorkspace -and $resolved -ne $published) {
        throw "Unsafe build destination: $resolved"
    }
    Assert-BuildPath $resolved
    if ($resolved -eq $published) { Assert-BuildTree $published }
    if (-not (Test-Path -LiteralPath $source -PathType Container)) {
        throw "Build source directory is missing: $source"
    }
    Write-Host "[BUILD] Mirror: $source -> $resolved"
    # 冷导入涉及数万小文件，八线程并行复制。仍排除联接并保留 /MIR 的旧文件清理语义。
    & robocopy.exe $source $resolved /MIR /XJ /MT:8 /R:1 /W:1 /NFL /NDL /NJH /NJS /NP
    if ($LASTEXITCODE -gt 7) {
        throw "Copy failed: $source (robocopy $LASTEXITCODE)"
    }
}

<#
核对本次新日志包含同一实现身份的全部构建阶段，返回实际证据。
Creator 退出后辅助进程仍可能持有写句柄，读取时允许共享访问。
身份由隔离扩展的常量导出，不能仅凭包版本或旧日志把未执行的扩展当作通过。
#>
function Get-BuildHookEvidence([string]$logFile, [object]$identity) {
    if (-not $identity.id -or -not $identity.version) {
        throw 'Build extension implementation identity is missing.'
    }
    $stream = [IO.File]::Open($logFile, [IO.FileMode]::Open, [IO.FileAccess]::Read,
        ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    $reader = $null
    try {
        $reader = [IO.StreamReader]::new($stream)
        $content = $reader.ReadToEnd()
    } finally {
        if ($reader) {
            $reader.Dispose()
        } else {
            $stream.Dispose()
        }
    }
    $stages = @('onBeforeBuild', 'onBeforeCompressSettings', 'onAfterBuild')
    foreach ($stage in $stages) {
        $expected = $identity.id + ' v' + $identity.version + '] ' + $stage
        if (-not $content.Contains($expected)) {
            throw "Current Creator log is missing the actual build hook: $expected"
        }
    }
    return [ordered]@{
        id = $identity.id
        version = $identity.version
        stages = $stages
    }
}

Assert-BuildTree $logs
Assert-BuildPath $isolationRoot
[IO.Directory]::CreateDirectory($logs) | Out-Null
$cacheLock = $null
$buildLock = [IO.File]::Open((Join-Path $logs 'build.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
try {
    $cacheLock = Open-CacheLock
    $cacheHit = Initialize-BuildCache
    [IO.Directory]::CreateDirectory($workspace) | Out-Null
    Write-BuildTiming 'cache'
    $packageGenerator = Join-Path $repositoryRoot 'tools/generate_config_package.cjs'
    # 配置包生成与校验使用本次构建选定的 Python，随后恢复调用方环境。
    $originalPython = $env:MXZG_PYTHON
    try {
        $env:MXZG_PYTHON = $PythonPath
        & node $packageGenerator --write
        if ($LASTEXITCODE -ne 0) {
            throw 'Configuration package generation failed; no sources were copied.'
        }
        $summaryJson = & node -e 'console.log(JSON.stringify(require(process.argv[1]).generateConfigPackage({check:true})))' $packageGenerator
        if ($LASTEXITCODE -ne 0) {
            throw 'Configuration package validation failed; no sources were copied.'
        }
    } finally {
        $env:MXZG_PYTHON = $originalPython
    }
    $packageSummary = $summaryJson | ConvertFrom-Json
    Write-BuildTiming 'config'
    Write-Host '[BUILD] Copying sources to an isolated repository-shaped Creator project.'
    foreach ($directory in @('assets', 'settings', 'extensions', 'node_modules', 'tools')) {
        Sync-BuildDirectory (Join-Path $clientRoot $directory) (Join-Path $workspace $directory)
    }
    # 固定构建钩子沿用仓库相对路径；复制工具与其配置，不另列游戏模块或资源清单。
    Sync-BuildDirectory (Join-Path $repositoryRoot 'tools') (Join-Path $isolationRoot 'tools')
    Sync-BuildDirectory (Join-Path $repositoryRoot 'config') (Join-Path $isolationRoot 'config')
    foreach ($name in @('package.json', 'package-lock.json', 'tsconfig.json')) {
        Copy-Item -LiteralPath (Join-Path $clientRoot $name) -Destination $workspace -Force
    }
    Write-BuildTiming 'mirror'
    $buildConfig = Join-Path $workspace 'remake-h5.build.json'
    $buildOptions | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $buildConfig -Encoding UTF8
    & node (Join-Path $isolationRoot 'tools/generate_config_package.cjs') --check
    if ($LASTEXITCODE -ne 0) {
        throw 'Copied configuration package is invalid; Creator was not started.'
    }
    $preparation = [ordered]@{
        application = 'mxzg-remake-h5-inputs'
        cacheHit = $cacheHit
        project = $workspace
        buildOutput = Join-Path $workspace 'build/remake-h5'
        published = $published
        buildConfig = $buildConfig
        resourceServer = $buildOptions.server
        configPackage = $packageSummary
    }
    $preparation | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $logs 'prepared.json') -Encoding UTF8
    if ($PrepareOnly) {
        Write-Host "[PREPARED] Isolated inputs validated: $workspace"
        return
    }

    $sourceCommit = & git --no-optional-locks -C $clientRoot rev-parse HEAD
    if ($LASTEXITCODE -ne 0) {
        throw 'Cannot identify the source commit; Creator was not started.'
    }
    $sourceDirty = [bool](& git --no-optional-locks -C $clientRoot status --porcelain -- assets settings package.json package-lock.json tools extensions ../tools ../config)
    if ($LASTEXITCODE -ne 0) {
        throw 'Cannot inspect the source working tree; Creator was not started.'
    }
    # 脚本摘要来自实际复制目录，取代旧的四个布阵文件固定名单。
    $sourceSha256 = [ordered]@{}
    $scriptsRoot = Join-Path $workspace 'assets/scripts'
    foreach ($inputFile in Get-ChildItem -LiteralPath $scriptsRoot -Filter '*.ts' -File -Recurse | Sort-Object FullName) {
        $relative = $inputFile.FullName.Substring($workspace.Length + 1).Replace('\', '/')
        $sourceSha256[$relative] = (Get-FileHash -LiteralPath $inputFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    $stdout = Join-Path $logs 'creator.stdout.log'
    $stderr = Join-Path $logs 'creator.stderr.log'
    $extension = Join-Path $workspace 'extensions/mxzg-bag-build'
    $identityJson = & node -e 'const p=require(process.argv[1]);const i=require(process.argv[2]).implementationIdentity;if(!i||i.version!==p.version)process.exit(2);console.log(JSON.stringify(i));' (Join-Path $extension 'package.json') (Join-Path $extension 'build-hooks.cjs')
    if ($LASTEXITCODE -ne 0) {
        throw 'Cannot identify the copied build extension; Creator was not started.'
    }
    $buildIdentity = $identityJson | ConvertFrom-Json
    Write-Host "[BUILD] Creator 3.8.8 / web-mobile / MainScene.scene. Logs: $logs"
    $arguments = @('--disable-gpu', '--project', ('"' + $workspace + '"'), '--build', ('"configPath=' + $buildConfig + '"'))
    Write-BuildTiming 'preflight'
    # 仅隔离的 3.8.8 CLI 子进程启用图集查询索引，编辑器预览和其它平台不受影响。
    $originalIndex = $env:MXZG_H5_ATLAS_INDEX
    try {
        $env:MXZG_H5_ATLAS_INDEX = '3.8.8'
        $process = Start-Process -FilePath $CreatorPath -ArgumentList $arguments -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    } finally {
        $env:MXZG_H5_ATLAS_INDEX = $originalIndex
    }
    $null = $process.Handle
    Write-Host "[BUILD] Creator PID $($process.Id), timeout $timeoutMinutes min"
    Wait-CreatorBuild $process
    Write-BuildTiming 'creator'
    Write-Host "[BUILD] Creator exit $($process.ExitCode)"
    if ($process.ExitCode -ne 36) {
        throw "Creator build failed (exit $($process.ExitCode)). See $logs"
    }
    $result = Join-Path $workspace 'build/remake-h5'
    $hookEvidence = Get-BuildHookEvidence $stdout $buildIdentity
    $artifactChecker = Join-Path $workspace 'tools/config-package-build-check.cjs'
    $artifactJson = & node -e 'console.log(JSON.stringify(require(process.argv[1]).checkConfigPackageBuild(process.argv[2])))' $artifactChecker $result
    if ($LASTEXITCODE -ne 0) {
        throw 'Configuration package artifact validation failed; this build was not published.'
    }
    $configArtifact = $artifactJson | ConvertFrom-Json
    if ($configArtifact.version -ne $packageSummary.version) {
        throw 'The built configuration package does not match copied inputs; this build was not published.'
    }
    # 镜像前校验原始输出的 Bundle、同源技能目录和全部 PB，与版本化快照核对。
    & $PythonPath (Join-Path $repositoryRoot 'tools/check_h5_artifact.py') $result
    if ($LASTEXITCODE -ne 0) {
        throw 'H5 artifact validation failed; this build was not published.'
    }
    $skillCatalogFile = Join-Path $result 'skill-audit/skill-audit.json'
    $skillCatalog = Get-Content -LiteralPath $skillCatalogFile -Raw | ConvertFrom-Json
    $skillAudit = [ordered]@{
        replays = $skillCatalog.replays.Count
        catalogSha256 = (Get-FileHash -LiteralPath $skillCatalogFile -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    Write-BuildTiming 'artifact'
    Sync-BuildDirectory $result $published
    [ordered]@{
        application = 'mxzg-remake-h5'
        creator = '3.8.8'
        builtAt = [DateTime]::UtcNow.ToString('o')
        entryScene = 'db://assets/scenes/MainScene.scene'
        sourceCommit = $sourceCommit
        sourceDirty = $sourceDirty
        sourceSha256 = $sourceSha256
        resourceServer = $buildOptions.server
        configPackage = $packageSummary
        configArtifact = $configArtifact
        buildHooks = $hookEvidence
        skillAudit = $skillAudit
    } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $published 'mxzg-build.json') -Encoding UTF8
    @{ creatorVersion = $creatorVersion; schemaVersion = $schemaVersion } |
        ConvertTo-Json | Set-Content -LiteralPath $healthFile -Encoding UTF8
    Write-BuildTiming 'publish'
    Write-Host "[READY] H5 build published to $published"
} finally {
    if ($cacheLock) { $cacheLock.Dispose() }
    $buildLock.Dispose()
}

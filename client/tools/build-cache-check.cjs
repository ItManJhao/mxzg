/**
 * 隔离 H5 缓存和进程边界。只操作测试项目和同级临时目录，不借用本机 Creator、构建锁或个人服。
 * 用合成的 3.8.8 可执行程序控制退出码、两路输出和进程树，真实运行入口的镜像、校验及标记生命周期。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { fixture, write } = require('./build-entry-check.cjs');

const temp = path.resolve(__dirname, '../temp');
const options = { windowsHide: true, encoding: 'utf8', timeout: 60000 };
const flags = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'];
const powershell = process.argv.includes('--pwsh') ? 'pwsh.exe' : 'powershell.exe';

/** 生成两路日志和真实子进程，正常退出前留一条没有换行符的尾部消息。 */
function createCreator(root) {
    const exe = path.join(root, 'Creator.exe');
    const source = path.join(root, 'creator.ps1');
    write(source, `Add-Type -OutputAssembly $args[0] -OutputType ConsoleApplication -TypeDefinition @'
using System;
using System.IO;
using System.Diagnostics;
[assembly: System.Reflection.AssemblyInformationalVersion("3.8.8")]
class Build {
    static int Main(string[] args) {
        string mode = Environment.GetEnvironmentVariable("FIXTURE_MODE");
        if (args[0] == "child") {
            Console.Error.WriteLine("child started");
            System.Threading.Thread.Sleep(mode == "timeout" ? 30000 : 4000);
            return 0;
        }
        string root = args[Array.IndexOf(args,"--project")+1];
        string output = Path.Combine(root, "build", "remake-h5", "skill-audit");
        Directory.CreateDirectory(output);
        Directory.CreateDirectory(Path.Combine(root, "library"));
        Directory.CreateDirectory(Path.Combine(root, "temp"));
        File.WriteAllText(Path.Combine(output, "skill-audit.json"), "{}");
        Console.WriteLine("cached build started");
        Console.Error.WriteLine("build stderr");
        if (mode == "timeout" || mode == "linger") {
            Process child = Process.Start(new ProcessStartInfo(
                Process.GetCurrentProcess().MainModule.FileName,"child") { UseShellExecute=false, CreateNoWindow=true });
            File.WriteAllText(Path.Combine(root, "pids.txt"), Process.GetCurrentProcess().Id + "," + child.Id);
            if (mode == "timeout") System.Threading.Thread.Sleep(30000);
        }
        foreach(string stage in new[]{"onBeforeBuild", "onBeforeCompressSettings", "onAfterBuild"})
            Console.WriteLine("[test v1] " + stage);
        Console.Write("last stdout");
        Console.Error.Write("last stderr");
        return mode == "fail" ? 2 : 36;
    }
}
'@`);
    const result = spawnSync('powershell.exe', [...flags, source, exe], options);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return exe;
}

/** 保留真实入口的退出码与进程操作，仅替换合成仓库没有的外部依赖。 */
function setup(project) {
    fixture(project);
    const hooks = path.join(project, 'client/extensions/mxzg-bag-build');
    write(path.join(hooks, 'package.json'), '{"version":"1"}');
    write(path.join(hooks, 'build-hooks.cjs'), 'exports.implementationIdentity={id:"test",version:"1"};');
    write(path.join(project, 'client/assets/scripts/Sample.ts'), '// fixture');
    write(path.join(project, 'client/tools/config-package-build-check.cjs'),
        'exports.checkConfigPackageBuild=()=>({version:process.env.FIXTURE_MODE==="bad-config"?"bad":"fixture-version"});');
    write(path.join(project, 'tools/check_h5_artifact.py'),
        'process.exit(process.env.FIXTURE_MODE==="bad-artifact"?2:0)');
    write(path.join(project, 'run.ps1'), `param([string]$CreatorPath, [string]$PythonPath, [string]$IsolationRoot=$env:MXZG_H5_ISOLATION_ROOT, [switch]$PrepareOnly)
function git {
    $global:LASTEXITCODE=0
    if ($args -contains 'rev-parse') { 'fake' }
}
& (Join-Path $PSScriptRoot 'client/tools/build-remake-h5.ps1') @PSBoundParameters`);
}

/** 轮询阶段必须能在程序退出前收到双通道日志，超时仍须杀掉其持有句柄的子进程。 */
async function checkTimeout(args, settings, pids) {
    const ps = spawn(powershell, args, settings);
    let output = '';
    let beforeExit = false;
    ps.stdout.on('data', bytes => {
        output += bytes;
        if (output.includes('[CREATOR] cached build started') && output.includes('[CREATOR-ERR] build stderr')
            && isRunning(fs.readFileSync(pids, 'utf8').split(',')[0])) beforeExit = true;
    });
    ps.stderr.on('data', bytes => { output += bytes; });
    const code = await new Promise((resolve, reject) => {
        ps.on('error', reject);
        ps.on('close', resolve);
    });
    assert.notEqual(code, 0);
    assert.match(output, /Creator .*timed out/i);
    assert(beforeExit, output);
    assert.deepEqual(fs.readFileSync(pids, 'utf8').split(',').map(isRunning), [false, false]);
    console.log('PASS live stdout + stderr while the parent is alive, timeout stops parent and child');
}

function isRunning(id) {
    try { process.kill(Number(id), 0); return true; }
    catch (e) { if (e.code === 'ESRCH') return false; throw e; }
}

/** 每个失败情形只写入临时目录。故意植入的 junction 拆除后才清理夹具。 */
async function main() {
    fs.mkdirSync(temp, { recursive: true });
    const root = fs.mkdtempSync(path.join(temp, 'h5-cache-check-'));
    const project = path.join(root, 'source');
    const cache = path.join(root, 'isolated project');
    const workspace = path.join(cache, 'client');
    const marker = path.join(cache, '.mxzg-cache-ok.json');
    const link = path.join(workspace, 'library/nested');
    const outside = path.join(root, 'unmanaged');
    const userData = path.join(outside, 'client/assets/user.txt');
    try {
        setup(project);
        const exe = createCreator(root);
        const args = [...flags, path.join(project, 'run.ps1'), '-CreatorPath', exe, '-PythonPath', process.execPath];
        const settings = (mode) => ({ ...options, cwd: project, env: {
            ...process.env, PSModulePath: undefined, FIXTURE_MODE: mode, MXZG_H5_ISOLATION_ROOT: cache,
            MXZG_CREATOR_TIMEOUT_MINUTES: mode === 'timeout' ? '0.08' : '2',
        } });
        function run(mode, ...extra) {
            const r = spawnSync(powershell, [...args, ...extra], settings(mode));
            assert.ifError(r.error);
            const out = r.stdout + r.stderr;
            if (mode === 'reject' || mode === 'fail' || mode.startsWith('bad-')) assert.notEqual(r.status, 0, out);
            else assert.equal(r.status, 0, out);
            return out;
        }
        write(userData, 'unrelated');
        for (const invalid of ['relative', 'C:relative', root, project, path.join(project,'client'), path.join(root,'中文'), outside]) {
            run('reject', '-PrepareOnly', '-IsolationRoot', invalid);
        }
        assert.equal(fs.readFileSync(userData, 'utf8'), 'unrelated');
        const alternate = path.join(root, 'alternate');
        run('ok', '-PrepareOnly', '-IsolationRoot', alternate);
        assert(fs.existsSync(path.join(alternate, 'client/assets/scripts/Sample.ts')));
        assert(!fs.existsSync(cache));
        const result = run('linger');
        for (const msg of ['[CREATOR] cached build started', '[CREATOR-ERR] build stderr',
            '[CREATOR] last stdout', '[CREATOR-ERR] last stderr']) {
            assert.equal(result.split(msg).length, 2, result);
        }
        console.log('PASS both partial log tails once with inherited child handles');
        const raw = fs.readFileSync(marker, 'utf8').replace(/^\uFEFF/, '');
        const healthy = JSON.parse(raw);
        assert.equal(healthy.creatorVersion, '3.8.8');
        assert(healthy.schemaVersion);
        const stale = path.join(workspace, 'build/remake-h5/obsolete');
        const probes = ['library', 'temp'].map(dir => path.join(workspace, dir, 'probe'));
        for (const state of [raw, null, '{', JSON.stringify({ ...healthy, schemaVersion: 999 }),
            JSON.stringify({ ...healthy, creatorVersion: '3.7' })]) {
            if (state !== null) write(marker, state);
            [stale, ...probes].forEach(name => write(name, 'old'));
            run('ok', '-PrepareOnly');
            assert(!fs.existsSync(stale) && !fs.existsSync(marker));
            for (const probe of probes) assert.equal(fs.existsSync(probe), state === raw);
        }
        console.log('PASS retained healthy library and temp, cleared missing/corrupt/schema/Creator mismatches');
        fs.mkdirSync(path.dirname(link), { recursive: true });
        fs.symlinkSync(outside, link, 'junction');
        run('reject', '-PrepareOnly');
        run('reject', '-PrepareOnly', '-IsolationRoot', path.join(link,'elsewhere'));
        assert(!fs.existsSync(path.join(outside,'elsewhere')));
        assert.equal(fs.readFileSync(userData, 'utf8'), 'unrelated');
        fs.unlinkSync(link);
        for (const mode of ['fail', 'bad-config', 'bad-artifact']) {
            write(marker, raw);
            run(mode);
            assert(!fs.existsSync(marker));
        }
        await checkTimeout(args, settings('timeout'), path.join(workspace,'pids.txt'));
        assert(!fs.existsSync(marker));
        console.log(powershell, 'PASS H5 cache cold/warm, marker repair, root safety, shared logs, exit checks and timeout tree');
    } finally {
        assert(root.startsWith(temp + path.sep + 'h5-cache-check-'));
        assert.equal(fs.realpathSync(root), root);
        if (fs.existsSync(link) && fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
        fs.rmSync(root, { recursive: true, force: true });
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

#!/usr/bin/env node
// Tạo gói chạy Windows: release/hr-manager-<ver>-win-x64/HR-Manager.exe + app/ (zip kèm theo).
//   npm run release:exe [-- --skip-build]
// HR-Manager.exe là Node SEA: node.exe chính thức (win-x64, đúng phiên bản Node đang build) + scripts/exe/launcher.js.
// Người dùng không cần cài Node. better-sqlite3 (addon Node-API) chỉ giữ prebuild win32-x64.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skipBuild = process.argv.includes('--skip-build');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const name = `hr-manager-${version}-win-x64`;
const out = path.join(root, 'release', name);
const releaseSrc = path.join(root, 'release', `hr-manager-${version}`);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-exe-'));

const fail = (m) => (process.stderr.write(`${m}\n`), process.exit(1));
const run = (cmd, args, cwd = root) => {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) fail(`Lệnh thất bại: ${cmd} ${args.join(' ')}`);
};
const step = (m) => process.stdout.write(`\n==> ${m}\n`);

if (Number(process.versions.node.split('.')[0]) < 22) fail('Cần Node 22 trở lên để build.');

step('Tạo bản release (thư mục, không nén)');
run('node', ['scripts/build-release.mjs', '--no-zip', ...(skipBuild ? ['--skip-build'] : [])]);

step(`Tải node.exe ${process.version} win-x64`);
const nodeExe = path.join(work, 'node.exe');
const res = await fetch(`https://nodejs.org/dist/${process.version}/win-x64/node.exe`);
if (!res.ok) fail(`Không tải được node.exe: HTTP ${res.status}`);
fs.writeFileSync(nodeExe, Buffer.from(await res.arrayBuffer()));

step('Tạo HR-Manager.exe (Node SEA)');
const seaConfig = path.join(work, 'sea-config.json');
const blob = path.join(work, 'launcher.blob');
fs.writeFileSync(seaConfig, JSON.stringify({ main: path.join(root, 'scripts', 'exe', 'launcher.js'), output: blob, disableExperimentalSEAWarning: true }));
run(process.execPath, ['--experimental-sea-config', seaConfig]);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const exe = path.join(out, 'HR-Manager.exe');
fs.copyFileSync(nodeExe, exe);
run('npx', ['--yes', 'postject@1.0.0-alpha.6', exe, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2']);

step('Ghép thư mục app\\');
const app = path.join(out, 'app');
for (const rel of ['backend/dist', 'frontend/dist', 'node_modules', 'backend/node_modules', 'package.json']) {
  const src = path.join(releaseSrc, rel);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(app, rel), { recursive: true, verbatimSymlinks: true });
}
const prebuilds = path.join(app, 'node_modules', 'better-sqlite3', 'prebuilds');
if (!fs.existsSync(path.join(prebuilds, 'win32-x64.node'))) fail('Thiếu better-sqlite3 prebuilds/win32-x64.node');
for (const f of fs.readdirSync(prebuilds)) if (f !== 'win32-x64.node') fs.rmSync(path.join(prebuilds, f));
fs.rmSync(path.join(app, 'node_modules', 'node-windows'), { recursive: true, force: true });
for (const doc of ['ADMIN-GUIDE.md']) if (fs.existsSync(path.join(releaseSrc, doc))) fs.copyFileSync(path.join(releaseSrc, doc), path.join(out, doc));
fs.copyFileSync(path.join(root, 'scripts', 'exe', 'HUONG-DAN.txt'), path.join(out, 'HUONG-DAN.txt'));

step('Nén zip');
const zip = new JSZip();
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(out)) zip.file(`${name}/${path.relative(out, f).split(path.sep).join('/')}`, fs.createReadStream(f), { unixPermissions: 0o755 });
const zipPath = path.join(root, 'release', `${name}.zip`);
await new Promise((ok, bad) => zip.generateNodeStream({ type: 'nodebuffer', streamFiles: true, compression: 'DEFLATE' }).pipe(fs.createWriteStream(zipPath)).on('finish', ok).on('error', bad));
fs.rmSync(work, { recursive: true, force: true });
process.stdout.write(`\nXong: ${zipPath}\n`);

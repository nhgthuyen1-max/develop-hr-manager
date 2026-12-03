#!/usr/bin/env node
// Đóng gói bản phát hành: release/hr-manager-<phiên bản>/ và .zip (PLAN 5.8).
//   npm run release                 build backend + frontend, cài node_modules production, nén zip
//   node scripts/build-release.mjs --skip-build   dùng backend/dist và frontend/dist hiện có
//   node scripts/build-release.mjs --no-zip       chỉ tạo thư mục
//
// node_modules được cài theo package-lock.json của repo (chỉ phụ thuộc production của backend + node-windows
// cho service). better-sqlite3 là addon Node-API đi kèm sẵn prebuilds cho win32-x64 nên bản release tạo trên
// Linux/macOS vẫn chạy trên Windows, không cần compiler.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const NODE_WINDOWS_VERSION = '1.0.0-beta.8';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const unknown = [...args].filter((arg) => !['--skip-build', '--no-zip'].includes(arg));
if (unknown.length > 0) fail(`Tham số không hợp lệ: ${unknown.join(' ')}\nCách dùng: build-release.mjs [--skip-build] [--no-zip]`);

const rootPackage = readJson(path.join(root, 'package.json'));
const releaseName = `hr-manager-${rootPackage.version}`;
const releaseRoot = path.join(root, 'release');
const releaseDir = path.join(releaseRoot, releaseName);
const zipPath = path.join(releaseRoot, `${releaseName}.zip`);
const installDir = path.join(releaseRoot, '.install-tmp');

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) fail(`Lệnh thất bại (${result.status ?? result.signal}): ${command} ${commandArgs.join(' ')}`);
}

function step(message) {
  process.stdout.write(`\n==> ${message}\n`);
}

function requireDir(dir, hint) {
  if (!fs.existsSync(path.join(dir, hint))) fail(`Thiếu ${path.relative(root, path.join(dir, hint))}. Chạy "npm run build" trước hoặc bỏ --skip-build.`);
}

/** Tệp .cmd phải dùng CRLF, nếu không cmd.exe có thể nhảy sai nhãn (goto/call). */
function copyScripts(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const source = path.join(from, name);
    const target = path.join(to, name);
    if (name.endsWith('.cmd')) fs.writeFileSync(target, fs.readFileSync(source, 'utf8').replace(/\r?\n/g, '\r\n'));
    else fs.copyFileSync(source, target);
  }
}

/** Cài vào installDir; npm có thể đặt một số gói riêng của backend ở backend/node_modules (xung đột phiên bản khi hoist). */
function installProductionModules() {
  fs.rmSync(installDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(installDir, 'backend'), { recursive: true });
  fs.mkdirSync(path.join(installDir, 'frontend'), { recursive: true });
  fs.copyFileSync(path.join(root, 'package.json'), path.join(installDir, 'package.json'));
  fs.copyFileSync(path.join(root, 'package-lock.json'), path.join(installDir, 'package-lock.json'));
  fs.copyFileSync(path.join(root, 'frontend', 'package.json'), path.join(installDir, 'frontend', 'package.json'));
  const backendPackage = readJson(path.join(root, 'backend', 'package.json'));
  backendPackage.dependencies['node-windows'] = NODE_WINDOWS_VERSION;
  fs.writeFileSync(path.join(installDir, 'backend', 'package.json'), `${JSON.stringify(backendPackage, null, 2)}\n`);
  run('npm', ['install', '--omit=dev', '--workspace', 'backend', '--ignore-scripts', '--no-audit', '--no-fund'], installDir);
  const modules = path.join(installDir, 'node_modules');
  // Liên kết workspace trỏ về thư mục nguồn, không có ý nghĩa trong bản release.
  fs.rmSync(path.join(modules, '@hr-manager'), { recursive: true, force: true });
}

function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
  });
}

async function writeZip() {
  const zip = new JSZip();
  for (const relative of listFiles(releaseDir)) {
    const stat = fs.statSync(path.join(releaseDir, relative));
    zip.file(`${releaseName}/${relative.split(path.sep).join('/')}`, fs.createReadStream(path.join(releaseDir, relative)), { date: stat.mtime });
  }
  await new Promise((resolve, reject) => {
    zip
      .generateNodeStream({ type: 'nodebuffer', streamFiles: true, compression: 'DEFLATE', compressionOptions: { level: 6 } })
      .pipe(fs.createWriteStream(zipPath))
      .on('finish', resolve)
      .on('error', reject);
  });
}

function gitCommit() {
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : 'không rõ';
}

async function main() {
  if (!args.has('--skip-build')) {
    step('Build frontend + backend');
    run('npm', ['run', 'build'], root);
  }
  requireDir(path.join(root, 'backend'), 'dist/server.js');
  requireDir(path.join(root, 'frontend'), 'dist/index.html');

  step(`Tạo thư mục ${path.relative(root, releaseDir)}`);
  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.rmSync(zipPath, { force: true });
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.cpSync(path.join(root, 'backend', 'dist'), path.join(releaseDir, 'backend', 'dist'), { recursive: true });
  fs.cpSync(path.join(root, 'frontend', 'dist'), path.join(releaseDir, 'frontend', 'dist'), { recursive: true });
  copyScripts(path.join(root, 'scripts', 'windows'), path.join(releaseDir, 'scripts', 'windows'));
  fs.copyFileSync(path.join(root, 'backend', '.env.example'), path.join(releaseDir, '.env.example'));
  for (const doc of ['INSTALL-WINDOWS.md', 'ADMIN-GUIDE.md']) {
    const source = path.join(root, 'docs', doc);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(releaseDir, doc));
  }
  fs.writeFileSync(
    path.join(releaseDir, 'package.json'),
    `${JSON.stringify({ name: 'hr-manager', version: rootPackage.version, private: true, scripts: { start: 'node backend/dist/server.js' } }, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(releaseDir, 'RELEASE.txt'),
    `HR Manager ${rootPackage.version}\nBuild: ${new Date().toISOString()}\nCommit: ${gitCommit()}\nNode (máy build): ${process.version}\n`,
  );

  step('Cài node_modules production (theo package-lock.json)');
  installProductionModules();
  for (const relative of ['node_modules', path.join('backend', 'node_modules')]) {
    const source = path.join(installDir, relative);
    if (fs.existsSync(source)) fs.cpSync(source, path.join(releaseDir, relative), { recursive: true, verbatimSymlinks: true });
  }
  fs.rmSync(installDir, { recursive: true, force: true });

  if (args.has('--no-zip')) {
    step('Bỏ qua nén zip (--no-zip)');
  } else {
    step(`Nén ${path.relative(root, zipPath)}`);
    await writeZip();
  }
  process.stdout.write(`\nXong: ${releaseDir}${args.has('--no-zip') ? '' : `\n      ${zipPath}`}\n`);
}

main().catch((error) => fail(error instanceof Error ? error.stack : String(error)));

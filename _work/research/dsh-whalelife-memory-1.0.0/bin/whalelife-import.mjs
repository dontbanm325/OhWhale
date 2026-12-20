#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  autoDiscoverWhaleLifeRoot,
  callWhaleLifeRestore,
  inspectWhaleLifeRoot,
  mergeArchiveIntoWhaleLife,
  readMemoryArchive,
} from '../lib/whalelife.js';

function usage() {
  return [
    'Usage: whalelife-memory-import <file.whalemem> --root <WhaleLifeRoot> [options]',
    '',
    'Options:',
    '  --root <dir>       WhaleLife 项目/实例根目录（含 config/config.json 与 memory/index.json）',
    '  --url <url>        WhaleLife 控制台地址（默认取根目录配置里的 web.port）',
    '  --password <pw>    WhaleLife 访问密码（也可用环境变量 WHALELIFE_PASSWORD）',
    '  --no-restore       只把合并后的备份安装到 backups/memory，不调用 /api/memory/restore',
    '  --help             显示帮助',
  ].join('\n');
}

function parseArgs(argv) {
  const args = { file: '', root: '', url: '', password: process.env.WHALELIFE_PASSWORD ?? '', restore: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--no-restore') args.restore = false;
    else if (arg === '--root') args.root = argv[++i] ?? '';
    else if (arg === '--url') args.url = argv[++i] ?? '';
    else if (arg === '--password') args.password = argv[++i] ?? '';
    else if (arg.startsWith('-')) throw new Error(`未知参数：${arg}`);
    else if (!args.file) args.file = arg;
    else throw new Error(`多余的参数：${arg}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }
  if (!args.file) throw new Error('缺少 .whalemem 记忆文件路径');
  const archive = await readMemoryArchive(await readFile(resolve(args.file)));
  const root = args.root || autoDiscoverWhaleLifeRoot()?.root;
  if (!root) throw new Error('未找到 WhaleLife 根目录，请用 --root 指定');
  const target = await inspectWhaleLifeRoot(root);
  const merged = await mergeArchiveIntoWhaleLife({ archive, whaleLifeRoot: target.root });
  let restored = false;
  let restoreResult = null;
  let apiError = '';
  if (args.restore) {
    try {
      restoreResult = await callWhaleLifeRestore(args.url || target.origin, {
        password: args.password,
        backupId: merged.backupId,
      });
      restored = true;
    } catch (error) {
      apiError = String(error?.message ?? error);
    }
  }
  console.log(JSON.stringify({
    ok: true,
    archive: { id: archive.manifest.id, sessions: archive.bridge.counts?.sessions ?? null, facts: archive.bridge.counts?.facts ?? null },
    merged,
    restored,
    restoreResult,
    ...(apiError ? { apiError } : {}),
    consoleUrl: target.consoleUrl,
  }, null, 2));
  if (!restored && args.restore) {
    console.error(`备份已安装到 ${merged.backupDir}。WhaleLife API 恢复未完成：${apiError || '未知错误'}。启动 WhaleLife 后可在“记忆管理 → 备份与恢复”中恢复备份 ${merged.backupId}。`);
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error?.message ?? String(error));
  process.exitCode = 1;
});

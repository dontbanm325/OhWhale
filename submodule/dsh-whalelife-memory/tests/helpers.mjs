import { mkdtemp, rm, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';

export async function temporaryDirectory(prefix = 'dsh-whalelife-memory-') {
  const directory = await mkdtemp(resolve(tmpdir(), prefix));
  return {
    path: directory,
    async cleanup() {
      const resolved = resolve(directory);
      if (!resolved.startsWith(resolve(tmpdir()) + sep)) throw new Error('拒绝清理临时目录之外的路径');
      const info = await lstat(resolved);
      if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('临时目录状态异常，拒绝清理');
      await rm(resolved, { recursive: true, force: true });
    },
  };
}

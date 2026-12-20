import test from 'node:test';
import assert from 'node:assert/strict';
import { createZip, readZip } from '../lib/zip.js';

test('ZIP round-trip preserves UTF-8 paths, binary data and empty files', () => {
  const binary = Buffer.from(Array.from({ length: 4096 }, (_, index) => (index * 37) % 256));
  const archive = createZip([
    { path: 'data/中文/记录.txt', data: '你好，WhaleLife\n'.repeat(20) },
    { path: 'manifest.json', data: '{"version":1}\n' },
    { path: 'data/binary.bin', data: binary },
    { path: 'data/empty', data: Buffer.alloc(0) },
  ], { mtime: new Date('2026-12-18T02:00:00Z') });
  const files = readZip(archive);
  assert.equal(files.size, 4);
  assert.equal(files.get('data/中文/记录.txt').toString('utf8'), '你好，WhaleLife\n'.repeat(20));
  assert.deepEqual(files.get('data/binary.bin'), binary);
  assert.equal(files.get('data/empty').length, 0);
  assert.equal(files.get('manifest.json').toString('utf8'), '{"version":1}\n');
});

test('ZIP rejects CRC tampering and path traversal entries', () => {
  const archive = createZip([{ path: 'data/a.txt', data: 'abcdef'.repeat(50) }]);
  const tampered = Buffer.from(archive);
  const central = tampered.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.ok(central > 0);
  tampered[central + 16] ^= 0xff;
  assert.throws(() => readZip(tampered), /CRC 校验失败/);

  assert.throws(() => createZip([{ path: '../escape.txt', data: 'x' }]), /不安全/);
  assert.throws(() => createZip([{ path: '/absolute.txt', data: 'x' }]), /绝对路径/);

  const traversal = createZip([{ path: 'data/aa.txt', data: 'x' }]);
  const replaced = traversal.toString('latin1').replaceAll('data/aa.txt', '../x/aa.txt');
  assert.throws(() => readZip(Buffer.from(replaced, 'latin1')), /不安全|CRC|目录/);
});

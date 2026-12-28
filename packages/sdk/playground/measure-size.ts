import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite';

// Run with: npm run size -w bugreplay-sdk
// Builds the SDK the way a website would and fails if it grows too much.
const LIMIT_KB = 32;

const result = (await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: true,
    // Not 'es': Vite keeps the whitespace in that format, because it expects a second build.
    lib: {
      entry: path.join(import.meta.dirname, '../src/index.ts'),
      formats: ['iife'],
      name: 'BugReplay',
    },
  },
})) as Rolldown.RolldownOutput[];

const code = result[0]!.output.map((file) => (file.type === 'chunk' ? file.code : '')).join('');
const kilobytes = (bytes: number) => (bytes / 1024).toFixed(1);
const compressed = gzipSync(code).length;
console.log(`SDK: ${kilobytes(code.length)} KB, ${kilobytes(compressed)} KB compressed`);

if (code.includes('ZodError')) throw new Error('Zod must not be part of the SDK');
if (compressed > LIMIT_KB * 1024) throw new Error(`Larger than the limit of ${LIMIT_KB} KB`);

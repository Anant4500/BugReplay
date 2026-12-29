import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { build } from 'vite';

// Run with: npm run package -w bugreplay-sdk
// Creates the folder "package" with exactly the files that go to npm. Our own workspace uses the TypeScript
// source directly, so the two need different package.json files.
const root = path.join(import.meta.dirname, '..');
const out = path.join(root, 'package');
const source = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
  name: string;
  version: string;
  description: string;
  dependencies: Record<string, string>;
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out);

await build({
  configFile: false,
  logLevel: 'error',
  build: {
    outDir: out,
    emptyOutDir: false,
    minify: false,
    lib: {
      entry: path.join(root, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
    },
    // rrweb stays a dependency, so a website can update it. Our shared limits become part of the file.
    rolldownOptions: { external: Object.keys(source.dependencies) },
  },
});

// Only the types that users need. They import nothing from other packages.
const types = path.join(out, 'types');
const tsc = path.join(root, '../../node_modules/typescript/bin/tsc');
const result = spawnSync(
  process.execPath,
  [
    tsc,
    '--project',
    path.join(root, 'tsconfig.json'),
    ...['--noEmit', 'false', '--declaration', '--emitDeclarationOnly'],
    ...['--rewriteRelativeImportExtensions', '--rootDir', path.join(root, '../..')],
    ...['--outDir', types],
  ],
  { stdio: 'inherit' },
);
if (result.status !== 0) throw new Error('The types could not be created');
for (const file of ['index.d.ts', 'options.d.ts']) {
  const text = readFileSync(path.join(types, 'packages/sdk/src', file), 'utf8');
  writeFileSync(path.join(out, file), text.replace(/(from '\.\/\w+)\.ts'/g, "$1.js'"));
}
rmSync(types, { recursive: true });

const { name, version, description, dependencies } = source;
const repository = 'https://github.com/Anant4500/BugReplay';
writeFileSync(
  path.join(out, 'package.json'),
  `${JSON.stringify(
    {
      name,
      version,
      description,
      license: 'MIT',
      type: 'module',
      exports: { '.': { types: './index.d.ts', default: './index.js' } },
      types: './index.d.ts',
      sideEffects: false,
      dependencies,
      keywords: ['session-replay', 'error-tracking', 'debugging', 'rrweb'],
      homepage: `${repository}#readme`,
      repository: { type: 'git', url: `git+${repository}.git`, directory: 'packages/sdk' },
      bugs: `${repository}/issues`,
    },
    null,
    2,
  )}\n`,
);
cpSync(path.join(root, 'README.md'), path.join(out, 'README.md'));
cpSync(path.join(root, '../../LICENSE'), path.join(out, 'LICENSE'));
console.log(`Ready: ${path.relative(process.cwd(), out)}`);

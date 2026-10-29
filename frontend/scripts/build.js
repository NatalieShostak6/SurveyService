// Лабораторна робота №2, пункт 2a: крок Build для frontend.
//
// Статика не потребує транспіляції, тому «збірка» тут — це packaging:
// вміст public/ збирається в dist/ разом із файлом build-info.json.
// Саме dist/ у CI завантажується як артефакт збірки.
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'public');
const target = join(root, 'dist');

const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

// Версія образу приходить із CI або зі скрипта збірки (лабораторна №3),
// локально підставляється версія з package.json
const version = process.env.APP_VERSION ?? pkg.version;

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });

await writeFile(
  join(target, 'build-info.json'),
  `${JSON.stringify({ version, builtAt: new Date().toISOString() }, null, 2)}\n`,
  'utf8',
);

// Короткий звіт, щоб у логах CI було видно, що саме спакували
const files = await readdir(target);
let total = 0;
for (const file of files) {
  const info = await stat(join(target, file));
  if (info.isFile()) total += info.size;
}

console.log(`[frontend] зібрано ${files.length} файлів, ${(total / 1024).toFixed(1)} КБ`);
console.log(`[frontend] версія: ${version}`);

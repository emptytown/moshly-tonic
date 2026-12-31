// Every text of the interface has its Portuguese in src/lib/pt.ts, with the same {values}. Run with `pnpm check:lang`.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';

const src = join(dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => {
  const code = readFileSync(file, 'utf8'), { program, errors } = parseSync(file, code);
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  return { code, program };
};
const each = (node, visit) => {
  if (Array.isArray(node)) { node.forEach((child) => each(child, visit)); return; }
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key in node) if (node[key] && typeof node[key] === 'object') each(node[key], visit);
};
const textOf = (node) => (node.type === 'Literal' && typeof node.value === 'string' ? node.value : null);

const portuguese = new Map();
each(read(join(src, 'lib/pt.ts')).program, (node) => {
  if (node.type === 'Property' && textOf(node.value) !== null) portuguese.set(textOf(node.key) ?? node.key.name, textOf(node.value));
});

const used = new Map();
for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
  // The files shared with every tool bring their own texts.
  if (!/\.tsx?$/.test(entry.name) || /^moshly.*\.ts$/.test(entry.name)) continue;
  const file = join(entry.parentPath, entry.name), { code, program } = read(file);
  each(program, (node) => {
    // t() is a text of Tonic; said() marks one that comes from the engine (lib/engineText.ts).
    if (node.type !== 'CallExpression' || !['t', 'said'].includes(node.callee.name) || !node.arguments.length) return;
    const text = textOf(node.arguments[0]);
    if (text !== null && !used.has(text)) used.set(text, `${relative(src, file)}:${code.slice(0, node.start).split('\n').length}`);
  });
}

const values = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
const wrong = [...used].flatMap(([text, where]) => (!portuguese.has(text) ? [`${where}  no Portuguese for: ${text}`] : values(text) !== values(portuguese.get(text)) ? [`${where}  other {values} in: ${portuguese.get(text)}`] : []));
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`${used.size} texts, all in Portuguese.`);
if (process.argv.includes('--unused')) console.log([...portuguese.keys()].filter((text) => !used.has(text)).join('\n'));

import { build } from 'esbuild';
import { Resvg } from '@resvg/resvg-js';
import { zipSync } from 'fflate';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const files = {};
for (const file of ['manifest.json', 'engine.html', 'popup.html', 'popup.css', 'studio.html', 'studio.css', 'review.html', 'review.css']) {
  files[file] = await readFile('src/' + file);
}
const logo = files['popup.html'].toString().match(/<svg class="logo"[^]*?<\/svg>/)[0]
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replaceAll('currentColor', '#53edbf');
for (const width of [16, 32, 48, 128]) {
  files['icon' + width + '.png'] = new Resvg(logo, { fitTo: { mode: 'width', value: width } }).render().asPng();
}
const scripts = await build({
  entryPoints: ['background', 'content', 'board-reader', 'engine', 'popup', 'studio', 'review'].map(n => 'src/' + n + '.js'),
  bundle: true, target: 'chrome116', outdir: 'dist', write: false, legalComments: 'inline',
});
for (const script of scripts.outputFiles) files[script.path.split(/[\\/]/).pop()] = script.contents;
for (const suffix of ['js', 'wasm']) {
  const file = 'stockfish-18-lite-single.' + suffix;
  files[file] = await readFile('node_modules/stockfish/bin/' + file);
}
files['LICENSE.txt'] = await readFile('LICENSE');
files['chess.js-LICENSE.txt'] = await readFile('node_modules/chess.js/LICENSE');
files['NOTICES.txt'] = await readFile('NOTICES.md');
await mkdir('dist', { recursive: true });
for (const [name, content] of Object.entries(files)) await writeFile('dist/' + name, content);

const { version } = JSON.parse(files['manifest.json']);
const name = 'ChessBestMove-v' + version + '.zip';
await writeFile(name, zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) }));
console.log('Extensão em dist/ e ' + name);

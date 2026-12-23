import { Chess } from 'chess.js';
import { writeFile } from 'node:fs/promises';

// The five CC0 source tables live in the repository root. Only this explicit
// regeneration step needs the network. Building and reviewing use the snapshot.
const revision = '48a8c0e733facfdc9a3723fe882e51ec28014074';
const source = 'https://raw.githubusercontent.com/lichess-org/chess-openings/' + revision;
const epd = fen => fen.split(' ', 4).join(' ');
const openings = [];
const names = new Map();
for (const volume of 'abcde') {
  const response = await fetch(source + '/' + volume + '.tsv');
  if (!response.ok) throw new Error(volume + '.tsv: ' + response.status);
  const [header, ...rows] = (await response.text()).trim().split(/\r?\n/);
  if (header !== 'eco\tname\tpgn') throw new Error('Unexpected header in ' + volume + '.tsv');
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const board = new Chess();
    const path = pgn.replace(/\d+\. /g, '').split(' ').map(san => epd(board.move(san).after));
    openings.push(path);
    names.set(path.at(-1), [eco, name]);
  }
}

// Label unnamed intermediate positions with the last opening already reached.
// Never reveal a variation that depends on a move yet to be played.
const positions = [{ [epd(new Chess().fen())]: [] }];
for (const path of openings) {
  let label;
  for (const [index, position] of path.entries()) {
    label = names.get(position) || label;
    if (!label) throw new Error('Missing opening for ' + position);
    const layer = positions[index + 1] ??= {};
    layer[position] ??= label;
  }
}
const layers = positions.map(layer => {
  const rows = Object.keys(layer).sort().map(key => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(layer[key]));
  return '{\n' + rows.join(',\n') + '\n}';
});
await writeFile(new URL('../src/opening-data.json', import.meta.url), '[' + layers.join(', ') + ']\n');
const unique = new Set(positions.slice(1).flatMap(Object.keys));
console.log(openings.length + ' lines, ' + unique.size + ' unique opening positions');

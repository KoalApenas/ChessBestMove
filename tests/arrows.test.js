import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { arrowGeometry, center } from '../src/arrows.js';

// Sample painted pixels, including the SVG transform, rather than matching
// the commands in the path string.
function painted(from, to, manual) {
  const { d, transform } = arrowGeometry(from, to, { manual });
  const { pixels, width } = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
    <path transform="${transform}" d="${d}"/>
  </svg>`, { font: { loadSystemFonts: false } }).render();
  return (x, y) => pixels[4 * (width * Math.floor(y) + Math.floor(x)) + 3] > 128;
}

for (const manual of [false, true]) {
  const kind = manual ? 'annotation' : 'hint';
  test(kind + ' follows the two-square leg first on all eight knight jumps in both orientations', () => {
    for (const flipped of [false, true]) {
      const origin = center('d4', flipped);
      const [x, y] = origin;
      for (const square of ['b3', 'b5', 'c2', 'c6', 'e2', 'e6', 'f3', 'f5']) {
        const target = center(square, flipped);
        const [tx, ty] = target;
        const ink = painted(origin, target, manual);
        const [bx, by] = Math.abs(tx - x) === 200 ? [tx, y] : [x, ty];
        const label = `d4${square}, flipped=${flipped}`;
        assert.ok(ink((x + bx) / 2, (y + by) / 2), 'long leg ' + label);
        assert.ok(ink(bx, by), 'bend ' + label);
        assert.ok(ink((bx + tx) / 2, (by + ty) / 2), 'short leg ' + label);
        assert.ok(!ink((x + tx) / 2, (y + ty) / 2), 'no diagonal ' + label);
        const dx = Math.sign(tx - bx), dy = Math.sign(ty - by);
        assert.ok(ink(tx - 30 * dx + 14 * dy, ty - 30 * dy + 14 * dx), 'arrowhead ' + label);
        assert.ok(ink(tx - 5 * dx, ty - 5 * dy), 'tip ' + label);
        assert.ok(!ink(tx + 5 * dx, ty + 5 * dy), 'ends at target ' + label);
      }
    }
  });

  test(kind + ' stays straight for other displacements, including longer 2:1 diagonals', () => {
    for (const move of ['e2e4', 'e1g1', 'a1h8', 'f8c5', 'a7a8', 'g7h8', 'd4f8', 'e5f8']) {
      const from = center(move.slice(0, 2));
      const to = center(move.slice(2));
      const ink = painted(from, to, manual);
      assert.ok(ink((from[0] + to[0]) / 2, (from[1] + to[1]) / 2), move);
    }
  });
}

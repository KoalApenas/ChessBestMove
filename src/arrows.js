const SVG = 'http://www.w3.org/2000/svg';
function shape(tag, attributes) {
  const element = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export function center(square, flipped) {
  const file = square.charCodeAt(0) - 97;
  const row = 8 - Number(square[1]);
  return [file, row].map(index => (flipped ? 7 - index : index) * 100 + 50);
}

export function drawArrows(host, moves, flipped, language = 'pt') {
  host.querySelector('svg[data-cbm]')?.remove();
  if (!moves.length) return;
  const svg = shape('svg', { viewBox: '0 0 800 800', 'data-cbm': '', 'aria-hidden': true });
  svg.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none;z-index:3';
  const overlap = moves[0].slice(0, 4) === moves[1]?.slice(0, 4);
  for (const [index, move] of moves.slice(0, 2).entries()) {
    const [x, y] = center(move.slice(0, 2), flipped);
    const [tx, ty] = center(move.slice(2, 4), flipped);
    const angle = Math.atan2(ty - y, tx - x) * 180 / Math.PI;
    const length = Math.hypot(tx - x, ty - y);
    const color = index === 0 ? '#18edb3' : '#15cfff';
    const group = shape('g', {
      'data-move': move, opacity: index ? '0.25' : '1',
      transform: 'translate(' + (overlap ? (index ? 21 : -21) : 0) + ' 0)',
    });
    group.append(shape('path', {
      transform: 'translate(' + x + ' ' + y + ') rotate(' + angle + ')',
      d: 'M12 -8 H' + (length - 37) + ' v-15 L' + length + ' 0 l-37 23 v-15 H12 a8 8 0 0 1 0 -16Z',
      fill: color, stroke: '#083243', 'stroke-width': 3, 'stroke-linejoin': 'round',
    }));
    if (move[4]) {
      const label = shape('text', { x: tx, y: ty - 22, 'text-anchor': 'middle',
        'font-size': 30, 'font-weight': 800, fill: color, stroke: '#083243',
        'stroke-width': 5, 'paint-order': 'stroke' });
      label.textContent = language === 'en' ? move[4].toUpperCase() : { q: 'D', r: 'T', b: 'B', n: 'C' }[move[4]];
      group.append(label);
    }
    svg.prepend(group);
  }
  host.append(svg);
}

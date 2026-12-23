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

// Both computer hints and hand-drawn arrows use a 100-unit square.
export function arrowGeometry([x, y], [tx, ty], { manual = false } = {}) {
  const dx = tx - x, dy = ty - y;
  const origin = `translate(${x} ${y})`;
  const [start, halfWidth, head, depth] = manual ? [8, 9, 25, 42] : [12, 8, 23, 37];
  const tail = `H${start} a${halfWidth} ${halfWidth} 0 0 1 0 -${2 * halfWidth}Z`;
  const shaft = `M${start} -${halfWidth}`;
  if (Math.max(Math.abs(dx), Math.abs(dy)) === 200 && Math.min(Math.abs(dx), Math.abs(dy)) === 100) {
    // Draw two squares right and one down. Mirror and swap axes to cover
    // every knight jump. One closed outline keeps the bend free of seams.
    const axes = Math.abs(dx) === 200
      ? `${Math.sign(dx)} 0 0 ${Math.sign(dy)}`
      : `0 ${Math.sign(dy)} ${Math.sign(dx)} 0`;
    const base = 100 - depth;
    return {
      transform: `${origin} matrix(${axes} 0 0)`,
      d: `${shaft} H200 a${halfWidth} ${halfWidth} 0 0 1 ${halfWidth} ${halfWidth}` +
        ` V${base} H${200 + head} L200 100 L${200 - head} ${base} H${200 - halfWidth} V${halfWidth} ${tail}`,
    };
  }
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const length = Math.hypot(dx, dy);
  const base = length - depth;
  return {
    transform: `${origin} rotate(${angle})`,
    d: `${shaft} H${base} V-${head} L${length} 0 L${base} ${head} V${halfWidth} ${tail}`,
  };
}

export function drawArrows(host, moves, flipped, language = 'pt') {
  host.querySelector('svg[data-cbm]')?.remove();
  if (!moves.length) return;
  const svg = shape('svg', { viewBox: '0 0 800 800', 'data-cbm': '', 'aria-hidden': true });
  svg.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none;z-index:3';
  const overlap = moves[0].slice(0, 4) === moves[1]?.slice(0, 4);
  for (const [index, move] of moves.slice(0, 2).entries()) {
    const from = center(move.slice(0, 2), flipped);
    const to = center(move.slice(2, 4), flipped);
    const color = index === 0 ? '#18edb3' : '#15cfff';
    const group = shape('g', {
      'data-move': move, opacity: index ? '0.25' : '1',
      transform: 'translate(' + (overlap ? (index ? 21 : -21) : 0) + ' 0)',
    });
    group.append(shape('path', {
      ...arrowGeometry(from, to),
      fill: color, stroke: '#083243', 'stroke-width': 3, 'stroke-linejoin': 'round',
    }));
    if (move[4]) {
      const [tx, ty] = to;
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

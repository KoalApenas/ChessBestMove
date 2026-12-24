// Original pieces share the page's SVG symbols. Alternate sets are packaged
// locally, so changing themes never sends a position to a third party.
export function pieceIcon({ type, color }, set = 'default') {
  if (set !== 'default') {
    const image = document.createElement('img');
    image.src = 'pieces/' + set + '/' + color + type.toUpperCase() + '.svg';
    image.className = 'piece ' + color;
    image.alt = '';
    image.draggable = false;
    return image;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#piece-' + type);
  svg.setAttribute('class', 'piece ' + color);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

let audio;
// Synthesize a short wooden click. A capture has two impacts and check
// adds a higher, softer note. Create the context only on user interaction.
export function playSound(kind, volume = 0.5) {
  if (!volume || !globalThis.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    function tap(frequency, delay, strength, duration) {
      const when = audio.currentTime + delay;
      const source = audio.createOscillator();
      const gain = audio.createGain();
      source.type = 'triangle';
      source.frequency.setValueAtTime(frequency, when);
      source.frequency.exponentialRampToValueAtTime(frequency * .58, when + duration);
      gain.gain.setValueAtTime(.0001, when);
      gain.gain.linearRampToValueAtTime(volume * strength, when + .002);
      gain.gain.exponentialRampToValueAtTime(.0001, when + duration);
      source.connect(gain).connect(audio.destination);
      source.start(when);
      source.stop(when + duration);
    }
    tap(520, 0, .32, .084);
    tap(1110, 0, .13, .043);
    if (kind.startsWith('capture')) {
      tap(302, .05, .48, .16);
      tap(874, .05, .23, .064);
    }
    if (kind.endsWith('check')) tap(1240, .14, .17, .21);
  } catch {
    // Audio may be disabled by the browser. Board interaction still works.
  }
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const duration = settings => settings.animations && !reduced.matches ? 225 / settings.animationSpeed : 0;

export function stopEffects(board) {
  for (const animation of board.getAnimations({ subtree: true })) {
    if (animation.id === 'chess-move') animation.cancel();
  }
  for (const node of board.querySelectorAll('.departing, .impact')) node.remove();
}

// Called with a validated move after painting its resulting board.
export function playEffects(board, move, settings, dropped = false) {
  stopEffects(board);
  if (settings.audio) {
    const sound = move.captured ? 'capture' : 'move';
    playSound(sound + (/[+#]$/.test(move.san) ? '-check' : ''), settings.volume);
  }
  const ms = duration(settings);
  if (!ms) return;
  const cell = name => board.querySelector('[data-square="' + name + '"]');
  function slide(from, to) {
    if (from === to) return;
    const origin = cell(from);
    const target = cell(to);
    const dx = origin.offsetLeft - target.offsetLeft;
    const dy = origin.offsetTop - target.offsetTop;
    const piece = target.querySelector('.piece');
    piece?.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.03)', zIndex: 3 },
      { transform: 'translate(0,0) scale(1)', zIndex: 3 },
    ], { id:'chess-move', duration:ms, easing:'cubic-bezier(.21,.58,.28,1)' });
  }
  if (!dropped) slide(move.from, move.to);
  if (move.rookFrom) {
    // Chess960 uses the rook as the drop target. Either piece may stay
    // put, and the king and rook can even exchange squares.
    if (dropped) slide(move.rookFrom, move.to);
    slide(move.rookFrom, move.rookTo);
  } else if (move.san.startsWith('O-O')) {
    const long = move.san.startsWith('O-O-O');
    slide((long ? 'a' : 'h') + move.from[1], (long ? 'd' : 'f') + move.from[1]);
  }
  if (!move.captured) return;
  const at = move.isEnPassant() ? move.to[0] + move.from[1] : move.to;
  const square = cell(at);
  const victim = pieceIcon({ type:move.captured, color:move.color === 'w' ? 'b' : 'w' }, settings.pieceSet);
  victim.classList.add('departing');
  const ring = document.createElement('span');
  ring.className = 'impact';
  square.append(victim, ring);
  // Keep the captured piece clear of the incoming one and inside the
  // board on edge files, including when the board is flipped.
  const rightEdge = square.offsetLeft + square.offsetWidth >= board.clientWidth - 1;
  const direction = square.offsetLeft <= 1 ? 1 :
    rightEdge || square.offsetLeft <= cell(move.from).offsetLeft ? -1 : 1;
  const lift = square.offsetTop <= 1 ? 1 : -1;
  function transient(node, frames) {
    const animation = node.animate(frames, {
      id:'chess-move', duration:ms * 1.1, delay:dropped ? 0 : ms * .34, fill:'both', easing:'ease-out',
    });
    animation.onfinish = animation.oncancel = () => node.remove();
  }
  transient(victim, [
    { transform:'scale(1)', opacity:1 },
    { transform:`translate(${direction * 42}%, ${lift * 24}%) rotate(${direction * 18}deg) scale(.84)`, opacity:.94, offset:.45 },
    { transform:`translate(${direction * 65}%, ${lift * 7}%) rotate(${direction * 36}deg) scale(.3)`, opacity:0 },
  ]);
  transient(ring, [{transform:'scale(.5)', opacity:1}, {transform:'scale(1.45)', opacity:0}]);
}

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

// Called with a validated chess.js Move after painting its resulting board.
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
  if (move.san.startsWith('O-O')) {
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
  const angle = square.offsetLeft > cell(move.from).offsetLeft ? 14 : -14;
  function transient(node, frames) {
    const animation = node.animate(frames, {
      id:'chess-move', duration:ms * 1.1, delay:dropped ? 0 : ms * .34, fill:'both', easing:'ease-out',
    });
    animation.onfinish = animation.oncancel = () => node.remove();
  }
  transient(victim, [
    { transform:'scale(1)', opacity:1 },
    { transform:'translate(' + angle + '%, -12%) rotate(' + angle + 'deg) scale(.81)', opacity:.75, offset:.36 },
    { transform:'translate(' + angle * 2 + '%, 16%) rotate(' + angle * 2 + 'deg) scale(.28)', opacity:0 },
  ]);
  transient(ring, [{transform:'scale(.35)', opacity:.9}, {transform:'scale(1.3)', opacity:0}]);
}

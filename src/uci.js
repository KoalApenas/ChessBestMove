export function parseLine(text) {
  const info = /^info depth (\d+).*? multipv (\d+) score (cp|mate) (-?\d+) .*?\bpv (.+)$/.exec(text);
  if (!info || /\b(?:upper|lower)bound\b/.test(text)) return null;
  const [, depth, index, unit, raw, variation] = info;
  const pv = variation.trim().split(/\s+/);
  const value = Number(raw);
  const score = unit === 'cp' ? value : Math.sign(value) * (100000 - Math.abs(value));
  return { depth: Number(depth), index: Number(index), score, move: pv[0], pv };
}

// Publish only completed MultiPV batches. In particular a "worst move"
// from an interrupted search must never be the worst of just its top few.
export function collectLines(count, receive) {
  const batch = new Map();
  let depth = 0;
  return text => {
    const line = parseLine(text);
    if (!line || line.depth < depth || line.index < 1 || line.index > count) return;
    if (line.depth > depth) {
      batch.clear();
      depth = line.depth;
    }
    batch.set(line.index, line);
    if (batch.size === count) {
      const lines = [...batch.values()].sort((a, b) => a.index - b.index);
      if (new Set(lines.map(item => item.move)).size === count) receive(lines);
    }
  };
}

export function onlineBest(data, legal) {
  // "ponder" and the second token in "continuation" are the opponent's reply.
  if (data?.success !== true || typeof data.bestmove !== 'string') return null;
  const move = /^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)(?:\s|$)/.exec(data.bestmove)?.[1];
  return legal.has(move) ? move : null;
}

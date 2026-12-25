import { Chess } from 'chess.js';
import { validRating } from './review-data.js';
import { VALUE } from './sacrifice.js';

export const MATE = 90000;

// The neutral slope comes from lichess.org/page/accuracy. Our rating
// adjustment and special labels are estimates, independent of Chess.com.
export function expectedPoints(score, rating) {
  if (Math.abs(score) >= MATE) return score > 0 ? 1 : 0;
  const scale = validRating(rating) ? Math.max(0.65, Math.min(1.4, rating / 1500)) : 1;
  return 1 / (1 + Math.exp(-0.00368208 * scale * score));
}

// Chess.com help article 8572705. Internal keys predate localization.
// 'great' means Ótimo (Excellent) and 'excellent' means Excelente (Great).
export function ordinaryCategory(loss) {
  if (loss === 0) return 'best';
  if (loss <= 0.02) return 'great';
  if (loss <= 0.05) return 'good';
  if (loss <= 0.10) return 'inaccuracy';
  if (loss <= 0.20) return 'mistake';
  return 'blunder';
}

// Check both searches. A high estimate before the move cannot excuse a
// losing position after it, or vice versa. Cap the rating adjustment for
// this check so a big material lead never looks competitive by itself.
function competitive(top, second, after, rating) {
  return top.confirmed !== false && [top.score, second.score, after].every(Number.isFinite) &&
    top.score >= second.score &&
    expectedPoints(Math.min(top.score, after), rating) >= 0.45 &&
    Math.max(expectedPoints(second.score), expectedPoints(second.score, rating)) < 0.75;
}

// Only the first root is eligible, even for beginners and exact MultiPV
// ties. The caller still needs evidence of an actual piece sacrifice.
export function brilliantExclusion({ move, top, second, after, rating, terminal }, board = fen => new Chess(fen)) {
  if (terminal || !second || !top || !move?.lan || top.move === second.move || move.san.endsWith('#')) return 'forced';
  if (move.lan !== top.move) return 'different';
  if (top.confirmed === false) return 'unconfirmed';
  if (!competitive(top, second, after, rating)) {
    return Math.max(expectedPoints(second.score), expectedPoints(second.score, rating)) >= 0.75
      ? 'winning' : 'unsound';
  }
  const gap = expectedPoints(top.score, rating) - expectedPoints(second.score, rating);
  // In an endgame, the runner-up must fall outside the Good band. This
  // includes saving draws and avoids requiring a whole Mistake of loss.
  if (gap > 0.05) return null;
  const army = board(move.before).board().flat();
  const material = army.reduce((sum, p) => sum + (p && !['k','p'].includes(p.type) ? VALUE[p.type] : 0), 0);
  return material <= 2000 ? 'endgame' : null;
}

export function brilliantCandidate(position, board) {
  return brilliantExclusion(position, board) === null;
}

export function criticalMove({ move, top, second, after, rating }) {
  if (!second || move.lan !== top.move || !competitive(top, second, after, rating)) return false;
  const best = expectedPoints(top.score, rating);
  const alternative = expectedPoints(second.score, rating);
  const gap = best - alternative;
  // A unique way to save a draw or convert an advantage can matter even
  // when the gap is slightly smaller than for an ordinary critical move.
  const decisive = (alternative < 0.40 && best >= 0.48) || (alternative <= 0.54 && best >= 0.64);
  return gap > (validRating(rating) && rating < 1200 ? 0.10 : 0.12) || (decisive && gap > 0.08);
}

import { readStorage, writeStorage } from "./storage.js";

const SCORE_KEY = "dino-dash-best";
const LEVELS = ["easy", "medium", "hard"];

/** @typedef {{ easy: number, medium: number, hard: number, avg: number }} BestScores */

/** Normalize per-difficulty records and derive their rounded average.
 * @param {Partial<BestScores>} [scores]
 * @returns {BestScores}
 */
export function createBestScores(scores = {}) {
  const result = {};
  for (const level of LEVELS) {
    const value = Number(scores[level]);
    result[level] = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  }
  result.avg = Math.round(LEVELS.reduce((sum, level) => sum + result[level], 0) / LEVELS.length);
  return result;
}

/** Load records, migrating the previous single-number score into Medium.
 * @returns {BestScores}
 */
export function loadBestScores() {
  const stored = readStorage(SCORE_KEY);
  let scores = {};

  if (stored !== null) {
    try {
      const parsed = JSON.parse(stored);
      if (typeof parsed === "number") {
        // Older versions kept one shared record. Preserve it as the Medium best.
        scores.medium = parsed;
      } else if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        scores = parsed;
      }
    } catch {
      // Ignore malformed score data and recover with clean per-level records.
    }
  }

  const normalized = createBestScores(scores);
  saveBestScores(normalized);
  return normalized;
}

/** Persist a normalized JSON record and return the normalized value.
 * @param {Partial<BestScores>} scores
 * @returns {BestScores}
 */
export function saveBestScores(scores) {
  const normalized = createBestScores(scores);
  writeStorage(SCORE_KEY, JSON.stringify(normalized));
  return normalized;
}

import { Difficulty, PlayerProgress, RunRecord } from '../types/game';

const STORAGE_KEY = 'metro_sprint_progress_v1';

const DEFAULT_PROGRESS: PlayerProgress = {
  highScore: 0,
  bestDistance: 0,
  totalCoins: 0,
  totalRuns: 0,
  recentRuns: [],
  muted: false,
  difficulty: 'STANDARD',
};

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      highScore: typeof parsed.highScore === 'number' ? parsed.highScore : 0,
      bestDistance: typeof parsed.bestDistance === 'number' ? parsed.bestDistance : 0,
      totalCoins: typeof parsed.totalCoins === 'number' ? parsed.totalCoins : 0,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(0, 8) : [],
      muted: Boolean(parsed.muted),
      difficulty:
        parsed.difficulty === 'CHILL' || parsed.difficulty === 'STANDARD' || parsed.difficulty === 'BRISK'
          ? parsed.difficulty
          : 'STANDARD',
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordRunResult(
  current: PlayerProgress,
  score: number,
  distance: number,
  coins: number,
  difficulty: Difficulty
): PlayerProgress {
  const newRun: RunRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    score,
    distance,
    coins,
    difficulty,
    date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  };

  const next: PlayerProgress = {
    ...current,
    highScore: Math.max(current.highScore, score),
    bestDistance: Math.max(current.bestDistance, distance),
    totalCoins: current.totalCoins + coins,
    totalRuns: current.totalRuns + 1,
    recentRuns: [newRun, ...current.recentRuns].slice(0, 8),
  };

  saveProgress(next);
  return next;
}

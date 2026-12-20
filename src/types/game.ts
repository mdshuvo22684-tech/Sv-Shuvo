export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type Difficulty = 'CHILL' | 'STANDARD' | 'BRISK';

export type PowerUpType = 'SHIELD' | 'MAGNET' | 'TURBO';

export interface ActivePowerUps {
  shield: boolean;
  magnetRemaining: number; // seconds
  turboRemaining: number; // seconds
}

export interface HudSnapshot {
  score: number;
  distance: number;
  coins: number;
  speedMultiplier: number;
  combo: number;
  powerUps: ActivePowerUps;
}

export interface RunRecord {
  id: string;
  score: number;
  distance: number;
  coins: number;
  difficulty: Difficulty;
  date: string;
}

export interface PlayerProgress {
  highScore: number;
  bestDistance: number;
  totalCoins: number;
  totalRuns: number;
  recentRuns: RunRecord[];
  muted: boolean;
  difficulty: Difficulty;
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pause, Play, RotateCcw, Shield, Sparkles, Volume2, VolumeX, Zap } from 'lucide-react';
import { GameCanvas } from './components/GameCanvas';
import { RunnerEngine } from './game/engine';
import { Difficulty, GameState, HudSnapshot, PlayerProgress } from './types/game';
import { soundEngine } from './utils/audio';
import { loadProgress, recordRunResult, saveProgress } from './utils/storage';

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  distance: 0,
  coins: 0,
  speedMultiplier: 1.0,
  combo: 1,
  powerUps: {
    shield: false,
    magnetRemaining: 0,
    turboRemaining: 0,
  },
};

const DIFFICULTIES: { id: Difficulty; label: string; summary: string }[] = [
  { id: 'CHILL', label: 'Chill', summary: 'Steady pace and wider landings' },
  { id: 'STANDARD', label: 'Standard', summary: 'Balanced urban sprint' },
  { id: 'BRISK', label: 'Brisk', summary: 'High speed from step one' },
];

export default function App() {
  const [progress, setProgress] = useState<PlayerProgress>(() => {
    const loaded = loadProgress();
    soundEngine.setMuted(loaded.muted);
    return loaded;
  });

  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>(progress.difficulty);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runNonce, setRunNonce] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);

  const engineRef = useRef<RunnerEngine | null>(null);

  const startRun = useCallback(() => {
    setIsNewBest(false);
    setHud(INITIAL_HUD);
    setGameState('PLAYING');
    setRunNonce((n) => n + 1);
  }, []);

  const togglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const handleDifficultyChange = (nextDiff: Difficulty) => {
    setDifficulty(nextDiff);
    setProgress((prev) => {
      const updated = { ...prev, difficulty: nextDiff };
      saveProgress(updated);
      return updated;
    });
  };

  const toggleMute = () => {
    setProgress((prev) => {
      const nextMuted = !prev.muted;
      soundEngine.setMuted(nextMuted);
      const updated = { ...prev, muted: nextMuted };
      saveProgress(updated);
      return updated;
    });
  };

  const handleGameOver = useCallback(
    (finalHud: HudSnapshot) => {
      setGameState('GAME_OVER');
      setProgress((prev) => {
        const beatBest = finalHud.score > prev.highScore && finalHud.score > 0;
        setIsNewBest(beatBest);
        return recordRunResult(prev, finalHud.score, finalHud.distance, finalHud.coins, difficulty);
      });
    },
    [difficulty]
  );

  const handleClearHistory = () => {
    setProgress((prev) => {
      const cleared: PlayerProgress = {
        ...prev,
        highScore: 0,
        bestDistance: 0,
        totalCoins: 0,
        totalRuns: 0,
        recentRuns: [],
      };
      saveProgress(cleared);
      return cleared;
    });
  };

  // Allow Enter / Space to start or replay when not actively playing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (gameState === 'TITLE_MENU' || gameState === 'GAME_OVER') {
        if (e.code === 'Enter' || e.code === 'Space') {
          const active = document.activeElement as HTMLElement | null;
          if (active && active.tagName === 'BUTTON') return;
          e.preventDefault();
          startRun();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, startRun]);

  const handlePrimaryHeaderAction = () => {
    if (gameState === 'PLAYING' || gameState === 'PAUSED') {
      togglePause();
    } else {
      startRun();
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="w-full border-b border-slate-800/80 bg-[#0B1120]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 rounded"
          >
            Metro Sprint
          </a>

          {/* Zone 2: Concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a
              href="#controls"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Controls
            </a>
            <a
              href="#powerups"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Power-Ups
            </a>
            <a
              href="#records"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Records
            </a>
            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 rounded"
              aria-label={progress.muted ? 'Unmute sound effects' : 'Mute sound effects'}
            >
              {progress.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{progress.muted ? 'Sound Off' : 'Sound On'}</span>
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryHeaderAction}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 active:translate-y-px transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {gameState === 'PLAYING' ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>Pause</span>
                </>
              ) : gameState === 'PAUSED' ? (
                <>
                  <Play className="w-4 h-4" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Start Run</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-6 sm:py-8 space-y-10">
        {/* Game Stage Section */}
        <section aria-label="Game Arena" className="space-y-3">
          {/* Unobtrusive Live HUD Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
              <span className="font-mono-nums">
                Score <strong className="text-slate-50 font-bold">{hud.score.toLocaleString()}</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-nums">
                Distance <strong className="text-slate-50 font-bold">{hud.distance.toLocaleString()}m</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-nums">
                Tokens <strong className="text-amber-400 font-bold">{hud.coins}</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-nums">
                Pace <strong className="text-slate-200 font-semibold">{hud.speedMultiplier.toFixed(1)}x</strong>
              </span>
              {hud.combo > 1 && (
                <>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono-nums font-semibold text-amber-400">
                    {hud.combo}x Combo
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-4 text-sm">
              {/* Active Power-Up Text Readouts */}
              {hud.powerUps.shield && (
                <span className="inline-flex items-center gap-1.5 text-sky-400 font-medium">
                  <Shield className="w-4 h-4" />
                  <span>Shield Active</span>
                </span>
              )}
              {hud.powerUps.magnetRemaining > 0 && (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium font-mono-nums">
                  <Sparkles className="w-4 h-4" />
                  <span>Magnet {hud.powerUps.magnetRemaining}s</span>
                </span>
              )}
              {hud.powerUps.turboRemaining > 0 && (
                <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium font-mono-nums">
                  <Zap className="w-4 h-4" />
                  <span>Turbo {hud.powerUps.turboRemaining}s</span>
                </span>
              )}

              <span className="font-mono-nums text-slate-400">
                Best <strong className="text-slate-100">{Math.max(progress.highScore, hud.score).toLocaleString()}</strong>
              </span>

              <button
                type="button"
                onClick={toggleMute}
                className="md:hidden inline-flex items-center gap-1 text-slate-400 hover:text-slate-100 min-h-[40px] px-2 cursor-pointer"
                aria-label={progress.muted ? 'Unmute sound' : 'Mute sound'}
              >
                {progress.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* 16:9 Canvas Viewport */}
          <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-slate-800 bg-[#090E1A] shadow-2xl shadow-black/40">
            <GameCanvas
              gameState={gameState}
              difficulty={difficulty}
              runNonce={runNonce}
              onHudUpdate={setHud}
              onGameOver={handleGameOver}
              onTogglePause={togglePause}
              engineRef={engineRef}
            />

            {/* Title Menu Overlay */}
            {gameState === 'TITLE_MENU' && (
              <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-8">
                <div className="w-full max-w-lg text-center space-y-6">
                  <div className="space-y-2">
                    <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-50 text-balance">
                      Metro Sprint
                    </h1>
                    <p className="text-sm sm:text-base text-slate-300 max-w-md mx-auto">
                      Vault across skyline rooftops, slide beneath patrol drones, and collect gold tokens before dusk turns to night.
                    </p>
                  </div>

                  {/* Interactive Difficulty Selector */}
                  <div className="space-y-2">
                    <div
                      role="group"
                      aria-label="Select run pace"
                      className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-700/80"
                    >
                      {DIFFICULTIES.map((d) => {
                        const active = difficulty === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => handleDifficultyChange(d.id)}
                            className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                              active
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-400">
                      {DIFFICULTIES.find((d) => d.id === difficulty)?.summary}
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={startRun}
                      className="inline-flex items-center justify-center gap-2 px-7 py-3 min-h-[48px] text-base font-bold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                    >
                      <Play className="w-5 h-5" />
                      <span>Start Game</span>
                    </button>
                    <p className="text-xs text-slate-400">
                      Press Space or Tap to Jump · Press Down or Swipe Down to Slide
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Paused Overlay */}
            {gameState === 'PAUSED' && (
              <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-6">
                <div className="w-full max-w-sm text-center space-y-6 bg-slate-900/95 border border-slate-800 rounded-xl p-6 sm:p-8">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-50">
                      Run Paused
                    </h2>
                    <p className="text-sm text-slate-400 font-mono-nums">
                      Score {hud.score.toLocaleString()} · {hud.distance.toLocaleString()}m
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={togglePause}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-bold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={startRun}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Restart Run</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameState('TITLE_MENU')}
                      className="w-full py-2 text-sm font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      Back to Menu
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Game Over Overlay */}
            {gameState === 'GAME_OVER' && (
              <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6">
                <div className="w-full max-w-md text-center space-y-6 bg-slate-900/95 border border-slate-800 rounded-xl p-6 sm:p-8">
                  <div className="space-y-1.5">
                    {isNewBest && (
                      <p className="text-xs font-semibold text-amber-400 tracking-wide">
                        New Personal Record
                      </p>
                    )}
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-50">
                      Run Complete
                    </h2>
                    <p className="text-sm text-slate-400">
                      {difficulty.charAt(0) + difficulty.slice(1).toLowerCase()} pace
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-800">
                    <div>
                      <div className="text-xs text-slate-400">Score</div>
                      <div className="font-mono-nums text-lg font-bold text-slate-50">
                        {hud.score.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Distance</div>
                      <div className="font-mono-nums text-lg font-bold text-slate-50">
                        {hud.distance.toLocaleString()}m
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Tokens</div>
                      <div className="font-mono-nums text-lg font-bold text-amber-400">
                        {hud.coins}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Best</div>
                      <div className="font-mono-nums text-lg font-bold text-slate-200">
                        {progress.highScore.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={startRun}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[44px] text-sm font-bold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Play Again</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameState('TITLE_MENU')}
                      className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Change Mode
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Dedicated Tactile Action Buttons (Ideal for Touch & Mouse Players) */}
          <div className="grid grid-cols-2 gap-3 sm:max-w-md sm:mx-auto pt-1">
            <button
              type="button"
              onPointerDown={() => engineRef.current?.triggerSlide(true)}
              disabled={gameState !== 'PLAYING'}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 active:bg-slate-700 disabled:opacity-45 disabled:pointer-events-none transition-colors font-semibold text-sm cursor-pointer select-none"
            >
              <ArrowDown className="w-4 h-4 text-slate-400" />
              <span>Slide / Drop</span>
            </button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.triggerJumpDown()}
              onPointerUp={() => engineRef.current?.triggerJumpUp()}
              disabled={gameState !== 'PLAYING'}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 active:bg-amber-500/35 disabled:opacity-45 disabled:pointer-events-none transition-colors font-semibold text-sm cursor-pointer select-none"
            >
              <ArrowUp className="w-4 h-4 text-amber-400" />
              <span>Jump / Double Jump</span>
            </button>
          </div>
        </section>

        {/* Controls & Power-Ups Reference */}
        <section
          id="controls"
          className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-slate-800/80"
        >
          <div className="space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-50">
              Controls & Movement
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex items-baseline justify-between gap-4 py-2 border-b border-slate-800/60">
                <dt className="text-slate-300 font-medium">Jump & Variable Arc</dt>
                <dd className="font-mono-nums text-slate-400">Space · W · Up Arrow · Tap</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2 border-b border-slate-800/60">
                <dt className="text-slate-300 font-medium">Double Jump Somersault</dt>
                <dd className="font-mono-nums text-slate-400">Press Jump again mid-air</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2 border-b border-slate-800/60">
                <dt className="text-slate-300 font-medium">Low Slide & Air Fast-Fall</dt>
                <dd className="font-mono-nums text-slate-400">S · Down Arrow · Swipe Down</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2">
                <dt className="text-slate-300 font-medium">Pause / Resume</dt>
                <dd className="font-mono-nums text-slate-400">P · Escape</dd>
              </div>
            </dl>
          </div>

          <div id="powerups" className="space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-50">
              Rooftop Power-Ups
            </h2>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-3 py-2 border-b border-slate-800/60">
                <Shield className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-200">Shield (S)</div>
                  <p className="text-slate-400">
                    Absorbs one obstacle collision or rescues you from a missed rooftop gap.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 py-2 border-b border-slate-800/60">
                <Sparkles className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-200">Token Magnet (M)</div>
                  <p className="text-slate-400">
                    Pulls nearby gold tokens directly toward you for 8 seconds to build 4x combos.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 py-2">
                <Zap className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-200">Turbo Sprint (T)</div>
                  <p className="text-slate-400">
                    Launches a 4-second invulnerable dash that smashes through obstacles for bonus points.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </section>

        {/* Personal Records & Recent Runs */}
        <section id="records" className="space-y-6 pt-6 border-t border-slate-800/80 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-50">
                Personal Records
              </h2>
              <p className="text-sm text-slate-400 font-mono-nums">
                {progress.totalRuns} {progress.totalRuns === 1 ? 'run' : 'runs'} completed ·{' '}
                Best distance {progress.bestDistance.toLocaleString()}m ·{' '}
                Lifetime tokens {progress.totalCoins.toLocaleString()}
              </p>
            </div>
            {progress.totalRuns > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-400 hover:text-slate-200 border border-slate-800 rounded-lg hover:bg-slate-900 transition-colors cursor-pointer"
              >
                Reset Records
              </button>
            )}
          </div>

          {progress.recentRuns.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-slate-800 rounded-xl text-sm text-slate-400">
              No runs recorded yet. Start a sprint to set your first benchmark.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">Score</th>
                    <th className="py-3 px-4 font-medium">Distance</th>
                    <th className="py-3 px-4 font-medium">Tokens</th>
                    <th className="py-3 px-4 font-medium">Pace</th>
                    <th className="py-3 px-4 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {progress.recentRuns.map((run) => (
                    <tr key={run.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="py-3 px-4 font-mono-nums font-semibold text-slate-100">
                        {run.score.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-slate-300">
                        {run.distance.toLocaleString()}m
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-amber-400">
                        {run.coins}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {run.difficulty.charAt(0) + run.difficulty.slice(1).toLowerCase()}
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-slate-400 text-right">
                        {run.date}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

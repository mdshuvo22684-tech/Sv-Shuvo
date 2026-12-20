import React, { useEffect, useRef } from 'react';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, RunnerEngine } from '../game/engine';
import { Difficulty, GameState, HudSnapshot } from '../types/game';

interface GameCanvasProps {
  gameState: GameState;
  difficulty: Difficulty;
  runNonce: number;
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (finalHud: HudSnapshot) => void;
  onTogglePause: () => void;
  engineRef: React.MutableRefObject<RunnerEngine | null>;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  gameState,
  difficulty,
  runNonce,
  onHudUpdate,
  onGameOver,
  onTogglePause,
  engineRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartY = useRef<number | null>(null);
  const callbacksRef = useRef({ onHudUpdate, onGameOver, onTogglePause });

  useEffect(() => {
    callbacksRef.current = { onHudUpdate, onGameOver, onTogglePause };
  }, [onHudUpdate, onGameOver, onTogglePause]);

  // Initialize engine and animation loop once
  useEffect(() => {
    const engine = new RunnerEngine({
      onHudUpdate: (hud) => callbacksRef.current.onHudUpdate(hud),
      onGameOver: (hud) => callbacksRef.current.onGameOver(hud),
    });
    engineRef.current = engine;

    let animId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      engine.update(dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = LOGICAL_WIDTH * dpr;
          const targetH = LOGICAL_HEIGHT * dpr;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          ctx.save();
          ctx.scale(dpr, dpr);
          engine.render(ctx);
          ctx.restore();
        }
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      engineRef.current = null;
    };
  }, [engineRef]);

  // Sync game state changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (gameState === 'PLAYING' && engine.getState() === 'PAUSED') {
      engine.setState('PLAYING');
    } else if (gameState === 'PAUSED' && engine.getState() === 'PLAYING') {
      engine.setState('PAUSED');
    } else if (gameState === 'TITLE_MENU') {
      engine.setState('TITLE_MENU');
    }
  }, [gameState, engineRef]);

  // Start a new run when runNonce increments
  useEffect(() => {
    if (runNonce > 0 && engineRef.current) {
      engineRef.current.startNewRun(difficulty);
    }
  }, [runNonce, difficulty, engineRef]);

  // Sync difficulty when on menu
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setDifficulty(difficulty);
    }
  }, [difficulty, engineRef]);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) {
          engineRef.current?.triggerJumpDown();
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        engineRef.current?.triggerSlide(true);
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (gameState === 'PLAYING' || gameState === 'PAUSED') {
          e.preventDefault();
          callbacksRef.current.onTogglePause();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engineRef.current?.triggerJumpUp();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [gameState, engineRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'PLAYING') return;
    touchStartY.current = e.clientY;
    // Immediate jump feel on pointer down for mouse; on touch we wait briefly only if swiping down,
    // or jump immediately if tapping upper/right area
    if (e.pointerType === 'mouse') {
      engineRef.current?.triggerJumpDown();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'PLAYING' || touchStartY.current === null) return;
    if (e.pointerType !== 'mouse') {
      const deltaY = e.clientY - touchStartY.current;
      if (deltaY > 28) {
        engineRef.current?.triggerSlide(true);
        touchStartY.current = null;
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'PLAYING') return;
    if (e.pointerType === 'mouse') {
      engineRef.current?.triggerJumpUp();
    } else if (touchStartY.current !== null) {
      const deltaY = e.clientY - touchStartY.current;
      if (deltaY <= 28) {
        engineRef.current?.triggerJumpDown();
        setTimeout(() => engineRef.current?.triggerJumpUp(), 120);
      }
    }
    touchStartY.current = null;
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="block h-full w-full touch-none select-none cursor-pointer"
      aria-label="Metro Sprint interactive runner canvas"
    />
  );
};

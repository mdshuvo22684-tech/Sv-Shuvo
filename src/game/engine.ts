import { Difficulty, GameState, HudSnapshot, PowerUpType } from '../types/game';
import { soundEngine } from '../utils/audio';

export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;
const GROUND_Y = 438;
const PLAYER_X = 164;
const PLAYER_STAND_W = 34;
const PLAYER_STAND_H = 58;
const PLAYER_SLIDE_H = 28;

interface RoofSegment {
  x: number;
  width: number;
  style: number;
}

type ObstacleKind = 'BARRIER' | 'CRATES' | 'SPIKES' | 'DRONE' | 'SIGN';

interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  bobPhase: number;
  passed: boolean;
}

interface Coin {
  x: number;
  y: number;
  radius: number;
  phase: number;
  collected: boolean;
}

interface PowerUpItem {
  type: PowerUpType;
  x: number;
  y: number;
  phase: number;
  collected: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  ring?: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

interface Building {
  x: number;
  w: number;
  h: number;
  windows: boolean[];
  cols: number;
  rows: number;
  antenna: boolean;
}

interface Star {
  x: number;
  y: number;
  size: number;
  twinkle: number;
}

interface Train {
  x: number;
  speed: number;
  cars: number;
}

const DIFFICULTY_CONFIG: Record<
  Difficulty,
  { baseSpeed: number; maxSpeed: number; accel: number; gapChance: number; powerUpFreq: number }
> = {
  CHILL: {
    baseSpeed: 330,
    maxSpeed: 640,
    accel: 4.5,
    gapChance: 0.16,
    powerUpFreq: 14,
  },
  STANDARD: {
    baseSpeed: 380,
    maxSpeed: 760,
    accel: 6.2,
    gapChance: 0.24,
    powerUpFreq: 18,
  },
  BRISK: {
    baseSpeed: 440,
    maxSpeed: 860,
    accel: 8.0,
    gapChance: 0.3,
    powerUpFreq: 21,
  },
};

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (finalHud: HudSnapshot) => void;
}

export class RunnerEngine {
  private callbacks: EngineCallbacks;
  private state: GameState = 'TITLE_MENU';
  private difficulty: Difficulty = 'STANDARD';

  // World & progression
  private speed = 380;
  private distance = 0;
  private score = 0;
  private coins = 0;
  private combo = 1;
  private comboTimer = 0;
  private time = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private invulnTimer = 0;

  // Player physics
  private py = GROUND_Y - PLAYER_STAND_H;
  private vy = 0;
  private isGrounded = true;
  private jumpsUsed = 0;
  private isSliding = false;
  private slideTimer = 0;
  private jumpHeld = false;
  private jumpHoldTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private runCycle = 0;
  private flipAngle = 0;
  private isFlipping = false;
  private scarfPoints: { x: number; y: number }[] = [];

  // Power-ups
  private hasShield = false;
  private magnetTimer = 0;
  private turboTimer = 0;

  // Entities
  private nextId = 1;
  private segments: RoofSegment[] = [];
  private obstacles: Obstacle[] = [];
  private coinItems: Coin[] = [];
  private powerUps: PowerUpItem[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private spawnCooldown = 0;
  private obstacleCountSincePowerUp = 0;

  // Scenery
  private farBuildings: Building[] = [];
  private midBuildings: Building[] = [];
  private stars: Star[] = [];
  private train: Train | null = null;
  private trainCooldown = 5;

  // HUD throttle
  private hudSyncTimer = 0;

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
    this.initScenery();
    this.resetWorld();
  }

  private initScenery() {
    this.stars = Array.from({ length: 48 }, () => ({
      x: Math.random() * LOGICAL_WIDTH,
      y: Math.random() * (GROUND_Y - 170),
      size: 1 + Math.random() * 1.5,
      twinkle: Math.random() * Math.PI * 2,
    }));

    this.farBuildings = this.generateSkylineLayer(18, 95, 220, 55, 105);
    this.midBuildings = this.generateSkylineLayer(14, 65, 155, 70, 125);
  }

  private generateSkylineLayer(
    count: number,
    minH: number,
    maxH: number,
    minW: number,
    maxW: number
  ): Building[] {
    const list: Building[] = [];
    let cursor = -40;
    for (let i = 0; i < count; i++) {
      const w = minW + Math.random() * (maxW - minW);
      const h = minH + Math.random() * (maxH - minH);
      const cols = Math.max(2, Math.floor((w - 14) / 14));
      const rows = Math.max(3, Math.floor((h - 20) / 18));
      const windows = Array.from({ length: cols * rows }, () => Math.random() > 0.42);
      list.push({
        x: cursor,
        w,
        h,
        cols,
        rows,
        windows,
        antenna: Math.random() > 0.65,
      });
      cursor += w + 8 + Math.random() * 22;
    }
    return list;
  }

  public setDifficulty(diff: Difficulty) {
    this.difficulty = diff;
    if (this.state === 'TITLE_MENU') {
      this.speed = DIFFICULTY_CONFIG[diff].baseSpeed;
    }
  }

  public setState(newState: GameState) {
    this.state = newState;
  }

  public getState(): GameState {
    return this.state;
  }

  public startNewRun(diff?: Difficulty) {
    if (diff) this.difficulty = diff;
    this.resetWorld();
    this.state = 'PLAYING';
    this.emitHud();
  }

  private resetWorld() {
    const cfg = DIFFICULTY_CONFIG[this.difficulty];
    this.speed = cfg.baseSpeed;
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.invulnTimer = 0;

    this.py = GROUND_Y - PLAYER_STAND_H;
    this.vy = 0;
    this.isGrounded = true;
    this.jumpsUsed = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.jumpHeld = false;
    this.jumpHoldTimer = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.runCycle = 0;
    this.flipAngle = 0;
    this.isFlipping = false;

    this.scarfPoints = Array.from({ length: 7 }, (_, i) => ({
      x: PLAYER_X - i * 6,
      y: this.py + 14,
    }));

    this.hasShield = false;
    this.magnetTimer = 0;
    this.turboTimer = 0;

    this.obstacles = [];
    this.coinItems = [];
    this.powerUps = [];
    this.particles = [];
    this.floatingTexts = [];
    this.spawnCooldown = 1.05;
    this.obstacleCountSincePowerUp = 0;

    this.segments = [
      { x: -60, width: LOGICAL_WIDTH + 420, style: 0 },
    ];
  }

  public triggerJumpDown() {
    if (this.state !== 'PLAYING') return;
    this.jumpHeld = true;
    this.jumpBufferTimer = 0.12;
    this.tryExecuteJump();
  }

  public triggerJumpUp() {
    this.jumpHeld = false;
  }

  private tryExecuteJump(): boolean {
    if (this.isGrounded || this.coyoteTimer > 0) {
      this.vy = -610;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.jumpsUsed = 1;
      this.isSliding = false;
      this.slideTimer = 0;
      this.jumpHoldTimer = 0.16;
      this.isFlipping = false;
      this.flipAngle = 0;
      this.spawnDustBurst(PLAYER_X + PLAYER_STAND_W * 0.4, GROUND_Y, 7);
      soundEngine.playJump();
      return true;
    }

    if (this.jumpsUsed < 2) {
      this.vy = -560;
      this.jumpsUsed = 2;
      this.jumpBufferTimer = 0;
      this.isSliding = false;
      this.slideTimer = 0;
      this.jumpHoldTimer = 0.12;
      this.isFlipping = true;
      this.flipAngle = 0;
      this.particles.push({
        x: PLAYER_X + PLAYER_STAND_W / 2,
        y: this.py + PLAYER_STAND_H,
        vx: -40,
        vy: 15,
        life: 0.35,
        maxLife: 0.35,
        size: 26,
        color: '#F59E0B',
        ring: true,
      });
      this.spawnDustBurst(PLAYER_X + PLAYER_STAND_W / 2, this.py + PLAYER_STAND_H, 6, '#FBBF24');
      soundEngine.playDoubleJump();
      return true;
    }

    return false;
  }

  public triggerSlide(active: boolean) {
    if (this.state !== 'PLAYING') return;
    if (active) {
      if (this.isGrounded) {
        if (!this.isSliding) {
          this.isSliding = true;
          this.slideTimer = 0.62;
          soundEngine.playSlide();
          this.spawnDustBurst(PLAYER_X + 10, GROUND_Y, 5);
        } else {
          this.slideTimer = Math.max(this.slideTimer, 0.35);
        }
      } else {
        // Fast-fall slam when airborne
        if (this.vy < 680) {
          this.vy = 760;
          this.jumpHoldTimer = 0;
        }
        this.isSliding = true;
        this.slideTimer = 0.55;
      }
    }
  }

  public update(rawDt: number) {
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;

    if (this.state === 'TITLE_MENU') {
      // Gentle idle animation on title screen
      this.updateScenery(dt, 140);
      this.runCycle += dt * 7;
      this.updateScarf(dt, 140);
      return;
    }

    if (this.state !== 'PLAYING') {
      return;
    }

    const cfg = DIFFICULTY_CONFIG[this.difficulty];
    const turboBoost = this.turboTimer > 0 ? 1.48 : 1;
    this.speed = Math.min(cfg.maxSpeed, this.speed + cfg.accel * dt);
    const activeSpeed = this.speed * turboBoost;

    // Distance & score
    const distDelta = (activeSpeed * dt) / 14;
    this.distance += distDelta;
    this.score += distDelta * 1.5;

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.turboTimer > 0) this.turboTimer = Math.max(0, this.turboTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // Update rooftop segments
    this.updateSegments(dt, activeSpeed, cfg.gapChance);

    // Player physics
    this.updatePlayer(dt, activeSpeed);

    // Scenery parallax
    this.updateScenery(dt, activeSpeed);

    // Spawner
    this.spawnCooldown -= dt;
    if (this.spawnCooldown <= 0) {
      this.spawnWave(activeSpeed, cfg.powerUpFreq);
    }

    // Update obstacles, coins, powerUps
    this.updateEntities(dt, activeSpeed);
    this.updateParticles(dt);

    // Sync HUD at ~15fps to avoid unnecessary React re-renders
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.065) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private emitHud() {
    this.callbacks.onHudUpdate(this.getHudSnapshot());
  }

  public getHudSnapshot(): HudSnapshot {
    const base = DIFFICULTY_CONFIG[this.difficulty].baseSpeed;
    return {
      score: Math.floor(this.score),
      distance: Math.floor(this.distance),
      coins: this.coins,
      speedMultiplier: Number((this.speed / base).toFixed(1)),
      combo: this.combo,
      powerUps: {
        shield: this.hasShield,
        magnetRemaining: Math.ceil(this.magnetTimer),
        turboRemaining: Math.ceil(this.turboTimer),
      },
    };
  }

  private hasFloorUnder(x: number, w: number): boolean {
    const footLeft = x + 6;
    const footRight = x + w - 6;
    for (const seg of this.segments) {
      if (footRight > seg.x && footLeft < seg.x + seg.width) {
        return true;
      }
    }
    return false;
  }

  private updateSegments(dt: number, activeSpeed: number, gapChance: number) {
    for (const seg of this.segments) {
      seg.x -= activeSpeed * dt;
    }
    while (this.segments.length > 0 && this.segments[0].x + this.segments[0].width < -120) {
      this.segments.shift();
    }

    let last = this.segments[this.segments.length - 1];
    while (last.x + last.width < LOGICAL_WIDTH + 480) {
      const makeGap =
        this.turboTimer <= 0 &&
        this.distance > 35 &&
        Math.random() < gapChance;

      const gapWidth = makeGap
        ? Math.min(185, Math.max(92, activeSpeed * (0.26 + Math.random() * 0.1)))
        : 0;
      const segWidth = 340 + Math.random() * 460;
      const nextSeg: RoofSegment = {
        x: last.x + last.width + gapWidth,
        width: segWidth,
        style: Math.floor(Math.random() * 3),
      };
      this.segments.push(nextSeg);
      last = nextSeg;
    }
  }

  private updatePlayer(dt: number, activeSpeed: number) {
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
      if (this.isGrounded) {
        this.tryExecuteJump();
      }
    }

    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      } else if (this.isGrounded && Math.random() < 0.45) {
        this.particles.push({
          x: PLAYER_X + 6,
          y: GROUND_Y - 2,
          vx: -activeSpeed * 0.35 - Math.random() * 50,
          vy: -20 - Math.random() * 45,
          life: 0.22,
          maxLife: 0.22,
          size: 2.5,
          color: '#F59E0B',
        });
      }
    }

    // Variable jump height boost while holding jump
    if (this.jumpHeld && this.jumpHoldTimer > 0 && this.vy < 0) {
      this.vy -= 980 * dt;
      this.jumpHoldTimer -= dt;
    }

    const gravity = 1950;
    const prevBottom = this.py + PLAYER_STAND_H;
    this.vy += gravity * dt;
    this.py += this.vy * dt;

    const onFloor = this.hasFloorUnder(PLAYER_X, PLAYER_STAND_W);
    const currentBottom = this.py + PLAYER_STAND_H;

    if (onFloor && prevBottom <= GROUND_Y + 14 && currentBottom >= GROUND_Y && this.vy >= 0) {
      if (!this.isGrounded && this.vy > 220) {
        this.spawnDustBurst(PLAYER_X + PLAYER_STAND_W * 0.45, GROUND_Y, 6);
        if (this.vy > 680) {
          this.triggerShake(0.12, 3);
        }
      }
      this.py = GROUND_Y - PLAYER_STAND_H;
      this.vy = 0;
      this.isGrounded = true;
      this.jumpsUsed = 0;
      this.coyoteTimer = 0.09;
      this.isFlipping = false;
      this.flipAngle = 0;
    } else {
      if (this.isGrounded) {
        this.coyoteTimer = 0.09;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
      this.isGrounded = false;
    }

    // Fall into chasm
    if (this.py > LOGICAL_HEIGHT + 70) {
      if (this.hasShield || this.turboTimer > 0) {
        // Rescue bounce if shielded!
        this.hasShield = false;
        this.invulnTimer = 1.4;
        this.py = GROUND_Y - PLAYER_STAND_H - 90;
        this.vy = -420;
        this.jumpsUsed = 1;
        soundEngine.playShieldBreak();
        this.triggerShake(0.22, 6);
        this.addFloatingText(PLAYER_X, this.py, 'Shield Rescue!', '#38BDF8');
      } else {
        this.triggerGameOver();
        return;
      }
    }

    if (this.isGrounded && !this.isSliding) {
      this.runCycle += dt * (activeSpeed / 36);
      if (Math.random() < 0.16) {
        this.particles.push({
          x: PLAYER_X + 8,
          y: GROUND_Y - 2,
          vx: -activeSpeed * 0.25,
          vy: -12 - Math.random() * 20,
          life: 0.26,
          maxLife: 0.26,
          size: 3,
          color: 'rgba(148, 163, 184, 0.45)',
        });
      }
    }

    if (this.isFlipping) {
      this.flipAngle += dt * 13.5;
      if (this.flipAngle >= Math.PI * 2) {
        this.isFlipping = false;
        this.flipAngle = 0;
      }
    }

    if (this.turboTimer > 0 && Math.random() < 0.55) {
      this.particles.push({
        x: PLAYER_X + 4,
        y: this.py + 12 + Math.random() * 34,
        vx: -activeSpeed * 0.7,
        vy: (Math.random() - 0.5) * 15,
        life: 0.22,
        maxLife: 0.22,
        size: 3.5,
        color: '#F59E0B',
      });
    }

    this.updateScarf(dt, activeSpeed);
  }

  private updateScarf(dt: number, activeSpeed: number) {
    const anchorX = PLAYER_X + 12;
    const anchorY = this.py + (this.isSliding ? 12 : 15);
    this.scarfPoints[0] = { x: anchorX, y: anchorY };

    for (let i = 1; i < this.scarfPoints.length; i++) {
      const prev = this.scarfPoints[i - 1];
      const curr = this.scarfPoints[i];
      curr.x -= activeSpeed * dt * 0.22;
      curr.y += Math.sin(this.time * 14 + i * 0.9) * 35 * dt;

      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 1;
      const targetLen = 6.5;
      curr.x = prev.x + (dx / dist) * targetLen;
      curr.y = prev.y + (dy / dist) * targetLen;
    }
  }

  private updateScenery(dt: number, activeSpeed: number) {
    // Far skyline
    const farSpeed = activeSpeed * 0.14;
    for (const b of this.farBuildings) {
      b.x -= farSpeed * dt;
    }
    if (this.farBuildings.length > 0 && this.farBuildings[0].x + this.farBuildings[0].w < -50) {
      const first = this.farBuildings.shift()!;
      const last = this.farBuildings[this.farBuildings.length - 1];
      first.x = last.x + last.w + 8 + Math.random() * 20;
      this.farBuildings.push(first);
    }

    // Mid skyline
    const midSpeed = activeSpeed * 0.32;
    for (const b of this.midBuildings) {
      b.x -= midSpeed * dt;
    }
    if (this.midBuildings.length > 0 && this.midBuildings[0].x + this.midBuildings[0].w < -60) {
      const first = this.midBuildings.shift()!;
      const last = this.midBuildings[this.midBuildings.length - 1];
      first.x = last.x + last.w + 12 + Math.random() * 26;
      this.midBuildings.push(first);
    }

    // Monorail train
    if (this.train) {
      this.train.x -= (activeSpeed * 0.45 + this.train.speed) * dt;
      if (this.train.x + this.train.cars * 92 < -100) {
        this.train = null;
        this.trainCooldown = 6 + Math.random() * 7;
      }
    } else {
      this.trainCooldown -= dt;
      if (this.trainCooldown <= 0) {
        this.train = {
          x: LOGICAL_WIDTH + 60,
          speed: 190 + Math.random() * 90,
          cars: 3 + Math.floor(Math.random() * 3),
        };
      }
    }
  }

  private findSafeSegmentAt(x: number): RoofSegment | null {
    for (const seg of this.segments) {
      if (x >= seg.x + 55 && x <= seg.x + seg.width - 75) {
        return seg;
      }
    }
    return null;
  }

  private spawnWave(activeSpeed: number, powerUpFreq: number) {
    const spawnX = LOGICAL_WIDTH + 90;
    const seg = this.findSafeSegmentAt(spawnX);

    if (!seg) {
      // Over a gap: spawn a tempting arc of coins across the chasm!
      this.spawnCoinArc(spawnX - 20, GROUND_Y - 82, 5, 34);
      this.spawnCooldown = 0.72;
      return;
    }

    const roll = Math.random();
    let kind: ObstacleKind;
    if (roll < 0.28) kind = 'BARRIER';
    else if (roll < 0.5) kind = 'SPIKES';
    else if (roll < 0.68) kind = 'CRATES';
    else if (roll < 0.86) kind = 'DRONE';
    else kind = 'SIGN';

    let w = 32;
    let h = 44;
    let y = GROUND_Y - h;

    if (kind === 'BARRIER') {
      w = 34;
      h = 46;
      y = GROUND_Y - h;
    } else if (kind === 'SPIKES') {
      w = 54;
      h = 30;
      y = GROUND_Y - h;
    } else if (kind === 'CRATES') {
      w = 46;
      h = 66;
      y = GROUND_Y - h;
    } else if (kind === 'DRONE') {
      w = 52;
      h = 30;
      y = GROUND_Y - 68; // Slide under cleanly (player slide top is GROUND_Y - 28)
    } else if (kind === 'SIGN') {
      w = 58;
      h = 42;
      y = GROUND_Y - 78;
    }

    this.obstacles.push({
      id: this.nextId++,
      kind,
      x: spawnX,
      y,
      w,
      h,
      bobPhase: Math.random() * Math.PI * 2,
      passed: false,
    });

    // Coins paired with obstacle
    if (kind === 'DRONE' || kind === 'SIGN') {
      // Line of coins low on the ground to reward sliding under
      for (let i = 0; i < 4; i++) {
        this.coinItems.push({
          x: spawnX - 18 + i * 28,
          y: GROUND_Y - 18,
          radius: 9,
          phase: i * 0.5,
          collected: false,
        });
      }
    } else {
      // Jump arc of coins above ground obstacles
      this.spawnCoinArc(spawnX - 24, y - 48, 4, 28);
    }

    // Power-up spawning
    this.obstacleCountSincePowerUp++;
    if (this.obstacleCountSincePowerUp >= powerUpFreq || (this.distance > 120 && Math.random() < 0.08)) {
      this.obstacleCountSincePowerUp = 0;
      const types: PowerUpType[] = ['SHIELD', 'MAGNET', 'TURBO'];
      const chosen = types[Math.floor(Math.random() * types.length)];
      this.powerUps.push({
        type: chosen,
        x: spawnX + 185,
        y: GROUND_Y - 96,
        phase: Math.random() * Math.PI * 2,
        collected: false,
      });
    }

    const minSpacing = Math.max(0.76, 410 / activeSpeed);
    const maxSpacing = Math.max(1.22, 650 / activeSpeed);
    this.spawnCooldown = minSpacing + Math.random() * (maxSpacing - minSpacing);
  }

  private spawnCoinArc(startX: number, peakY: number, count: number, stepX: number) {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const curve = Math.sin(t * Math.PI) * 34;
      this.coinItems.push({
        x: startX + i * stepX,
        y: peakY - curve,
        radius: 9,
        phase: i * 0.6,
        collected: false,
      });
    }
  }

  private updateEntities(dt: number, activeSpeed: number) {
    const pHeight = this.isSliding && this.isGrounded ? PLAYER_SLIDE_H : PLAYER_STAND_H;
    const pTop = this.py + (PLAYER_STAND_H - pHeight);

    // Forgiving player hitbox
    const hitX = PLAYER_X + 7;
    const hitY = pTop + 5;
    const hitW = PLAYER_STAND_W - 14;
    const hitH = pHeight - 9;

    for (const obs of this.obstacles) {
      obs.x -= activeSpeed * dt;
      obs.bobPhase += dt * 4;

      if (!obs.passed && obs.x + obs.w < PLAYER_X) {
        obs.passed = true;
        this.score += 10;
      }

      const oy = obs.kind === 'DRONE' ? obs.y + Math.sin(obs.bobPhase) * 4 : obs.y;

      // Forgiving obstacle inset
      const ox = obs.x + 5;
      const ow = obs.w - 10;
      const oh = obs.h - 6;

      if (hitX < ox + ow && hitX + hitW > ox && hitY < oy + 3 + oh && hitY + hitH > oy + 3) {
        if (this.turboTimer > 0) {
          // Smash through obstacles during turbo!
          obs.x = -300;
          this.score += 35;
          this.spawnDustBurst(ox + ow / 2, oy + oh / 2, 12, '#F59E0B');
          this.addFloatingText(PLAYER_X + 20, this.py - 10, '+35 Smash', '#F59E0B');
          this.triggerShake(0.1, 3);
        } else if (this.invulnTimer > 0) {
          // Currently invulnerable
        } else if (this.hasShield) {
          this.hasShield = false;
          this.invulnTimer = 1.4;
          obs.x = -300;
          soundEngine.playShieldBreak();
          this.triggerShake(0.2, 6);
          this.spawnDustBurst(PLAYER_X + PLAYER_STAND_W / 2, this.py + PLAYER_STAND_H / 2, 14, '#38BDF8');
          this.addFloatingText(PLAYER_X + 10, this.py - 12, 'Shield Absorbed!', '#38BDF8');
        } else {
          this.triggerGameOver();
          return;
        }
      }
    }
    this.obstacles = this.obstacles.filter((o) => o.x + o.w > -100);

    // Coins
    const playerCx = PLAYER_X + PLAYER_STAND_W / 2;
    const playerCy = pTop + pHeight / 2;

    for (const c of this.coinItems) {
      if (c.collected) continue;
      c.x -= activeSpeed * dt;
      c.phase += dt * 5;

      if (this.magnetTimer > 0) {
        const dx = playerCx - c.x;
        const dy = playerCy - c.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 240 && dist > 1) {
          c.x += (dx / dist) * 560 * dt;
          c.y += (dy / dist) * 560 * dt;
        }
      }

      if (Math.hypot(playerCx - c.x, playerCy - c.y) < c.radius + 22) {
        c.collected = true;
        this.coins += 1;
        this.comboTimer = 2.6;
        if (this.coins % 5 === 0 && this.combo < 4) {
          this.combo += 1;
          this.addFloatingText(c.x, c.y - 16, `${this.combo}x Combo`, '#FBBF24');
        }
        const pts = 15 * this.combo;
        this.score += pts;
        soundEngine.playCoin(this.combo);
        this.spawnDustBurst(c.x, c.y, 6, '#FBBF24');
      }
    }
    this.coinItems = this.coinItems.filter((c) => !c.collected && c.x > -60);

    // Power-ups
    for (const p of this.powerUps) {
      if (p.collected) continue;
      p.x -= activeSpeed * dt;
      p.phase += dt * 4;
      const py = p.y + Math.sin(p.phase) * 6;

      if (Math.hypot(playerCx - p.x, playerCy - py) < 30) {
        p.collected = true;
        soundEngine.playPowerUp();
        if (p.type === 'SHIELD') {
          this.hasShield = true;
          this.addFloatingText(p.x, py - 18, 'Shield Active', '#38BDF8');
          this.spawnDustBurst(p.x, py, 12, '#38BDF8');
        } else if (p.type === 'MAGNET') {
          this.magnetTimer = 8;
          this.addFloatingText(p.x, py - 18, 'Token Magnet', '#10B981');
          this.spawnDustBurst(p.x, py, 12, '#10B981');
        } else if (p.type === 'TURBO') {
          this.turboTimer = 4;
          this.addFloatingText(p.x, py - 18, 'Turbo Sprint', '#F59E0B');
          this.spawnDustBurst(p.x, py, 14, '#F59E0B');
        }
      }
    }
    this.powerUps = this.powerUps.filter((p) => !p.collected && p.x > -60);
  }

  private triggerGameOver() {
    this.state = 'GAME_OVER';
    this.triggerShake(0.3, 8);
    this.spawnDustBurst(PLAYER_X + PLAYER_STAND_W / 2, this.py + PLAYER_STAND_H / 2, 18, '#EF4444');
    soundEngine.playGameOver();
    const finalHud = this.getHudSnapshot();
    this.callbacks.onHudUpdate(finalHud);
    this.callbacks.onGameOver(finalHud);
  }

  private triggerShake(duration: number, intensity: number) {
    this.shakeTimer = duration;
    this.shakeIntensity = intensity;
  }

  private spawnDustBurst(x: number, y: number, count: number, color = '#CBD5E1') {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 35,
        life: 0.3 + Math.random() * 0.25,
        maxLife: 0.55,
        size: 2 + Math.random() * 3,
        color,
      });
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string) {
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      life: 0.9,
      maxLife: 0.9,
      text,
      color,
    });
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.ring) {
        p.vy += 260 * dt;
      }
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const ft of this.floatingTexts) {
      ft.y += ft.vy * dt;
      ft.life -= dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
  }

  public render(ctx: CanvasRenderingContext2D) {
    ctx.save();

    // Screen shake
    if (this.shakeTimer > 0) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity * 2;
      const sy = (Math.random() - 0.5) * this.shakeIntensity * 2;
      ctx.translate(sx, sy);
    }

    this.drawSky(ctx);
    this.drawSkyline(ctx, this.farBuildings, '#162033', '#1E293B', 0.35);
    this.drawMonorail(ctx);
    this.drawSkyline(ctx, this.midBuildings, '#1E293B', '#334155', 0.68);
    this.drawRoofSegments(ctx);
    this.drawCoins(ctx);
    this.drawPowerUps(ctx);
    this.drawObstacles(ctx);
    this.drawRunner(ctx);
    this.drawParticles(ctx);
    this.drawFloatingTexts(ctx);

    if (this.turboTimer > 0) {
      this.drawSpeedLines(ctx);
    }

    ctx.restore();
  }

  private drawSky(ctx: CanvasRenderingContext2D) {
    // Smooth cycle from twilight dusk to deep night based on distance
    const cycle = (Math.sin(this.distance * 0.0035 - Math.PI / 2) + 1) / 2; // 0..1

    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    if (cycle < 0.5) {
      grad.addColorStop(0, '#0B132B');
      grad.addColorStop(0.55, '#1C2541');
      grad.addColorStop(1, '#3A2D4C');
    } else {
      grad.addColorStop(0, '#090E1A');
      grad.addColorStop(0.6, '#131B2E');
      grad.addColorStop(1, '#222B45');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Horizon warm dusk glow
    const horizonGlow = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.72,
      GROUND_Y - 20,
      20,
      LOGICAL_WIDTH * 0.72,
      GROUND_Y - 20,
      420
    );
    horizonGlow.addColorStop(0, `rgba(245, 158, 11, ${0.22 - cycle * 0.1})`);
    horizonGlow.addColorStop(0.5, `rgba(217, 119, 6, ${0.09 - cycle * 0.04})`);
    horizonGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, GROUND_Y);

    // Stars
    for (const s of this.stars) {
      const alpha = 0.25 + 0.5 * Math.abs(Math.sin(this.time * 1.8 + s.twinkle));
      ctx.fillStyle = `rgba(226, 232, 240, ${alpha})`;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }

    // Moon / Dusk orb
    ctx.fillStyle = 'rgba(253, 230, 138, 0.9)';
    ctx.beginPath();
    ctx.arc(760, 102, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(253, 230, 138, 0.14)';
    ctx.beginPath();
    ctx.arc(760, 102, 42, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawSkyline(
    ctx: CanvasRenderingContext2D,
    buildings: Building[],
    fill: string,
    trim: string,
    windowOpacity: number
  ) {
    for (const b of buildings) {
      const topY = GROUND_Y - b.h;
      ctx.fillStyle = fill;
      ctx.fillRect(b.x, topY, b.w, b.h + 40);

      // Roof cap
      ctx.fillStyle = trim;
      ctx.fillRect(b.x, topY, b.w, 4);

      if (b.antenna) {
        ctx.fillRect(b.x + b.w * 0.5 - 1, topY - 18, 2, 18);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.7)';
        ctx.fillRect(b.x + b.w * 0.5 - 1.5, topY - 21, 3, 3);
      }

      // Lit windows
      const padX = 8;
      const padY = 12;
      const cellW = (b.w - padX * 2) / b.cols;
      const cellH = 16;
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          if (!b.windows[r * b.cols + c]) continue;
          ctx.fillStyle =
            (r + c) % 5 === 0
              ? `rgba(251, 191, 36, ${windowOpacity * 0.85})`
              : `rgba(148, 163, 184, ${windowOpacity * 0.25})`;
          ctx.fillRect(b.x + padX + c * cellW, topY + padY + r * cellH, Math.max(4, cellW - 5), 8);
        }
      }
    }
  }

  private drawMonorail(ctx: CanvasRenderingContext2D) {
    const railY = GROUND_Y - 118;
    // Track beam
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, railY + 18, LOGICAL_WIDTH, 7);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, railY + 17, LOGICAL_WIDTH, 2);

    // Support pillars
    const offset = (this.distance * 4.5) % 180;
    ctx.fillStyle = '#0F172A';
    for (let x = -offset; x < LOGICAL_WIDTH + 60; x += 180) {
      ctx.fillRect(x, railY + 25, 10, GROUND_Y - railY);
    }

    if (this.train) {
      for (let i = 0; i < this.train.cars; i++) {
        const cx = this.train.x + i * 94;
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.roundRect(cx, railY - 2, 88, 19, 4);
        ctx.fill();

        // Warm train windows
        ctx.fillStyle = '#FBBF24';
        for (let w = 0; w < 5; w++) {
          ctx.fillRect(cx + 8 + w * 15, railY + 3, 10, 6);
        }
      }
      // Headlight beam on front car
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.moveTo(this.train.x, railY + 8);
      ctx.lineTo(this.train.x - 56, railY - 4);
      ctx.lineTo(this.train.x - 56, railY + 20);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawRoofSegments(ctx: CanvasRenderingContext2D) {
    for (const seg of this.segments) {
      // Main building facade
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(seg.x, GROUND_Y, seg.width, LOGICAL_HEIGHT - GROUND_Y);

      // Rooftop concrete deck
      ctx.fillStyle = '#334155';
      ctx.fillRect(seg.x, GROUND_Y, seg.width, 14);

      // Top highlight edge
      ctx.fillStyle = '#64748B';
      ctx.fillRect(seg.x, GROUND_Y, seg.width, 3);

      // Subtle girder markings
      ctx.fillStyle = '#1E293B';
      for (let gx = seg.x + 24; gx < seg.x + seg.width - 24; gx += 68) {
        ctx.fillRect(gx, GROUND_Y + 22, 34, 6);
      }

      // Edge caution stripe on right edge before a gap
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(seg.x + seg.width - 14, GROUND_Y + 3, 14, 11);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(seg.x + seg.width - 9, GROUND_Y + 3, 4, 11);
    }
  }

  private drawObstacles(ctx: CanvasRenderingContext2D) {
    for (const obs of this.obstacles) {
      if (obs.kind === 'BARRIER') {
        // Steel street barrier with amber stripes
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(obs.x + 4, obs.y + 18, 6, obs.h - 18);
        ctx.fillRect(obs.x + obs.w - 10, obs.y + 18, 6, obs.h - 18);

        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.w, 22, 4);
        ctx.fill();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(obs.x + 6, obs.y + 4, 8, 14);
        ctx.fillRect(obs.x + 20, obs.y + 4, 8, 14);
      } else if (obs.kind === 'SPIKES') {
        const teeth = 3;
        const tw = obs.w / teeth;
        for (let i = 0; i < teeth; i++) {
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.moveTo(obs.x + i * tw + 2, obs.y + obs.h);
          ctx.lineTo(obs.x + i * tw + tw / 2, obs.y);
          ctx.lineTo(obs.x + (i + 1) * tw - 2, obs.y + obs.h);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#FCA5A5';
          ctx.beginPath();
          ctx.moveTo(obs.x + i * tw + tw / 2, obs.y);
          ctx.lineTo(obs.x + i * tw + tw / 2 - 3, obs.y + obs.h * 0.55);
          ctx.lineTo(obs.x + i * tw + tw / 2, obs.y + obs.h * 0.55);
          ctx.closePath();
          ctx.fill();
        }
      } else if (obs.kind === 'CRATES') {
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 4);
        ctx.fill();

        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.strokeRect(obs.x + 4, obs.y + 4, obs.w - 8, obs.h / 2 - 6);
        ctx.strokeRect(obs.x + 4, obs.y + obs.h / 2 + 2, obs.w - 8, obs.h / 2 - 6);

        // Diagonal brace
        ctx.beginPath();
        ctx.moveTo(obs.x + 5, obs.y + 5);
        ctx.lineTo(obs.x + obs.w - 5, obs.y + obs.h / 2 - 3);
        ctx.stroke();
      } else if (obs.kind === 'DRONE') {
        const oy = obs.y + Math.sin(obs.bobPhase) * 4;
        // Rotors
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(obs.x - 4, oy - 4, 18, 3);
        ctx.fillRect(obs.x + obs.w - 14, oy - 4, 18, 3);

        // Body
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.roundRect(obs.x, oy, obs.w, obs.h, 8);
        ctx.fill();
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Scanner eye
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(obs.x + 14, oy + obs.h / 2, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (obs.kind === 'SIGN') {
        // Overhead beam support pole from top
        ctx.fillStyle = '#475569';
        ctx.fillRect(obs.x + obs.w / 2 - 3, 0, 6, obs.y);

        // Sign board
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 5);
        ctx.fill();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Chevron warning stripes
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(obs.x + 8, obs.y + 10, obs.w - 16, 6);
        ctx.fillRect(obs.x + 8, obs.y + 24, obs.w - 16, 6);
      }
    }
  }

  private drawCoins(ctx: CanvasRenderingContext2D) {
    for (const c of this.coinItems) {
      const bob = Math.sin(c.phase) * 3;
      const scaleX = 0.65 + 0.35 * Math.abs(Math.cos(c.phase * 0.7));
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      ctx.scale(scaleX, 1);

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FDE68A';
      ctx.beginPath();
      ctx.arc(-1.5, -1.5, c.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawPowerUps(ctx: CanvasRenderingContext2D) {
    for (const p of this.powerUps) {
      const py = p.y + Math.sin(p.phase) * 6;
      const color =
        p.type === 'SHIELD' ? '#38BDF8' : p.type === 'MAGNET' ? '#10B981' : '#F59E0B';
      const label = p.type === 'SHIELD' ? 'S' : p.type === 'MAGNET' ? 'M' : 'T';

      ctx.save();
      ctx.translate(p.x, py);

      // Soft outer halo
      ctx.fillStyle = `${color}28`;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();

      // Core hexagon/circle
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = 'bold 13px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 1);

      ctx.restore();
    }
  }

  private drawRunner(ctx: CanvasRenderingContext2D) {
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0) {
      return; // Blink during invulnerability frames
    }

    // Flowing scarf ribbon
    ctx.save();
    ctx.strokeStyle = this.turboTimer > 0 ? '#FBBF24' : '#F59E0B';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.scarfPoints.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();

    const cx = PLAYER_X + PLAYER_STAND_W / 2;
    const cy = this.py + PLAYER_STAND_H / 2;

    ctx.save();
    ctx.translate(cx, cy);

    if (this.isFlipping) {
      ctx.rotate(this.flipAngle);
    }

    if (this.isSliding && this.isGrounded) {
      // Sleek low slide pose
      ctx.translate(0, 14);
      ctx.rotate(-0.42);
      // Torso
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.roundRect(-12, -10, 24, 18, 6);
      ctx.fill();
      // Visor head
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(10, -14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(11, -17, 8, 5);
      // Extended lead leg
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(6, 4);
      ctx.lineTo(24, 10);
      ctx.stroke();
    } else {
      const lean = this.isGrounded ? 0.16 : this.vy < 0 ? -0.08 : 0.12;
      ctx.rotate(lean);

      const swing = this.isGrounded ? Math.sin(this.runCycle) : 0.65;
      const swingOpp = this.isGrounded ? Math.sin(this.runCycle + Math.PI) : -0.5;

      // Back arm
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(swingOpp * 12, 4);
      ctx.stroke();

      // Back leg
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-1, 6);
      ctx.lineTo(swingOpp * 13, 25);
      ctx.stroke();

      // Torso (jacket)
      ctx.fillStyle = '#F1F5F9';
      ctx.beginPath();
      ctx.roundRect(-9, -15, 18, 25, 6);
      ctx.fill();

      // Jacket accent stripe
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-3, -12, 8, 18);

      // Front leg
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(1, 6);
      ctx.lineTo(swing * 14, 25);
      ctx.stroke();

      // Sneakers
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(swing * 14 - 3, 23, 8, 4);

      // Head + aerodynamic visor
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(2, -23, 9.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(3, -26, 9, 5, 2);
      ctx.fill();

      // Front arm
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(1, -10);
      ctx.lineTo(swing * 13, 3);
      ctx.stroke();
    }

    ctx.restore();

    // Active Shield bubble
    if (this.hasShield) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy + (this.isSliding ? 12 : 0), 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Active Magnet ring pulse
    if (this.magnetTimer > 0) {
      const pulse = (this.time * 2.2) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(16, 185, 129, ${(1 - pulse) * 0.65})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + pulse * 36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * (1.2 - alpha * 0.4), p.size * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D) {
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 14px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private drawSpeedLines(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const y = 40 + ((i * 67 + this.time * 400) % (GROUND_Y - 60));
      const x = ((i * 190 - this.time * 1600) % LOGICAL_WIDTH + LOGICAL_WIDTH) % LOGICAL_WIDTH;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 70, y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

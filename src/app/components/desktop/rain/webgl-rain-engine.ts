import * as THREE from 'three';
import {
  DEFAULT_DIGITAL_RAIN_CONFIG,
  DIGITAL_RAIN_GLYPH_SETS,
  DigitalRainConfig,
  DigitalRainMetrics,
  hexToRgbNormalized,
  RainRendererMode,
} from '../../../models/digital-rain.models';
import { ATLAS_GRID_COLS, ATLAS_GRID_ROWS, GlyphTextureAtlas } from './glyph-atlas';
import { createRainShaderMaterial, RainShaderUniforms } from './rain-shaders';

const MAX_FALLBACK_COLUMNS = 320;
const FALLBACK_STRIDE = 5;
const FRAME_RING_SIZE = 32;

export function detectSoftwareWebGL(): { isSoftwareGl: boolean; isWebGL2: boolean; hasWebGL: boolean } {
  if (typeof document === 'undefined') {
    return { isSoftwareGl: true, isWebGL2: false, hasWebGL: false };
  }

  try {
    const probe = document.createElement('canvas');
    const gl2 = probe.getContext('webgl2');
    const gl = gl2 ?? probe.getContext('webgl');
    if (!gl) {
      return { isSoftwareGl: true, isWebGL2: false, hasWebGL: false };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return {
      isSoftwareGl,
      isWebGL2: Boolean(gl2),
      hasWebGL: true,
    };
  } catch {
    return { isSoftwareGl: true, isWebGL2: false, hasWebGL: false };
  }
}

export interface RainEngineOptions {
  canvas: HTMLCanvasElement;
  onMetrics?: (metrics: DigitalRainMetrics) => void;
}

export class WebGLRainEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly onMetrics?: (metrics: DigitalRainMetrics) => void;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private geometry: THREE.PlaneGeometry | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private uniforms: RainShaderUniforms | null = null;
  private quadMesh: THREE.Mesh | null = null;
  private atlas: GlyphTextureAtlas | null = null;

  private ctx2d: CanvasRenderingContext2D | null = null;
  private readonly fallbackColumns = new Float32Array(MAX_FALLBACK_COLUMNS * FALLBACK_STRIDE);
  private fallbackColumnCount = 0;
  private fallbackGlyphChars = Array.from(DIGITAL_RAIN_GLYPH_SETS.binary.glyphs);

  private readonly colorBuffer = new Float32Array(9);
  private readonly frameTimeRing = new Float64Array(FRAME_RING_SIZE);
  private frameRingIndex = 0;
  private frameRingFilled = 0;

  private cssWidth = 1280;
  private cssHeight = 720;
  private baseDpr = 1;
  private dprScale = 1.0;
  private activeDpr = 1;

  private isSoftwareGl = false;
  private rendererMode: RainRendererMode = 'webgl2';
  private config: DigitalRainConfig = { ...DEFAULT_DIGITAL_RAIN_CONFIG };
  private effectiveReducedMotion = false;
  private effectiveHighContrast = false;

  private rafId = 0;
  private timerId = 0;
  private running = false;
  private contextLost = false;
  private pausedByVisibility = false;
  private disposed = false;

  private elapsedTime = 0;
  private lastTickNow = 0;
  private lastRenderNow = 0;
  private lastMetricsEmitNow = 0;
  private throttled = false;

  private targetMouseX = 0.5;
  private targetMouseY = 0.5;
  private targetMouseActive = 0;
  private targetVelX = 0;
  private targetVelY = 0;
  private smoothMouseX = 0.5;
  private smoothMouseY = 0.5;
  private smoothMouseActive = 0;
  private smoothVelX = 0;
  private smoothVelY = 0;
  private prevPointerX = 0.5;
  private prevPointerY = 0.5;

  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onVisibilityChangeBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(options: RainEngineOptions) {
    this.canvas = options.canvas;
    this.onMetrics = options.onMetrics;

    this.onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
    this.onPointerLeaveBound = () => {
      this.targetMouseActive = 0;
    };
    this.onVisibilityChangeBound = () => this.handleVisibilityChange();
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.stopLoop();
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.syncColorsAndAtlas();
      this.syncSizeToRenderer();
      if (this.running && !this.effectiveReducedMotion) {
        this.scheduleNextFrame();
      } else if (this.effectiveReducedMotion) {
        this.renderStaticFrame();
      }
    };

    this.pausedByVisibility = typeof document !== 'undefined' ? document.hidden : false;
    this.initPipeline();
    this.attachListeners();
  }

  private initPipeline(): void {
    const probe = detectSoftwareWebGL();
    this.isSoftwareGl = probe.isSoftwareGl;

    if (probe.hasWebGL) {
      try {
        const renderer = new THREE.WebGLRenderer({
          canvas: this.canvas,
          alpha: true,
          antialias: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        });
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.setClearColor(0x000000, 0);

        const isWebGL2 = renderer.capabilities.isWebGL2;
        this.rendererMode = isWebGL2 ? 'webgl2' : 'webgl1';

        const maxAniso = renderer.capabilities.getMaxAnisotropy();
        const atlas = new GlyphTextureAtlas(maxAniso);
        const { material, uniforms } = createRainShaderMaterial(atlas.texture, isWebGL2);

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const geometry = new THREE.PlaneGeometry(2, 2);
        const quadMesh = new THREE.Mesh(geometry, material);
        quadMesh.frustumCulled = false;
        scene.add(quadMesh);

        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.geometry = geometry;
        this.material = material;
        this.uniforms = uniforms;
        this.quadMesh = quadMesh;
        this.atlas = atlas;

        this.syncColorsAndAtlas();
        return;
      } catch {
        this.disposeThreeObjects();
      }
    }

    this.rendererMode = 'canvas2d-fallback';
    try {
      this.ctx2d = this.canvas.getContext('2d', { alpha: true });
    } catch {
      this.ctx2d = null;
    }
    this.initFallbackColumns();
  }

  private attachListeners(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });
      window.addEventListener('pointerleave', this.onPointerLeaveBound, { passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
    this.canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.cssWidth = Math.max(1, Math.floor(width));
    this.cssHeight = Math.max(1, Math.floor(height));

    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.baseDpr = this.isSoftwareGl ? 1 : Math.min(deviceDpr, 1.75);
    this.syncSizeToRenderer();

    if (!this.renderer) {
      this.initFallbackColumns();
    }
    if (this.effectiveReducedMotion && this.config.enabled) {
      this.renderStaticFrame();
    }
  }

  applyConfig(config: DigitalRainConfig, systemReducedMotion: boolean, systemHighContrast: boolean): void {
    if (this.disposed) return;
    this.config = config;
    this.effectiveReducedMotion = config.respectReducedMotion && systemReducedMotion;
    this.effectiveHighContrast = config.highContrast || systemHighContrast;

    this.syncColorsAndAtlas();

    if (!config.enabled) {
      this.stopLoop();
      this.clearSurface();
      this.emitMetrics(0, 0);
      return;
    }

    if (this.effectiveReducedMotion) {
      this.stopLoop();
      this.renderStaticFrame();
      return;
    }

    this.startLoop();
  }

  renderStaticFrame(): void {
    if (this.disposed || this.contextLost) return;
    this.elapsedTime = 12.5;
    this.smoothMouseActive = 0;

    if (this.renderer && this.scene && this.camera && this.uniforms) {
      this.updateShaderUniforms();
      this.renderer.render(this.scene, this.camera);
    } else if (this.ctx2d) {
      this.drawFallbackFrame(0.016);
    }

    this.emitMetrics(0, 0, 'reduced-motion');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();

    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this.onPointerMoveBound);
      window.removeEventListener('pointerleave', this.onPointerLeaveBound);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.disposeThreeObjects();
    this.ctx2d = null;
  }

  private disposeThreeObjects(): void {
    if (this.quadMesh && this.scene) {
      this.scene.remove(this.quadMesh);
    }
    this.geometry?.dispose();
    this.material?.dispose();
    this.atlas?.dispose();
    this.renderer?.dispose();

    this.quadMesh = null;
    this.geometry = null;
    this.material = null;
    this.uniforms = null;
    this.atlas = null;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
  }

  private syncSizeToRenderer(): void {
    this.activeDpr = Math.max(0.7, Math.min(2, Number((this.baseDpr * this.dprScale).toFixed(2))));

    if (this.renderer) {
      this.renderer.setPixelRatio(this.activeDpr);
      this.renderer.setSize(this.cssWidth, this.cssHeight, false);
      this.canvas.style.width = `${this.cssWidth}px`;
      this.canvas.style.height = `${this.cssHeight}px`;
      if (this.uniforms) {
        this.uniforms.uResolution.value.set(this.cssWidth * this.activeDpr, this.cssHeight * this.activeDpr);
      }
      return;
    }

    this.canvas.width = Math.max(1, Math.floor(this.cssWidth * this.activeDpr));
    this.canvas.height = Math.max(1, Math.floor(this.cssHeight * this.activeDpr));
    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;
    if (this.ctx2d) {
      this.ctx2d.setTransform(this.activeDpr, 0, 0, this.activeDpr, 0, 0);
    }
  }

  private syncColorsAndAtlas(): void {
    const def = DIGITAL_RAIN_GLYPH_SETS[this.config.glyphSet] ?? DIGITAL_RAIN_GLYPH_SETS.binary;
    this.fallbackGlyphChars = Array.from(def.glyphs);

    if (this.atlas) {
      this.atlas.update(this.config.glyphSet, this.effectiveHighContrast);
    }

    if (this.uniforms) {
      hexToRgbNormalized(this.config.customHeadColor, this.colorBuffer, 0);
      hexToRgbNormalized(this.config.customPrimaryColor, this.colorBuffer, 3);
      hexToRgbNormalized(this.config.customSecondaryColor, this.colorBuffer, 6);

      this.uniforms.uHeadColor.value.setRGB(this.colorBuffer[0], this.colorBuffer[1], this.colorBuffer[2]);
      this.uniforms.uPrimaryColor.value.setRGB(this.colorBuffer[3], this.colorBuffer[4], this.colorBuffer[5]);
      this.uniforms.uSecondaryColor.value.setRGB(
        this.colorBuffer[6],
        this.colorBuffer[7],
        this.colorBuffer[8],
      );

      this.uniforms.uParams.value.set(
        this.config.density,
        this.config.velocity,
        this.config.decayRate,
        this.config.parallaxStrength,
      );

      const glyphCount = this.atlas ? this.atlas.glyphCount : 64;
      this.uniforms.uAtlasInfo.value.set(
        ATLAS_GRID_COLS,
        ATLAS_GRID_ROWS,
        glyphCount,
        this.effectiveHighContrast ? 1 : 0,
      );
    }
  }

  private updateShaderUniforms(): void {
    if (!this.uniforms) return;
    this.uniforms.uTime.value = this.elapsedTime;
    this.uniforms.uMouse.value.set(
      this.smoothMouseX,
      this.smoothMouseY,
      this.smoothMouseActive,
      this.smoothMouseActive,
    );
    this.uniforms.uMouseVel.value.set(this.smoothVelX, this.smoothVelY);
    this.uniforms.uParams.value.set(
      this.config.density,
      this.config.velocity,
      this.config.decayRate,
      this.config.parallaxStrength,
    );
  }

  private clearSurface(): void {
    if (this.renderer) {
      this.renderer.clear();
    } else if (this.ctx2d) {
      this.ctx2d.clearRect(0, 0, this.cssWidth, this.cssHeight);
    }
  }

  private startLoop(): void {
    if (this.running || this.disposed || this.contextLost) return;
    this.running = true;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastTickNow = now;
    this.lastRenderNow = now;
    this.lastMetricsEmitNow = now;
    this.scheduleNextFrame();
  }

  private stopLoop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = 0;
    }
  }

  private scheduleNextFrame(): void {
    if (!this.running || this.disposed || this.contextLost) return;

    if (this.isSoftwareGl && this.renderer) {
      this.afterDraw(() => this.tick());
    } else {
      this.rafId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer?.getContext() as WebGL2RenderingContext | undefined;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.timerId = window.setTimeout(cb, 80);
      return;
    }

    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();

    const poll = (): void => {
      if (!this.running || this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.timerId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timerId = window.setTimeout(cb, 80);
      }
    };

    this.timerId = window.setTimeout(poll, 5);
  }

  private tick(frameTimestamp?: number): void {
    if (!this.running || this.disposed || this.contextLost) return;

    const now = frameTimestamp ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());

    if (this.pausedByVisibility) {
      this.lastTickNow = now;
      this.lastRenderNow = now;
      this.scheduleNextFrame();
      return;
    }

    const minIntervalMs = 1000 / Math.max(30, this.config.targetFps);
    const sinceLastRender = now - this.lastRenderNow;
    if (!this.isSoftwareGl && sinceLastRender < minIntervalMs * 0.92) {
      this.scheduleNextFrame();
      return;
    }

    const dtSec = Math.min(0.1, Math.max(0.001, (now - this.lastTickNow) / 1000));
    this.lastTickNow = now;
    this.lastRenderNow = now;
    this.elapsedTime += dtSec;

    this.smoothMouseX = THREE.MathUtils.damp(this.smoothMouseX, this.targetMouseX, 10, dtSec);
    this.smoothMouseY = THREE.MathUtils.damp(this.smoothMouseY, this.targetMouseY, 10, dtSec);
    this.smoothMouseActive = THREE.MathUtils.damp(this.smoothMouseActive, this.targetMouseActive, 5.5, dtSec);
    this.smoothVelX = THREE.MathUtils.damp(this.smoothVelX, this.targetVelX, 8, dtSec);
    this.smoothVelY = THREE.MathUtils.damp(this.smoothVelY, this.targetVelY, 8, dtSec);
    this.targetVelX *= 0.84;
    this.targetVelY *= 0.84;
    if (this.targetMouseActive > 0) {
      this.targetMouseActive = Math.max(0, this.targetMouseActive - dtSec * 0.45);
    }

    const renderStart = typeof performance !== 'undefined' ? performance.now() : now;
    if (this.renderer && this.scene && this.camera && this.uniforms) {
      this.updateShaderUniforms();
      this.renderer.render(this.scene, this.camera);
    } else if (this.ctx2d) {
      this.drawFallbackFrame(dtSec);
    }
    const renderDuration = (typeof performance !== 'undefined' ? performance.now() : now) - renderStart;

    this.recordFrameBudget(Math.max(sinceLastRender, renderDuration), now);
    this.scheduleNextFrame();
  }

  private recordFrameBudget(frameDeltaMs: number, now: number): void {
    this.frameTimeRing[this.frameRingIndex] = frameDeltaMs;
    this.frameRingIndex = (this.frameRingIndex + 1) % FRAME_RING_SIZE;
    if (this.frameRingFilled < FRAME_RING_SIZE) {
      this.frameRingFilled++;
    }

    if (now - this.lastMetricsEmitNow < 500) {
      return;
    }
    this.lastMetricsEmitNow = now;

    let sum = 0;
    const count = Math.max(1, this.frameRingFilled);
    for (let i = 0; i < count; i++) {
      sum += this.frameTimeRing[i];
    }
    const avgFrameMs = sum / count;
    const targetBudget = 1000 / Math.max(30, this.config.targetFps);

    if (this.config.adaptiveThrottling && !this.isSoftwareGl && count >= 12) {
      if (avgFrameMs > targetBudget * 1.28 && this.dprScale > 0.7) {
        this.dprScale = this.dprScale > 0.86 ? 0.85 : 0.7;
        this.throttled = true;
        this.syncSizeToRenderer();
      } else if (avgFrameMs < targetBudget * 0.72 && this.dprScale < 1.0) {
        this.dprScale = this.dprScale < 0.84 ? 0.85 : 1.0;
        this.throttled = this.dprScale < 1.0;
        this.syncSizeToRenderer();
      } else {
        this.throttled = this.dprScale < 1.0;
      }
    } else {
      if (!this.config.adaptiveThrottling && this.dprScale !== 1.0) {
        this.dprScale = 1.0;
        this.syncSizeToRenderer();
      }
      this.throttled = this.isSoftwareGl;
    }

    const fps = avgFrameMs > 0 ? Math.min(120, Math.round(1000 / avgFrameMs)) : this.config.targetFps;
    this.emitMetrics(fps, Number(avgFrameMs.toFixed(1)));
  }

  private emitMetrics(fps: number, frameTimeMs: number, modeOverride?: RainRendererMode): void {
    if (!this.onMetrics) return;
    this.onMetrics({
      fps,
      frameTimeMs,
      activeDpr: this.activeDpr,
      columnCount: this.computeEstimatedColumnCount(),
      rendererMode: modeOverride ?? this.rendererMode,
      throttled: this.throttled,
    });
  }

  private computeEstimatedColumnCount(): number {
    const densityNorm = Math.min(1, Math.max(0, (this.config.density - 0.3) / 1.7));
    const cellPx = 30 - densityNorm * 16;
    return Math.max(8, Math.floor(this.cssWidth / cellPx));
  }

  private handlePointerMove(event: PointerEvent): void {
    if (this.cssWidth <= 0 || this.cssHeight <= 0) return;
    const nx = Math.min(1, Math.max(0, event.clientX / this.cssWidth));
    const ny = Math.min(1, Math.max(0, event.clientY / this.cssHeight));
    this.targetVelX = Math.max(-0.25, Math.min(0.25, (nx - this.prevPointerX) * 2.5));
    this.targetVelY = Math.max(-0.25, Math.min(0.25, (ny - this.prevPointerY) * 2.5));
    this.prevPointerX = nx;
    this.prevPointerY = ny;
    this.targetMouseX = nx;
    this.targetMouseY = ny;
    this.targetMouseActive = 1.0;
  }

  private handleVisibilityChange(): void {
    this.pausedByVisibility = typeof document !== 'undefined' ? document.hidden : false;
  }

  private initFallbackColumns(): void {
    const count = Math.min(MAX_FALLBACK_COLUMNS, this.computeEstimatedColumnCount());
    this.fallbackColumnCount = count;
    const gutter = this.cssWidth / Math.max(1, count);

    for (let i = 0; i < count; i++) {
      const base = i * FALLBACK_STRIDE;
      this.fallbackColumns[base] = i * gutter + gutter * 0.25;
      this.fallbackColumns[base + 1] = Math.random() * this.cssHeight;
      this.fallbackColumns[base + 2] = 0.45 + Math.random() * 0.65;
      this.fallbackColumns[base + 3] = 10 + Math.floor(Math.random() * 10);
      // Flag ~45% of columns as secondary-tinted or inactive in draw pass via fractional value.
      this.fallbackColumns[base + 4] = Math.random();
    }
  }

  private drawFallbackFrame(dtSec: number): void {
    const ctx = this.ctx2d;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);
    const glyphSize = this.cssWidth < 640 ? 15 : 14;
    ctx.font = `${this.effectiveHighContrast ? '700' : '300'} ${glyphSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'top';

    const densityNorm = Math.min(1, Math.max(0, (this.config.density - 0.3) / 1.7));
    const activeCutoff = Math.min(0.62, Math.max(0.14, 0.18 + densityNorm * 0.34));
    const speedStep = dtSec * 18 * this.config.velocity;
    const decayMultiplier = Math.max(0.45, Math.min(1.6, 1.35 - this.config.decayRate * 0.3));
    const chars = this.fallbackGlyphChars;
    const charLen = Math.max(1, chars.length);

    for (let c = 0; c < this.fallbackColumnCount; c++) {
      const base = c * FALLBACK_STRIDE;
      const colSeed = this.fallbackColumns[base + 4];
      if (colSeed > activeCutoff) continue;

      const x = this.fallbackColumns[base];
      let y = this.fallbackColumns[base + 1] + this.fallbackColumns[base + 2] * speedStep;
      const trail = Math.max(5, Math.floor(this.fallbackColumns[base + 3] * decayMultiplier));
      const isSecondary = colSeed > activeCutoff * 0.82;

      if (y - trail * glyphSize > this.cssHeight + glyphSize * 8) {
        y = -Math.random() * this.cssHeight * 0.65 - glyphSize * 4;
      }
      this.fallbackColumns[base + 1] = y;

      for (let i = 0; i < trail; i++) {
        const gy = y - i * glyphSize;
        if (gy < -glyphSize || gy > this.cssHeight) continue;
        const fade = Math.pow(1 - i / trail, 1.45);
        ctx.fillStyle =
          i === 0
            ? this.config.customHeadColor
            : isSecondary
              ? this.config.customSecondaryColor
              : this.config.customPrimaryColor;
        ctx.globalAlpha = fade * (i === 0 ? 0.58 : this.effectiveHighContrast ? 0.65 : 0.28);
        const bitHash = Math.abs(Math.sin((c + 1) * 12.9898 + (i + 1) * 78.233) * 43758.5453);
        const ch = chars[Math.floor(bitHash) % charLen] ?? '0';
        ctx.fillText(ch, x, gy);
      }
    }
    ctx.globalAlpha = 1;
  }
}

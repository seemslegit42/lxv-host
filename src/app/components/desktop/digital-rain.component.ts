import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { AtmosphereService } from '../../services/atmosphere.service';
import { WebGLRainEngine } from './rain/webgl-rain-engine';

@Component({
  selector: 'app-digital-rain',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #surface class="block h-full w-full" aria-hidden="true"></canvas>`,
  styles: `
    :host {
      display: block;
      position: absolute;
      inset: 0;
      pointer-events: none;
      mix-blend-mode: screen;
      opacity: 0.42;
      z-index: 1;
    }
  `,
})
export class DigitalRainComponent {
  private readonly surface = viewChild.required<ElementRef<HTMLCanvasElement>>('surface');
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly atmosphere = inject(AtmosphereService);

  private readonly systemReducedMotion = signal(false);
  private readonly systemHighContrast = signal(false);
  private engine: WebGLRainEngine | null = null;

  constructor() {
    effect(() => {
      const cfg = this.atmosphere.rainConfig();
      const reduced = this.systemReducedMotion();
      const contrast = this.systemHighContrast();
      if (this.engine) {
        this.engine.applyConfig(cfg, reduced, contrast);
      }
    });

    afterNextRender(() => this.initializeEngine());
  }

  private initializeEngine(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const contrastQuery = window.matchMedia('(prefers-contrast: more)');
    this.systemReducedMotion.set(reducedMotionQuery.matches);
    this.systemHighContrast.set(contrastQuery.matches);

    const onReducedMotionChange = (e: MediaQueryListEvent): void => {
      this.systemReducedMotion.set(e.matches);
    };
    const onContrastChange = (e: MediaQueryListEvent): void => {
      this.systemHighContrast.set(e.matches);
    };

    reducedMotionQuery.addEventListener('change', onReducedMotionChange);
    contrastQuery.addEventListener('change', onContrastChange);

    const canvas = this.surface().nativeElement;
    const engine = new WebGLRainEngine({
      canvas,
      onMetrics: (metrics) => this.atmosphere.updateMetrics(metrics),
    });
    this.engine = engine;

    const syncDimensions = (): void => {
      const host = canvas.parentElement ?? canvas;
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      engine.resize(width, height);
    };

    syncDimensions();
    engine.applyConfig(this.atmosphere.rainConfig(), this.systemReducedMotion(), this.systemHighContrast());

    const observer = new ResizeObserver(() => syncDimensions());
    observer.observe(canvas.parentElement ?? canvas);

    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
      contrastQuery.removeEventListener('change', onContrastChange);
      engine.dispose();
      this.engine = null;
    });
  }
}

import { computed, Injectable, signal } from '@angular/core';
import {
  clampRainNumber,
  ColorGradientPresetId,
  DEFAULT_DIGITAL_RAIN_CONFIG,
  DIGITAL_RAIN_GLYPH_SETS,
  DIGITAL_RAIN_GRADIENTS,
  DigitalRainConfig,
  DigitalRainMetrics,
  GlyphSetId,
  sanitizeHexColor,
} from '../models/digital-rain.models';

const STORAGE_KEY = 'lxvos.desktop.digital-rain';
const CONFIG_STORAGE_KEY = 'lxvos.desktop.digital-rain.config';

@Injectable({ providedIn: 'root' })
export class AtmosphereService {
  private readonly configState = signal<DigitalRainConfig>({ ...DEFAULT_DIGITAL_RAIN_CONFIG });
  private readonly metricsState = signal<DigitalRainMetrics>({
    fps: 60,
    frameTimeMs: 16.6,
    activeDpr: 1,
    columnCount: 0,
    rendererMode: 'webgl2',
    throttled: false,
  });

  readonly rainConfig = this.configState.asReadonly();
  readonly rainEnabled = computed(() => this.configState().enabled);
  readonly rainMetrics = this.metricsState.asReadonly();

  constructor() {
    this.hydrate();
  }

  setRainEnabled(enabled: boolean): void {
    this.configState.update((curr) => ({ ...curr, enabled }));
    this.persistAll();
  }

  toggleRain(): void {
    this.setRainEnabled(!this.configState().enabled);
  }

  updateRainConfig(patch: Partial<DigitalRainConfig>): void {
    this.configState.update((curr) => {
      const merged: DigitalRainConfig = {
        ...curr,
        ...patch,
        density: clampRainNumber(patch.density ?? curr.density, 0.3, 2.0, curr.density),
        velocity: clampRainNumber(patch.velocity ?? curr.velocity, 0.2, 2.5, curr.velocity),
        decayRate: clampRainNumber(patch.decayRate ?? curr.decayRate, 0.3, 2.5, curr.decayRate),
        parallaxStrength: clampRainNumber(
          patch.parallaxStrength ?? curr.parallaxStrength,
          0.0,
          2.0,
          curr.parallaxStrength,
        ),
        targetFps:
          patch.targetFps === 30 || patch.targetFps === 60 || patch.targetFps === 120
            ? patch.targetFps
            : curr.targetFps,
        glyphSet:
          patch.glyphSet && patch.glyphSet in DIGITAL_RAIN_GLYPH_SETS ? patch.glyphSet : curr.glyphSet,
        gradientPreset:
          patch.gradientPreset && patch.gradientPreset in DIGITAL_RAIN_GRADIENTS
            ? patch.gradientPreset
            : curr.gradientPreset,
        customHeadColor: sanitizeHexColor(
          patch.customHeadColor ?? curr.customHeadColor,
          curr.customHeadColor,
        ),
        customPrimaryColor: sanitizeHexColor(
          patch.customPrimaryColor ?? curr.customPrimaryColor,
          curr.customPrimaryColor,
        ),
        customSecondaryColor: sanitizeHexColor(
          patch.customSecondaryColor ?? curr.customSecondaryColor,
          curr.customSecondaryColor,
        ),
      };
      return merged;
    });
    this.persistAll();
  }

  setGlyphSet(glyphSet: GlyphSetId): void {
    if (!(glyphSet in DIGITAL_RAIN_GLYPH_SETS)) return;
    this.updateRainConfig({ glyphSet });
  }

  setGradientPreset(gradientPreset: ColorGradientPresetId): void {
    const preset = DIGITAL_RAIN_GRADIENTS[gradientPreset];
    if (!preset) return;
    this.updateRainConfig({
      gradientPreset,
      customHeadColor: preset.headColor,
      customPrimaryColor: preset.primaryColor,
      customSecondaryColor: preset.secondaryColor,
      highContrast: gradientPreset === 'high-contrast' ? true : this.configState().highContrast,
    });
  }

  setHighContrast(highContrast: boolean): void {
    if (highContrast) {
      const hc = DIGITAL_RAIN_GRADIENTS['high-contrast'];
      this.updateRainConfig({
        highContrast: true,
        gradientPreset: 'high-contrast',
        customHeadColor: hc.headColor,
        customPrimaryColor: hc.primaryColor,
        customSecondaryColor: hc.secondaryColor,
      });
    } else {
      const def = DIGITAL_RAIN_GRADIENTS['verdigris-neon'];
      const wasHighContrastPreset = this.configState().gradientPreset === 'high-contrast';
      this.updateRainConfig({
        highContrast: false,
        gradientPreset: wasHighContrastPreset ? 'verdigris-neon' : this.configState().gradientPreset,
        customHeadColor: wasHighContrastPreset ? def.headColor : this.configState().customHeadColor,
        customPrimaryColor: wasHighContrastPreset ? def.primaryColor : this.configState().customPrimaryColor,
        customSecondaryColor: wasHighContrastPreset
          ? def.secondaryColor
          : this.configState().customSecondaryColor,
      });
    }
  }

  resetRainConfig(): void {
    this.configState.set({ ...DEFAULT_DIGITAL_RAIN_CONFIG });
    this.persistAll();
  }

  updateMetrics(metrics: DigitalRainMetrics): void {
    this.metricsState.set(metrics);
  }

  private persistAll(): void {
    const cfg = this.configState();
    try {
      localStorage.setItem(STORAGE_KEY, cfg.enabled ? '1' : '0');
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Keep the in-memory preference even if storage is unavailable.
    }
  }

  private hydrate(): void {
    try {
      const storedToggle = localStorage.getItem(STORAGE_KEY);
      const storedConfigJson = localStorage.getItem(CONFIG_STORAGE_KEY);

      let hydrated: DigitalRainConfig = { ...DEFAULT_DIGITAL_RAIN_CONFIG };
      if (storedConfigJson) {
        const parsed = JSON.parse(storedConfigJson) as Partial<DigitalRainConfig>;
        hydrated = {
          ...hydrated,
          ...parsed,
          density: clampRainNumber(parsed.density, 0.3, 2.0, hydrated.density),
          velocity: clampRainNumber(parsed.velocity, 0.2, 2.5, hydrated.velocity),
          decayRate: clampRainNumber(parsed.decayRate, 0.3, 2.5, hydrated.decayRate),
          parallaxStrength: clampRainNumber(parsed.parallaxStrength, 0.0, 2.0, hydrated.parallaxStrength),
          targetFps:
            parsed.targetFps === 30 || parsed.targetFps === 60 || parsed.targetFps === 120
              ? parsed.targetFps
              : hydrated.targetFps,
          glyphSet:
            parsed.glyphSet && parsed.glyphSet in DIGITAL_RAIN_GLYPH_SETS
              ? parsed.glyphSet
              : hydrated.glyphSet,
          gradientPreset:
            parsed.gradientPreset && parsed.gradientPreset in DIGITAL_RAIN_GRADIENTS
              ? parsed.gradientPreset
              : hydrated.gradientPreset,
          customHeadColor: sanitizeHexColor(parsed.customHeadColor, hydrated.customHeadColor),
          customPrimaryColor: sanitizeHexColor(parsed.customPrimaryColor, hydrated.customPrimaryColor),
          customSecondaryColor: sanitizeHexColor(parsed.customSecondaryColor, hydrated.customSecondaryColor),
        };
      }

      if (storedToggle === '0') {
        hydrated.enabled = false;
      } else if (storedToggle === '1') {
        hydrated.enabled = true;
      }

      this.configState.set(hydrated);
    } catch {
      this.configState.set({ ...DEFAULT_DIGITAL_RAIN_CONFIG });
    }
  }
}

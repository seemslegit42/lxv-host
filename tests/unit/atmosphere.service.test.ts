import { beforeEach, describe, expect, it } from 'bun:test';
import {
  DEFAULT_DIGITAL_RAIN_CONFIG,
  DIGITAL_RAIN_GRADIENTS,
  hexToRgbNormalized,
} from '../../src/app/models/digital-rain.models';
import { AtmosphereService } from '../../src/app/services/atmosphere.service';

describe('AtmosphereService', () => {
  beforeEach(() => {
    try {
      localStorage.removeItem('lxvos.desktop.digital-rain');
      localStorage.removeItem('lxvos.desktop.digital-rain.config');
    } catch {
      // jsdom may not persist between files
    }
  });

  it('enables digital rain by default with full config defaults', () => {
    const service = new AtmosphereService();
    expect(service.rainEnabled()).toBe(true);
    expect(service.rainConfig()).toEqual(DEFAULT_DIGITAL_RAIN_CONFIG);
  });

  it('persists the rain toggle', () => {
    const service = new AtmosphereService();
    service.setRainEnabled(false);
    expect(localStorage.getItem('lxvos.desktop.digital-rain')).toBe('0');

    const restored = new AtmosphereService();
    expect(restored.rainEnabled()).toBe(false);

    restored.toggleRain();
    expect(restored.rainEnabled()).toBe(true);
    expect(localStorage.getItem('lxvos.desktop.digital-rain')).toBe('1');
  });

  it('clamps numeric parameters and rejects invalid colors or presets', () => {
    const service = new AtmosphereService();
    service.updateRainConfig({
      density: 99,
      velocity: -5,
      decayRate: Number.NaN,
      parallaxStrength: 42,
      customHeadColor: 'not-a-hex',
      targetFps: 999 as 60,
    });

    const cfg = service.rainConfig();
    expect(cfg.density).toBe(2.0);
    expect(cfg.velocity).toBe(0.2);
    expect(cfg.decayRate).toBe(DEFAULT_DIGITAL_RAIN_CONFIG.decayRate);
    expect(cfg.parallaxStrength).toBe(2.0);
    expect(cfg.customHeadColor).toBe(DEFAULT_DIGITAL_RAIN_CONFIG.customHeadColor);
    expect(cfg.targetFps).toBe(60);
  });

  it('applies gradient presets, high-contrast mode, glyph sets, and resets cleanly', () => {
    const service = new AtmosphereService();
    service.setGlyphSet('greek');
    service.setGradientPreset('cyber-magenta');

    expect(service.rainConfig().glyphSet).toBe('greek');
    expect(service.rainConfig().gradientPreset).toBe('cyber-magenta');
    expect(service.rainConfig().customPrimaryColor).toBe(
      DIGITAL_RAIN_GRADIENTS['cyber-magenta'].primaryColor,
    );

    service.setHighContrast(true);
    expect(service.rainConfig().highContrast).toBe(true);
    expect(service.rainConfig().gradientPreset).toBe('high-contrast');

    const rehydrated = new AtmosphereService();
    expect(rehydrated.rainConfig().glyphSet).toBe('greek');
    expect(rehydrated.rainConfig().highContrast).toBe(true);

    rehydrated.resetRainConfig();
    expect(rehydrated.rainConfig()).toEqual(DEFAULT_DIGITAL_RAIN_CONFIG);
  });

  it('writes normalized RGB into a pooled Float32Array without allocating', () => {
    const buf = new Float32Array(6);
    hexToRgbNormalized('#FF8000', buf, 0);
    hexToRgbNormalized('#00FF80', buf, 3);

    expect(buf[0]).toBeCloseTo(1, 3);
    expect(buf[1]).toBeCloseTo(128 / 255, 3);
    expect(buf[2]).toBeCloseTo(0, 3);
    expect(buf[3]).toBeCloseTo(0, 3);
    expect(buf[4]).toBeCloseTo(1, 3);
    expect(buf[5]).toBeCloseTo(128 / 255, 3);
  });
});

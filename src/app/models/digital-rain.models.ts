export type GlyphSetId = 'letters' | 'greek' | 'binary' | 'katakana';

export type ColorGradientPresetId =
  | 'verdigris-neon'
  | 'cyber-magenta'
  | 'emerald-core'
  | 'amber-terminal'
  | 'high-contrast';

export type RainRendererMode = 'webgl2' | 'webgl1' | 'canvas2d-fallback' | 'reduced-motion';

export interface DigitalRainConfig {
  enabled: boolean;
  density: number; // 0.3 to 2.0
  velocity: number; // 0.2 to 2.5
  decayRate: number; // 0.3 to 2.5
  glyphSet: GlyphSetId;
  gradientPreset: ColorGradientPresetId;
  customHeadColor: string;
  customPrimaryColor: string;
  customSecondaryColor: string;
  parallaxStrength: number; // 0.0 to 2.0
  targetFps: 30 | 60 | 120;
  adaptiveThrottling: boolean;
  highContrast: boolean;
  respectReducedMotion: boolean;
}

export interface DigitalRainMetrics {
  fps: number;
  frameTimeMs: number;
  activeDpr: number;
  columnCount: number;
  rendererMode: RainRendererMode;
  throttled: boolean;
}

export interface GradientPresetDefinition {
  id: ColorGradientPresetId;
  label: string;
  headColor: string;
  primaryColor: string;
  secondaryColor: string;
}

export interface GlyphSetDefinition {
  id: GlyphSetId;
  label: string;
  glyphs: string;
}

export const DIGITAL_RAIN_GLYPH_SETS: Record<GlyphSetId, GlyphSetDefinition> = {
  letters: {
    id: 'letters',
    label: 'Alphabet Letters (A-Z)',
    glyphs: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  },
  greek: {
    id: 'greek',
    label: 'Greek Alphabet',
    glyphs: 'ΛΞΔΘΣΦΨΩΠΓαβγδεζηθικλμνξοπρστυφχψω',
  },
  binary: {
    id: 'binary',
    label: 'Binary Matrix (0 / 1)',
    glyphs: '01011001011010010101110001010110',
  },
  katakana: {
    id: 'katakana',
    label: 'Katakana Symbols',
    glyphs: 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン',
  },
};

export const DIGITAL_RAIN_GRADIENTS: Record<ColorGradientPresetId, GradientPresetDefinition> = {
  'verdigris-neon': {
    id: 'verdigris-neon',
    label: 'Verdigris Neon',
    headColor: '#F5FFFA',
    primaryColor: '#3EB991',
    secondaryColor: '#E0218A',
  },
  'cyber-magenta': {
    id: 'cyber-magenta',
    label: 'Cyber Magenta',
    headColor: '#FFF5FB',
    primaryColor: '#E0218A',
    secondaryColor: '#7C3AED',
  },
  'emerald-core': {
    id: 'emerald-core',
    label: 'Emerald Core',
    headColor: '#ECFFF6',
    primaryColor: '#10B981',
    secondaryColor: '#0EA5E9',
  },
  'amber-terminal': {
    id: 'amber-terminal',
    label: 'Amber Terminal',
    headColor: '#FFFBEB',
    primaryColor: '#F59E0B',
    secondaryColor: '#EF4444',
  },
  'high-contrast': {
    id: 'high-contrast',
    label: 'High Contrast (WCAG)',
    headColor: '#FFFFFF',
    primaryColor: '#5EEAD4',
    secondaryColor: '#FDE047',
  },
};

export const DEFAULT_DIGITAL_RAIN_CONFIG: DigitalRainConfig = {
  enabled: true,
  density: 1.0,
  velocity: 1.0,
  decayRate: 1.0,
  glyphSet: 'letters',
  gradientPreset: 'verdigris-neon',
  customHeadColor: DIGITAL_RAIN_GRADIENTS['verdigris-neon'].headColor,
  customPrimaryColor: DIGITAL_RAIN_GRADIENTS['verdigris-neon'].primaryColor,
  customSecondaryColor: DIGITAL_RAIN_GRADIENTS['verdigris-neon'].secondaryColor,
  parallaxStrength: 1.0,
  targetFps: 60,
  adaptiveThrottling: true,
  highContrast: false,
  respectReducedMotion: true,
};

export function clampRainNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeHexColor(hex: unknown, fallback: string): string {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return fallback;
}

export function hexToRgbNormalized(hex: string, out: Float32Array, offset = 0): void {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#3EB991';
  out[offset] = Number.parseInt(clean.slice(1, 3), 16) / 255;
  out[offset + 1] = Number.parseInt(clean.slice(3, 5), 16) / 255;
  out[offset + 2] = Number.parseInt(clean.slice(5, 7), 16) / 255;
}

import { describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import {
  ATLAS_GRID_COLS,
  ATLAS_GRID_ROWS,
  getGlyphAtlasLayout,
} from '../../src/app/components/desktop/rain/glyph-atlas';
import {
  createRainShaderMaterial,
  RAIN_FRAGMENT_SHADER_GLSL1,
  RAIN_FRAGMENT_SHADER_GLSL3,
  RAIN_VERTEX_SHADER_GLSL1,
  RAIN_VERTEX_SHADER_GLSL3,
} from '../../src/app/components/desktop/rain/rain-shaders';
import { WebGLRainEngine } from '../../src/app/components/desktop/rain/webgl-rain-engine';
import { DEFAULT_DIGITAL_RAIN_CONFIG, DigitalRainMetrics } from '../../src/app/models/digital-rain.models';

function createMockCanvasElement(): HTMLCanvasElement {
  const mockCtx = {
    clearRect: () => {},
    fillText: () => {},
    setTransform: () => {},
    font: '',
    textBaseline: 'top',
    fillStyle: '',
    globalAlpha: 1,
  };
  return {
    width: 0,
    height: 0,
    style: { width: '', height: '' },
    getContext: (type: string) => (type === '2d' ? mockCtx : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
}

describe('DigitalRain Three.js Subsystems', () => {
  it('generates bounded glyph atlas layouts for all character sets', () => {
    const sets = ['letters', 'greek', 'binary', 'katakana'] as const;
    for (const setId of sets) {
      const layout = getGlyphAtlasLayout(setId);
      expect(layout.cols).toBe(ATLAS_GRID_COLS);
      expect(layout.rows).toBe(ATLAS_GRID_ROWS);
      expect(layout.glyphCount).toBeGreaterThan(0);
      expect(layout.glyphCount).toBeLessThanOrEqual(ATLAS_GRID_COLS * ATLAS_GRID_ROWS);
      expect(layout.glyphs.length).toBe(layout.glyphCount);
    }
  });

  it('provides CSP-safe static GLSL3 and GLSL1 shaders without dynamic code evaluation', () => {
    const sources = [
      RAIN_VERTEX_SHADER_GLSL3,
      RAIN_FRAGMENT_SHADER_GLSL3,
      RAIN_VERTEX_SHADER_GLSL1,
      RAIN_FRAGMENT_SHADER_GLSL1,
    ];
    for (const src of sources) {
      expect(src).not.toContain('eval(');
      expect(src).not.toContain('new Function');
      expect(src.length).toBeGreaterThan(40);
    }

    expect(RAIN_FRAGMENT_SHADER_GLSL3).toContain('uniform sampler2D uAtlas;');
    expect(RAIN_FRAGMENT_SHADER_GLSL3).toContain('uniform vec4 uMouse;');
    expect(RAIN_FRAGMENT_SHADER_GLSL3).toContain('out vec4 fragColor;');
    expect(RAIN_FRAGMENT_SHADER_GLSL1).toContain('gl_FragColor');
  });

  it('constructs reusable Three.js ShaderMaterial uniforms for WebGL2 and WebGL1', () => {
    const dummyTexture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const gl2 = createRainShaderMaterial(dummyTexture, true);
    const gl1 = createRainShaderMaterial(dummyTexture, false);

    expect(gl2.material.glslVersion).toBe(THREE.GLSL3);
    expect(gl1.material.glslVersion).toBe(THREE.GLSL1);
    expect(gl2.uniforms.uParams.value).toBeInstanceOf(THREE.Vector4);
    expect(gl2.uniforms.uHeadColor.value).toBeInstanceOf(THREE.Color);

    gl2.material.dispose();
    gl1.material.dispose();
    dummyTexture.dispose();
  });

  it('initializes WebGLRainEngine cleanly in fallback mode, renders static reduced-motion frame, and disposes', () => {
    const canvas = createMockCanvasElement();
    const recorded: DigitalRainMetrics[] = [];

    const engine = new WebGLRainEngine({
      canvas,
      onMetrics: (m) => recorded.push(m),
    });

    engine.resize(1440, 900);
    engine.applyConfig(
      { ...DEFAULT_DIGITAL_RAIN_CONFIG, density: 1.5, highContrast: true },
      true,
      false,
    );

    const last = recorded.at(-1);
    expect(last).toBeDefined();
    expect(last?.rendererMode).toBe('reduced-motion');
    expect(last?.columnCount).toBeGreaterThan(20);

    engine.applyConfig({ ...DEFAULT_DIGITAL_RAIN_CONFIG, enabled: false }, false, false);
    engine.dispose();
    engine.dispose();
  });
});

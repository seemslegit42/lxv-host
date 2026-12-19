import * as THREE from 'three';
import { DIGITAL_RAIN_GLYPH_SETS, GlyphSetId } from '../../../models/digital-rain.models';

export const ATLAS_GRID_COLS = 8;
export const ATLAS_GRID_ROWS = 8;
export const ATLAS_SIZE_PX = 512;
export const ATLAS_CELL_PX = ATLAS_SIZE_PX / ATLAS_GRID_COLS;

export interface GlyphAtlasLayout {
  glyphSet: GlyphSetId;
  cols: number;
  rows: number;
  glyphCount: number;
  glyphs: string[];
}

export function getGlyphAtlasLayout(glyphSet: GlyphSetId): GlyphAtlasLayout {
  const def = DIGITAL_RAIN_GLYPH_SETS[glyphSet] ?? DIGITAL_RAIN_GLYPH_SETS.letters;
  const maxCells = ATLAS_GRID_COLS * ATLAS_GRID_ROWS;
  const chars = Array.from(def.glyphs).slice(0, maxCells);
  return {
    glyphSet: def.id,
    cols: ATLAS_GRID_COLS,
    rows: ATLAS_GRID_ROWS,
    glyphCount: Math.max(1, chars.length),
    glyphs: chars.length > 0 ? chars : ['0', '1'],
  };
}

export class GlyphTextureAtlas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  readonly texture: THREE.CanvasTexture;

  private activeGlyphSet: GlyphSetId | null = null;
  private activeHighContrast: boolean | null = null;
  private currentGlyphCount = 64;

  constructor(maxAnisotropy = 1) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ATLAS_SIZE_PX;
    this.canvas.height = ATLAS_SIZE_PX;
    this.ctx = this.canvas.getContext('2d', { alpha: true });

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));

    this.update('letters', false);
  }

  get glyphCount(): number {
    return this.currentGlyphCount;
  }

  update(glyphSet: GlyphSetId, highContrast: boolean): boolean {
    if (this.activeGlyphSet === glyphSet && this.activeHighContrast === highContrast) {
      return false;
    }

    const layout = getGlyphAtlasLayout(glyphSet);
    this.activeGlyphSet = layout.glyphSet;
    this.activeHighContrast = highContrast;
    this.currentGlyphCount = layout.glyphCount;

    if (!this.ctx) {
      return true;
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, ATLAS_SIZE_PX, ATLAS_SIZE_PX);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const fontSize = highContrast ? Math.floor(ATLAS_CELL_PX * 0.72) : Math.floor(ATLAS_CELL_PX * 0.66);
    const fontWeight = highContrast ? '800' : '600';
    ctx.font = `${fontWeight} ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

    const count = layout.glyphs.length;
    for (let i = 0; i < count; i++) {
      const col = i % ATLAS_GRID_COLS;
      const row = Math.floor(i / ATLAS_GRID_COLS);
      const cx = col * ATLAS_CELL_PX + ATLAS_CELL_PX * 0.5;
      const cy = row * ATLAS_CELL_PX + ATLAS_CELL_PX * 0.52;
      const ch = layout.glyphs[i];

      if (highContrast) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.strokeText(ch, cx, cy);
      } else {
        ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
        ctx.shadowBlur = 4;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(ch, cx, cy);
      ctx.shadowBlur = 0;
    }

    this.texture.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.texture.dispose();
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}

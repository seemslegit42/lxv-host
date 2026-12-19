import { computed, Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'lxvos.desktop.wallpaper';
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

@Injectable({ providedIn: 'root' })
export class WallpaperService {
  private readonly customImage = signal<string | null>(null);

  public readonly imageUrl = this.customImage.asReadonly();
  public readonly hasCustom = computed(() => this.customImage() !== null);

  constructor() {
    this.hydrate();
  }

  public async setFromFile(file: File): Promise<void> {
    if (!ALLOWED_TYPES.has(file.type)) {
      throw new Error('Wallpaper must be PNG, JPEG, WebP, or GIF.');
    }
    if (file.size > MAX_BYTES) {
      throw new Error('Wallpaper image must be 5 MB or smaller.');
    }
    const dataUrl = await this.readAsDataUrl(file);
    this.customImage.set(dataUrl);
    this.persist(dataUrl);
  }

  public restoreDefault(): void {
    this.customImage.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore quota / private-mode failures.
    }
  }

  private hydrate(): void {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored?.startsWith('data:image/')) {
        this.customImage.set(stored);
      }
    } catch {
      this.customImage.set(null);
    }
  }

  private persist(dataUrl: string): void {
    try {
      localStorage.setItem(STORAGE_KEY, dataUrl);
    } catch {
      // Keep the in-memory wallpaper even if storage is full.
    }
  }

  private readAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result === 'string') {
          resolve(result);
          return;
        }
        reject(new Error('Could not read wallpaper file.'));
      };
      reader.onerror = () => reject(new Error('Could not read wallpaper file.'));
      reader.readAsDataURL(file);
    });
  }
}

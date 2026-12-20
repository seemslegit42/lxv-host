import '@angular/compiler';
import '@testing-library/jest-dom';
import { TestBed } from '@angular/core/testing';
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from '@angular/platform-browser-dynamic/testing';

// Tests must stay hermetic: Bun auto-loads .env, and a real APPWRITE_API_KEY
// flips the Appwrite SDK into live mode, making auth tests machine-dependent.
// CI has no .env and always exercises the local fallback, so drop the key here.
delete process.env.APPWRITE_API_KEY;

try {
  TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
} catch {
  // Already initialized
}

if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return mem.size;
    },
    clear() {
      mem.clear();
    },
    getItem(key: string) {
      return mem.has(key) ? (mem.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(mem.keys())[index] ?? null;
    },
    removeItem(key: string) {
      mem.delete(key);
    },
    setItem(key: string, value: string) {
      mem.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}

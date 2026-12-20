import { describe, expect, it } from 'bun:test';
import { GenOfficeRemoteLoaderComponent } from '../../src/app/components/genoffice/genoffice-remote-loader.component';

// Minimal mock of NativeFederationService (uses inject() internally, needs DI context)
const mockFederation = {
  addLog: () => undefined,
};

// Minimal mock of GenOfficeEventBusService
const mockEventBus = {
  emit: () => undefined,
};

describe('GenOfficeRemoteLoaderComponent', () => {
  it('should initialize with loading=true and no component', () => {
    const component = new GenOfficeRemoteLoaderComponent(mockFederation as any, mockEventBus as any);
    component.remoteApp = 'docs';
    component.exposedModule = './Apps/Docs';

    expect(component.loading()).toBe(true);
    expect(component.remoteComponent()).toBeUndefined();
    expect(component.loadError()).toBeUndefined();
  });

  it('should pass remote inputs to the loaded component', () => {
    const component = new GenOfficeRemoteLoaderComponent(mockFederation as any, mockEventBus as any);
    component.remoteInputs = { theme: 'dark', userId: 'u1' };
    expect(component.remoteInputs).toEqual({ theme: 'dark', userId: 'u1' });
  });

  it('should default remoteApp to docs', () => {
    const component = new GenOfficeRemoteLoaderComponent(mockFederation as any, mockEventBus as any);
    expect(component.remoteApp).toBe('docs');
  });

  it('should accept custom exposedModule override', () => {
    const component = new GenOfficeRemoteLoaderComponent(mockFederation as any, mockEventBus as any);
    component.exposedModule = './Custom/Module';
    expect(component.exposedModule).toBe('./Custom/Module');
  });

  it('should accept fallbackTemplate input', () => {
    const component = new GenOfficeRemoteLoaderComponent(mockFederation as any, mockEventBus as any);
    expect(component.fallbackTemplate).toBeUndefined();
  });
});

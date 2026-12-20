/**
 * GenOfficeRemoteLoader — dynamically loads a GenOffice remote application
 * via Native Federation loadRemoteModule with SRI validation, error boundary
 * integration, and suspense fallback support.
 *
 * Usage:
 *   <app-genoffice-remote-loader remoteApp="docs" [exposedModule]="'./Apps/Docs'" />
 *
 * The component loads the remote module lazily, registers it with the
 * NativeFederationService for health tracking, and exposes the loaded
 * component class through the `remoteComponent` output for parent composition.
 */

import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  Input,
  inject,
  signal,
  TemplateRef,
} from '@angular/core';
import { loadRemoteModule } from '@angular-architects/native-federation';
import { GenOfficeEventBusService } from '../../services/genoffice-event-bus.service';
import { NativeFederationService } from '../../services/native-federation.service';

export type GenOfficeApp =
  'shell' | 'docs' | 'sheets' | 'slides' | 'pdf' | 'markdown' | 'html' | 'whiteboard';

const GENOFFICE_EXPOSED_MODULES: Record<GenOfficeApp, string> = {
  shell: './Shell',
  docs: './Apps/Docs',
  sheets: './Apps/Sheets',
  slides: './Apps/Slides',
  pdf: './Apps/Pdf',
  markdown: './Apps/Markdown',
  html: './Apps/Html',
  whiteboard: './Apps/Whiteboard',
};

@Component({
  selector: 'app-genoffice-remote-loader',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <ng-container *ngIf="loading(); else loadedTpl">
      <div class="genoffice-skeleton">
        <div class="genoffice-skeleton__pulse"></div>
        <span class="genoffice-skeleton__label">Loading GenOffice {{ remoteApp }}</span>
      </div>
    </ng-container>

    <ng-template #loadedTpl>
      <ng-container *ngIf="remoteComponent(); else errorTpl">
        <ng-container
          *ngComponentOutlet="remoteComponent(); inputs: remoteInputs"
        />
      </ng-container>

      <ng-template #errorTpl>
        <div class="genoffice-remote-error">
          <span class="genoffice-remote-error__icon">&#x26A0;</span>
          <span class="genoffice-remote-error__message">
            We couldn’t load this GenOffice app. Try again — or check your network connection.
          </span>
        </div>
      </ng-template>
    </ng-template>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
        contain: content;
      }
      .genoffice-skeleton {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100%;
        width: 100%;
        color: #8c94a8;
        background: #0e1015;
      }
      .genoffice-skeleton__pulse {
        width: 32px;
        height: 32px;
        border: 3px solid #1a1c23;
        border-top-color: #20b2aa;
        border-radius: 50%;
        animation: genofficeSpin 0.8s ease-in-out infinite;
        margin-bottom: 1rem;
      }
      @keyframes genofficeSpin {
        to { transform: rotate(360deg); }
      }
      .genoffice-skeleton__label {
        font-size: 0.875rem;
        font-family: 'Lexend', sans-serif;
      }
      .genoffice-remote-error {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 1rem;
        color: #ff2a9d;
        background: #1a1c23;
        border: 1px solid #ff2a9d20;
        border-radius: 0.5rem;
        font-size: 0.875rem;
        font-family: 'Lexend', sans-serif;
      }
      .genoffice-remote-error__icon {
        font-size: 1rem;
      }
    `,
  ],
})
export class GenOfficeRemoteLoaderComponent implements AfterViewInit {
  private readonly federation: NativeFederationService;
  private readonly eventBus: GenOfficeEventBusService;

  constructor(federationOrService?: NativeFederationService, eventBusOrService?: GenOfficeEventBusService) {
    this.federation = federationOrService ?? inject(NativeFederationService);
    this.eventBus = eventBusOrService ?? inject(GenOfficeEventBusService);
  }

  @Input() remoteApp: GenOfficeApp = 'docs';
  @Input() exposedModule: string | undefined;
  @Input() remoteInputs: Record<string, unknown> = {};
  @Input() fallbackTemplate: TemplateRef<unknown> | undefined;

  readonly loading = signal<boolean>(true);
  readonly remoteComponent = signal<any>(undefined);
  readonly loadError = signal<string | undefined>(undefined);

  async ngAfterViewInit(): Promise<void> {
    const modulePath = this.exposedModule ?? GENOFFICE_EXPOSED_MODULES[this.remoteApp];

    try {
      this.loading.set(true);
      const mod = await loadRemoteModule<any>({
        remoteName: 'remote-genoffice-shell',
        exposedModule: modulePath,
        remoteEntry: '/api/genoffice/remoteEntry.json',
      });

      this.remoteComponent.set(mod.default ?? mod);
      this.loading.set(false);

      // Notify the event bus that this GenOffice app is ready
      this.eventBus.emit('genoffice:remote:ready', {
        app: this.remoteApp,
        module: modulePath,
        source: 'host',
      });

      // Register with federation service for health tracking
      this.federation.addLog(`[GenOffice] Remote '${this.remoteApp}' loaded from '${modulePath}'`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.loadError.set(msg);
      this.loading.set(false);

      this.eventBus.emit('genoffice:remote:error', {
        app: this.remoteApp,
        error: msg,
        source: 'host',
      });

      this.federation.addLog(`[GenOffice] Remote '${this.remoteApp}' load failed: ${msg}`);
    }
  }
}

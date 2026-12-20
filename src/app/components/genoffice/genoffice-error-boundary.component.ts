/**
 * GenOfficeErrorBoundary — catches errors from GenOffice remote module loading
 * and renders a fallback UI instead of crashing the host shell.
 *
 * Usage:
 *   <app-genoffice-error-boundary [fallback]="fallbackTemplate">
 *     <app-genoffice-remote-loader remoteApp="docs" />
 *   </app-genoffice-error-boundary>
 *
 * The boundary isolates remote failures so a single GenOffice app crash cannot
 * bring down the entire lxvOS desktop shell.
 */

import { ChangeDetectionStrategy, Component, Input, signal, TemplateRef } from '@angular/core';

@Component({
  selector: 'app-genoffice-error-boundary',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="!error(); else errorTpl">
      <ng-content />
    </ng-container>

    <ng-template #errorTpl>
      <ng-container *ngIf="fallbackTemplate; else defaultFallback">
        <ng-container [ngTemplateOutlet]="fallbackTemplate" />
      </ng-container>
      <ng-template #defaultFallback>
        <div class="genoffice-error-boundary">
          <div class="genoffice-error-boundary__icon">&#x26A0;</div>
          <h3 class="genoffice-error-boundary__title">We’re sorry — this GenOffice app isn’t available right now.</h3>
          <p class="genoffice-error-boundary__message">Try again below, or check your connection and come back.</p>
          <button
            class="genoffice-error-boundary__retry"
            (click)="retry()"
            aria-label="Retry loading GenOffice app"
          >
            Try again
          </button>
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
      }
      .genoffice-error-boundary {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100%;
        width: 100%;
        color: #f5fffa;
        background: #0e1015;
        text-align: center;
        padding: 2rem;
        box-sizing: border-box;
      }
      .genoffice-error-boundary__icon {
        font-size: 3rem;
        margin-bottom: 1rem;
        opacity: 0.6;
      }
      .genoffice-error-boundary__title {
        margin: 0 0 0.5rem;
        font-size: 1.25rem;
        font-weight: 600;
        font-family: 'Comfortaa', sans-serif;
      }
      .genoffice-error-boundary__message {
        margin: 0 0 1.5rem;
        font-size: 0.875rem;
        color: #8c94a8;
        max-width: 320px;
        line-height: 1.5;
      }
      .genoffice-error-boundary__retry {
        appearance: none;
        border: 1px solid #20b2aa;
        background: transparent;
        color: #20b2aa;
        padding: 0.5rem 1.5rem;
        border-radius: 0.5rem;
        font-size: 0.875rem;
        font-weight: 500;
        cursor: pointer;
        transition: all 0.2s ease;
      }
      .genoffice-error-boundary__retry:hover {
        background: #20b2aa;
        color: #0e1015;
      }
      .genoffice-error-boundary__retry:focus-visible {
        outline: 2px solid #79f6ed;
        outline-offset: 2px;
      }
    `,
  ],
})
export class GenOfficeErrorBoundaryComponent {
  @Input() fallbackTemplate: TemplateRef<unknown> | undefined;

  readonly error = signal<Error | null>(null);

  capture(error: unknown): void {
    const err = error instanceof Error ? error : new Error(String(error));
    this.error.set(err);
  }

  retry(): void {
    this.error.set(null);
  }
}

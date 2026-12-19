import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import {
  ColorGradientPresetId,
  DIGITAL_RAIN_GLYPH_SETS,
  DIGITAL_RAIN_GRADIENTS,
  GlyphSetId,
} from '../../../models/digital-rain.models';
import { AuditCategory, AuditSeverity, UserRole } from '../../../models/webos.models';
import { AtmosphereService } from '../../../services/atmosphere.service';
import { AuditService } from '../../../services/audit.service';
import { AuthRbacService } from '../../../services/auth-rbac.service';
import { NotificationService } from '../../../services/notification.service';
import { TablerIconComponent } from '../../common/tabler-icon.component';

@Component({
  selector: 'app-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TablerIconComponent],
  template: `
    <div class="space-y-6">
      <div class="border-b border-white/10 pb-4 flex items-center justify-between">
        <div>
          <h2 class="font-display text-xl font-bold text-white flex items-center space-x-2">
            <app-tabler-icon name="settings" size="16" class="text-[#20B2AA]" />
            <span>Verdigris System Settings & Preferences</span>
          </h2>
          <p class="text-xs text-[#8C94A8] mt-1">Configure notification alerts, role governance, syncopated UI rhythm cadence, and security isolation.</p>
        </div>
        <span class="text-xs px-2.5 py-1 rounded bg-white/5 border border-white/10 font-mono text-[#20B2AA]">
          Role: {{ authRbac.currentRole() }}
        </span>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <!-- 1. Notification Preferences -->
        <div class="bg-[#151922] border border-white/10 rounded-xl p-5 space-y-4">
          <div class="flex items-center justify-between border-b border-white/5 pb-2">
            <div class="flex items-center space-x-2">
              <app-tabler-icon name="notifications" size="16" class="text-[#FF2A9D]" />
              <h3 class="font-display text-sm font-semibold text-white">Notification Alert Preferences</h3>
            </div>
            <button
              class="text-[10px] text-[#20B2AA] hover:underline"
              (click)="sendSampleToast()">
              Test Alert
            </button>
          </div>

          <div class="space-y-3">
            <label class="flex items-center justify-between p-2.5 rounded-lg bg-white/5 border border-white/5 cursor-pointer">
              <div>
                <p class="font-display text-xs font-semibold text-white">Desktop Popup Toasts</p>
                <p class="text-[10px] text-[#8C94A8]">Show ephemeral floating notification cards in top-right screen corner</p>
              </div>
              <input
                type="checkbox"
                class="accent-[#E0218A] w-4 h-4 cursor-pointer"
                [checked]="notificationService.currentPreferences().desktopToastsEnabled"
                (change)="toggleDesktopToasts($event)" />
            </label>

            <label class="flex items-center justify-between p-2.5 rounded-lg bg-white/5 border border-white/5 cursor-pointer">
              <div>
                <p class="font-display text-xs font-semibold text-white">Audio & Sonic Feedback</p>
                <p class="text-[10px] text-[#8C94A8]">Harmonic chime for notifications, task events and locks</p>
              </div>
              <input
                type="checkbox"
                class="accent-[#E0218A] w-4 h-4 cursor-pointer"
                [checked]="notificationService.currentPreferences().soundEnabled"
                (change)="toggleSound($event)" />
            </label>

            <!-- Channel Subscriptions -->
            <div class="pt-2">
              <p class="text-xs font-display font-semibold text-[#8C94A8] mb-2">Category Subscriptions</p>
              <div class="space-y-2 text-xs">
                <label class="flex items-center justify-between p-2 rounded bg-[#0E1015] border border-white/5 cursor-pointer">
                  <span class="text-white flex items-center space-x-2">
                    <app-tabler-icon name="assignment" size="12" class="text-[#20B2AA]" />
                    <span>Task Assignments & Mentions</span>
                  </span>
                  <input
                    type="checkbox"
                    class="accent-[#E0218A] cursor-pointer"
                    [checked]="notificationService.currentPreferences().categories.task"
                    (change)="toggleCategory('task', $event)" />
                </label>

                <label class="flex items-center justify-between p-2 rounded bg-[#0E1015] border border-white/5 cursor-pointer">
                  <span class="text-white flex items-center space-x-2">
                    <app-tabler-icon name="chat" size="12" class="text-[#6A0DAD]" />
                    <span>Direct Messages & Chat Alerts</span>
                  </span>
                  <input
                    type="checkbox"
                    class="accent-[#E0218A] cursor-pointer"
                    [checked]="notificationService.currentPreferences().categories.message"
                    (change)="toggleCategory('message', $event)" />
                </label>

                <label class="flex items-center justify-between p-2 rounded bg-[#0E1015] border border-white/5 cursor-pointer">
                  <span class="text-white flex items-center space-x-2">
                    <app-tabler-icon name="update" size="12" class="text-[#3EB991]" />
                    <span>System & Edge Mesh Updates</span>
                  </span>
                  <input
                    type="checkbox"
                    class="accent-[#E0218A] cursor-pointer"
                    [checked]="notificationService.currentPreferences().categories.update"
                    (change)="toggleCategory('update', $event)" />
                </label>

                <label class="flex items-center justify-between p-2 rounded bg-[#0E1015] border border-white/5 cursor-pointer">
                  <span class="text-white flex items-center space-x-2">
                    <app-tabler-icon name="security" size="12" class="text-[#FF2A9D]" />
                    <span>Security Sentinel & Audit Alerts</span>
                  </span>
                  <input
                    type="checkbox"
                    class="accent-[#E0218A] cursor-pointer"
                    [checked]="notificationService.currentPreferences().categories.security"
                    (change)="toggleCategory('security', $event)" />
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. Edge Infrastructure & Offsite Identity Status -->
        <div class="bg-[#151922] border border-white/10 rounded-xl p-5 space-y-4">
          <div class="flex items-center justify-between border-b border-white/5 pb-2">
            <div class="flex items-center space-x-2">
              <app-tabler-icon name="cloud_sync" size="16" class="text-[#20B2AA]" />
              <h3 class="font-display text-sm font-semibold text-white">Edge Infrastructure & Session Status</h3>
            </div>
            <span class="text-[10px] text-[#3EB991] font-mono">Offsite Auth</span>
          </div>

          <div class="p-3 rounded-xl bg-white/5 border border-white/5 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs text-[#8C94A8]">Authenticated Identity:</span>
              <span class="text-xs font-bold text-white">{{ authRbac.currentUser().name }}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-xs text-[#8C94A8]">Identity Management:</span>
              <span class="text-xs font-mono uppercase font-bold text-[#3EB991]">Offsite Container</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-xs text-[#8C94A8]">Session Scopes:</span>
              <span class="text-xs font-mono text-[#20B2AA]">{{ authRbac.currentUser().permissions.length }} active tokens</span>
            </div>
          </div>

          <div class="space-y-2">
            <label for="edge-sync-select" class="text-xs text-[#8C94A8] block">Edge Mesh Telemetry Cadence</label>
            <select
              id="edge-sync-select"
              class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2.5 text-xs text-white">
              <option value="30s">30s (Balanced Telemetry & Edge State)</option>
              <option value="15s">15s (High-Frequency Diagnostic Sync)</option>
              <option value="60s">60s (Conservation & Low Bandwidth)</option>
            </select>
          </div>

          <div class="p-3 rounded-lg bg-black/30 border border-white/5 space-y-1.5 text-[11px] font-mono">
            <p class="text-[#20B2AA] font-bold">Identity & Session Architecture:</p>
            <p class="text-[#8C94A8]">• <strong>Zero In-App User Management:</strong> User accounts, passwords, and IAM lifecycles are exclusively handled by the offsite container.</p>
            <p class="text-[#8C94A8]">• <strong>Session Token:</strong> The client operates with cryptographically signed tokens verified via gateway middleware.</p>
          </div>
        </div>

        <!-- 3. Cadence Settings -->
        <div class="bg-[#151922] border border-white/10 rounded-xl p-5 space-y-4">
          <h3 class="font-display text-sm font-semibold text-white">Syncopated Rhythm Cadence</h3>
          <div class="space-y-2">
            <label for="tempo-beat-select" class="text-xs text-[#8C94A8] block">Tempo Beat Timing</label>
            <select id="tempo-beat-select" class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2.5 text-xs text-white">
              <option>130ms (Standard Syncopated Groove)</option>
              <option>110ms (Staccato High-Frequency)</option>
              <option>160ms (Legato Ambient)</option>
            </select>
          </div>

          <div class="space-y-2">
            <label for="window-geometry-select" class="text-xs text-[#8C94A8] block">Window Border Geometry</label>
            <select id="window-geometry-select" class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2.5 text-xs text-white">
              <option>14px 2px 16px 5px (Asymmetrical Cadence)</option>
              <option>8px Uniform Symmetrical</option>
              <option>24px Rounded Floating</option>
            </select>
          </div>
        </div>

        <!-- 4. Security & Sandboxing Status -->
        <div class="bg-[#151922] border border-white/10 rounded-xl p-5 space-y-4">
          <h3 class="font-display text-sm font-semibold text-white">Security & Isolation Profiles</h3>

          <div class="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/5">
            <div>
              <p class="font-display text-xs font-semibold text-white">AgentFS Copy-on-Write Isolation</p>
              <p class="text-[10px] text-[#8C94A8]">Isolate autonomous agent file modifications in OPFS overlays.</p>
            </div>
            <span class="text-xs text-[#3EB991] font-mono font-bold">Enabled</span>
          </div>

          <div class="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/5">
            <div>
              <p class="font-display text-xs font-semibold text-white">WOPI Strict Lock Validation</p>
              <p class="text-[10px] text-[#8C94A8]">Enforce X-WOPI-Lock headers on concurrent document put requests.</p>
            </div>
            <span class="text-xs text-[#3EB991] font-mono font-bold">Active</span>
          </div>

          <div class="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/5">
            <div>
              <p class="font-display text-xs font-semibold text-white">Audit Trail Logging</p>
              <p class="text-[10px] text-[#8C94A8]">Append-only cryptographic event sequencing active.</p>
            </div>
            <span class="text-xs text-[#3EB991] font-mono font-bold">Encrypted</span>
          </div>
        </div>
        <!-- 5. Three.js Digital Rain Matrix Studio -->
        <section
          aria-labelledby="digital-rain-heading"
          class="md:col-span-2 bg-[#151922] border border-white/10 rounded-xl p-5 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-3">
            <div>
              <h3 id="digital-rain-heading" class="font-display text-sm font-semibold text-white">
                Digital Rain Matrix
              </h3>
              <p class="text-[11px] text-[#8C94A8]">
                GPU-accelerated Three.js shader matrix with dynamic texture atlases, pointer parallax, and WCAG accessibility.
              </p>
            </div>

            <div class="flex items-center gap-3">
              <div class="flex items-center gap-2 rounded-lg bg-[#0E1015] border border-white/10 px-2.5 py-1.5 font-mono text-[11px] text-[#8C94A8]">
                <span class="text-white">{{ atmosphere.rainMetrics().rendererMode }}</span>
                <span aria-hidden="true">|</span>
                <span>{{ atmosphere.rainMetrics().fps }} FPS</span>
                <span aria-hidden="true">|</span>
                <span>DPR {{ atmosphere.rainMetrics().activeDpr }}x</span>
              </div>

              <button
                type="button"
                class="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white transition-colors"
                (click)="resetDigitalRain()">
                Reset
              </button>

              <button
                type="button"
                role="switch"
                class="relative w-11 h-6 rounded-full shrink-0 transition-colors focus-visible:ring-2 focus-visible:ring-[#3EB991] focus:outline-none"
                [class.bg-[#3EB991]]="atmosphere.rainEnabled()"
                [class.bg-white/15]="!atmosphere.rainEnabled()"
                [attr.aria-checked]="atmosphere.rainEnabled()"
                aria-label="Enable digital rain matrix"
                (click)="toggleDigitalRain()">
                <span
                  class="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform"
                  [class.translate-x-5]="atmosphere.rainEnabled()"></span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div class="space-y-4">
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <label for="rain-density-slider" class="text-[#C7CDDC] font-medium">Column Density</label>
                  <span class="font-mono text-[#3EB991]">{{ atmosphere.rainConfig().density.toFixed(2) }}x</span>
                </div>
                <input
                  id="rain-density-slider"
                  type="range"
                  min="0.3"
                  max="2.0"
                  step="0.05"
                  class="w-full accent-[#3EB991] cursor-pointer"
                  [value]="atmosphere.rainConfig().density"
                  (input)="onRainNumberChange('density', $event)" />
              </div>

              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <label for="rain-velocity-slider" class="text-[#C7CDDC] font-medium">Cascade Velocity</label>
                  <span class="font-mono text-[#3EB991]">{{ atmosphere.rainConfig().velocity.toFixed(2) }}x</span>
                </div>
                <input
                  id="rain-velocity-slider"
                  type="range"
                  min="0.2"
                  max="2.5"
                  step="0.05"
                  class="w-full accent-[#3EB991] cursor-pointer"
                  [value]="atmosphere.rainConfig().velocity"
                  (input)="onRainNumberChange('velocity', $event)" />
              </div>

              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <label for="rain-decay-slider" class="text-[#C7CDDC] font-medium">Trail Decay Rate</label>
                  <span class="font-mono text-[#3EB991]">{{ atmosphere.rainConfig().decayRate.toFixed(2) }}x</span>
                </div>
                <input
                  id="rain-decay-slider"
                  type="range"
                  min="0.3"
                  max="2.5"
                  step="0.05"
                  class="w-full accent-[#3EB991] cursor-pointer"
                  [value]="atmosphere.rainConfig().decayRate"
                  (input)="onRainNumberChange('decayRate', $event)" />
              </div>

              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <label for="rain-parallax-slider" class="text-[#C7CDDC] font-medium">Pointer Parallax Field</label>
                  <span class="font-mono text-[#3EB991]">{{ atmosphere.rainConfig().parallaxStrength.toFixed(2) }}x</span>
                </div>
                <input
                  id="rain-parallax-slider"
                  type="range"
                  min="0.0"
                  max="2.0"
                  step="0.05"
                  class="w-full accent-[#E0218A] cursor-pointer"
                  [value]="atmosphere.rainConfig().parallaxStrength"
                  (input)="onRainNumberChange('parallaxStrength', $event)" />
              </div>
            </div>

            <div class="space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="space-y-1.5">
                  <label for="rain-glyph-select" class="text-xs text-[#C7CDDC] block">Character Atlas Map</label>
                  <select
                    id="rain-glyph-select"
                    class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2 text-xs text-white"
                    [value]="atmosphere.rainConfig().glyphSet"
                    (change)="onGlyphSetChange($event)">
                    @for (preset of glyphSetOptions; track preset.id) {
                      <option [value]="preset.id">{{ preset.label }}</option>
                    }
                  </select>
                </div>

                <div class="space-y-1.5">
                  <label for="rain-gradient-select" class="text-xs text-[#C7CDDC] block">Color-Grading Theme</label>
                  <select
                    id="rain-gradient-select"
                    class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2 text-xs text-white"
                    [value]="atmosphere.rainConfig().gradientPreset"
                    (change)="onGradientPresetChange($event)">
                    @for (preset of gradientOptions; track preset.id) {
                      <option [value]="preset.id">{{ preset.label }}</option>
                    }
                  </select>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-3 p-2.5 rounded-lg bg-[#0E1015] border border-white/10">
                <label class="flex items-center justify-between gap-2 text-[11px] text-[#C7CDDC] cursor-pointer">
                  <span>Head</span>
                  <input
                    type="color"
                    aria-label="Rain head glyph color"
                    class="h-6 w-8 rounded bg-transparent border-0 cursor-pointer"
                    [value]="atmosphere.rainConfig().customHeadColor"
                    (input)="onCustomColorChange('customHeadColor', $event)" />
                </label>

                <label class="flex items-center justify-between gap-2 text-[11px] text-[#C7CDDC] cursor-pointer">
                  <span>Primary</span>
                  <input
                    type="color"
                    aria-label="Rain primary trail color"
                    class="h-6 w-8 rounded bg-transparent border-0 cursor-pointer"
                    [value]="atmosphere.rainConfig().customPrimaryColor"
                    (input)="onCustomColorChange('customPrimaryColor', $event)" />
                </label>

                <label class="flex items-center justify-between gap-2 text-[11px] text-[#C7CDDC] cursor-pointer">
                  <span>Secondary</span>
                  <input
                    type="color"
                    aria-label="Rain secondary gradient color"
                    class="h-6 w-8 rounded bg-transparent border-0 cursor-pointer"
                    [value]="atmosphere.rainConfig().customSecondaryColor"
                    (input)="onCustomColorChange('customSecondaryColor', $event)" />
                </label>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="space-y-1.5">
                  <label for="rain-fps-select" class="text-xs text-[#C7CDDC] block">Target Frame Rate</label>
                  <select
                    id="rain-fps-select"
                    class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2 text-xs text-white"
                    [value]="atmosphere.rainConfig().targetFps"
                    (change)="onTargetFpsChange($event)">
                    <option [value]="30">30 FPS (Battery Saver)</option>
                    <option [value]="60">60 FPS (Standard)</option>
                    <option [value]="120">120 FPS (High Refresh)</option>
                  </select>
                </div>

                <label class="flex items-center justify-between p-2.5 rounded-lg bg-white/5 border border-white/5 cursor-pointer text-xs">
                  <span class="text-white">Adaptive DPI Scaling</span>
                  <input
                    type="checkbox"
                    class="accent-[#3EB991] w-4 h-4 cursor-pointer"
                    [checked]="atmosphere.rainConfig().adaptiveThrottling"
                    (change)="onRainFlagChange('adaptiveThrottling', $event)" />
                </label>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label class="flex items-center justify-between p-2.5 rounded-lg bg-white/5 border border-white/5 cursor-pointer text-xs">
                  <span class="text-white">WCAG High Contrast</span>
                  <input
                    type="checkbox"
                    class="accent-[#3EB991] w-4 h-4 cursor-pointer"
                    [checked]="atmosphere.rainConfig().highContrast"
                    (change)="onHighContrastToggle($event)" />
                </label>

                <label class="flex items-center justify-between p-2.5 rounded-lg bg-white/5 border border-white/5 cursor-pointer text-xs">
                  <span class="text-white">Reduced Motion Guard</span>
                  <input
                    type="checkbox"
                    class="accent-[#3EB991] w-4 h-4 cursor-pointer"
                    [checked]="atmosphere.rainConfig().respectReducedMotion"
                    (change)="onRainFlagChange('respectReducedMotion', $event)" />
                </label>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `,
})
export class SettingsComponent {
  @Input({ required: true }) pid!: string;

  protected notificationService = inject(NotificationService);
  protected atmosphere = inject(AtmosphereService);
  protected authRbac = inject(AuthRbacService);
  protected auditService = inject(AuditService);
  protected activeRole: UserRole = this.authRbac.currentRole();

  protected readonly glyphSetOptions = Object.values(DIGITAL_RAIN_GLYPH_SETS);
  protected readonly gradientOptions = Object.values(DIGITAL_RAIN_GRADIENTS);

  public toggleDigitalRain(): void {
    this.atmosphere.toggleRain();
    const enabled = this.atmosphere.rainEnabled();
    this.auditService.logEvent({
      action: 'DESKTOP_ATMOSPHERE_CHANGED',
      category: AuditCategory.SYSTEM,
      severity: AuditSeverity.INFO,
      details: `Digital rain ${enabled ? 'enabled' : 'disabled'}.`,
    });
  }

  public onRainNumberChange(
    field: 'density' | 'velocity' | 'decayRate' | 'parallaxStrength',
    event: Event,
  ): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(val)) return;
    this.atmosphere.updateRainConfig({ [field]: val });
  }

  public onGlyphSetChange(event: Event): void {
    const glyphSet = (event.target as HTMLSelectElement).value as GlyphSetId;
    this.atmosphere.setGlyphSet(glyphSet);
  }

  public onGradientPresetChange(event: Event): void {
    const preset = (event.target as HTMLSelectElement).value as ColorGradientPresetId;
    this.atmosphere.setGradientPreset(preset);
  }

  public onCustomColorChange(
    field: 'customHeadColor' | 'customPrimaryColor' | 'customSecondaryColor',
    event: Event,
  ): void {
    const color = (event.target as HTMLInputElement).value;
    this.atmosphere.updateRainConfig({ [field]: color });
  }

  public onTargetFpsChange(event: Event): void {
    const fps = Number((event.target as HTMLSelectElement).value);
    if (fps === 30 || fps === 60 || fps === 120) {
      this.atmosphere.updateRainConfig({ targetFps: fps });
    }
  }

  public onRainFlagChange(field: 'adaptiveThrottling' | 'respectReducedMotion', event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.atmosphere.updateRainConfig({ [field]: checked });
  }

  public onHighContrastToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.atmosphere.setHighContrast(checked);
  }

  public resetDigitalRain(): void {
    this.atmosphere.resetRainConfig();
    this.auditService.logEvent({
      action: 'DESKTOP_ATMOSPHERE_CHANGED',
      category: AuditCategory.SYSTEM,
      severity: AuditSeverity.INFO,
      details: 'Digital rain configuration reset to defaults.',
    });
  }

  public toggleDesktopToasts(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.notificationService.updatePreferences({ desktopToastsEnabled: checked });
    this.auditService.logEvent({
      action: 'NOTIFICATION_PREF_CHANGED',
      category: AuditCategory.SYSTEM,
      severity: AuditSeverity.INFO,
      details: `Desktop toasts ${checked ? 'enabled' : 'disabled'}.`,
    });
  }

  public toggleSound(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.notificationService.updatePreferences({ soundEnabled: checked });
    this.auditService.logEvent({
      action: 'NOTIFICATION_PREF_CHANGED',
      category: AuditCategory.SYSTEM,
      severity: AuditSeverity.INFO,
      details: `Notification audio ${checked ? 'enabled' : 'disabled'}.`,
    });
  }

  public toggleCategory(cat: 'task' | 'message' | 'update' | 'security', event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.notificationService.currentPreferences().categories;
    this.notificationService.updatePreferences({
      categories: {
        ...current,
        [cat]: checked,
      },
    });
  }

  public sendSampleToast(): void {
    this.notificationService.notify({
      title: 'Preferences Updated',
      message: 'Notification preferences verified and synchronized with edge state.',
      category: 'update',
      priority: 'normal',
    });
  }
}

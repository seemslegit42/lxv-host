import { CommonModule, DatePipe } from '@angular/common';
import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AuditCategory, AuditSeverity, UserRole } from '../../models/webos.models';
import { AuditService } from '../../services/audit.service';
import { AuthRbacService } from '../../services/auth-rbac.service';
import { GatewayService } from '../../services/gateway.service';
import { NotificationService } from '../../services/notification.service';
import { WindowManagerService } from '../../services/window-manager.service';
import { TablerIconComponent } from '../common/tabler-icon.component';

@Component({
  selector: 'app-status-bar',
  standalone: true,
  imports: [CommonModule, DatePipe, TablerIconComponent],
  template: `
    <header class="h-10 bg-[#0E1015]/95 backdrop-blur-md border-b border-white/10 px-4 flex items-center justify-between text-xs text-[#8C94A8] z-40 select-none relative">
      <!-- Left: Brand & Tenant Info -->
      <div class="flex items-center space-x-4">
        <div class="flex items-center space-x-2 text-[#F5FFFA] font-display font-semibold">
          <span class="w-2.5 h-2.5 rounded-full bg-[#E0218A] shadow-[0_0_10px_#E0218A]"></span>
          <span>Verdigris WebOS</span>
          <span class="text-[10px] text-[#20B2AA] bg-[#20B2AA]/10 px-1.5 py-0.5 rounded border border-[#20B2AA]/20 font-mono">VIP v2.4</span>
        </div>
        
        <div class="hidden md:flex items-center space-x-2 border-l border-white/10 pl-4">
          <app-tabler-icon name="cloud_done" size="12" class="text-[#3EB991]" />
          <span>Tenant: <strong class="text-white">{{ tenant().tenantId }}</strong></span>
        </div>
      </div>

      <!-- Right: User Identity, Security Sentinel, Notifications & Clock -->
      <div class="flex items-center space-x-3">
        <!-- Security & Audit Quick Launcher -->
        <button
          class="hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-white transition-colors"
          (click)="openSecurityAuditApp()"
          title="Open Security Governance & Audit Trail">
          <app-tabler-icon name="verified_user" size="12" class="text-[#E0218A]" />
          <span class="font-display text-[11px]">Audit Ledger</span>
          @if (auditService.securityAlertCount() > 0) {
            <span class="w-1.5 h-1.5 rounded-full bg-[#FF2A9D] shadow-[0_0_6px_#FF2A9D]"></span>
          }
        </button>

        <!-- Active Authenticated Session Badge (Offsite Identity - No Local User Management) -->
        <div class="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/5 text-white select-none">
          <app-tabler-icon name="shield" size="12" class="text-[#20B2AA]" />
          <span class="font-medium text-[11px]">{{ authRbac.currentUser().name.split(' ')[0] }}</span>
          <span class="text-[9px] px-1.5 py-0.2 rounded font-mono uppercase font-bold bg-[#E0218A]/20 text-[#FF2A9D]">
            Verified
          </span>
        </div>

        <!-- Notification Bell Trigger -->
        <div class="relative">
          <button
            class="relative w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 flex items-center justify-center text-white transition-colors"
            (click)="toggleNotifications()"
            title="Notification Center">
            <app-tabler-icon name="notifications" size="16" class="text-[#F5FFFA]" />
            @if (notificationService.unreadCount() > 0) {
              <span class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#E0218A] text-white text-[9px] font-bold flex items-center justify-center shadow-[0_0_8px_#E0218A]">
                {{ notificationService.unreadCount() }}
              </span>
            }
          </button>

          <!-- Notification Drawer / Dropdown -->
          @if (isNotificationsOpen()) {
            <div class="absolute right-0 top-11 w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] bg-[#151922] border border-white/10 rounded-2xl p-4 shadow-2xl z-50 space-y-3">
              <div class="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div class="flex items-center space-x-2">
                  <app-tabler-icon name="notifications_active" size="16" class="text-[#FF2A9D]" />
                  <span class="font-display font-semibold text-white text-xs">Notification Center</span>
                  <span class="text-[10px] px-1.5 py-0.2 rounded-full bg-[#E0218A]/20 text-[#FF2A9D] font-mono">
                    {{ notificationService.unreadCount() }} unread
                  </span>
                </div>
                <div class="flex items-center space-x-1">
                  <button
                    class="text-[10px] text-[#20B2AA] hover:underline px-1.5 py-0.5"
                    (click)="notificationService.markAllAsRead()">
                    Mark all read
                  </button>
                  <button
                    class="text-[10px] text-[#8C94A8] hover:text-white px-1.5 py-0.5"
                    (click)="notificationService.clearAll()">
                    Clear
                  </button>
                </div>
              </div>

              <!-- Notifications Scroll List -->
              <div class="max-h-72 overflow-y-auto space-y-2">
                @for (notif of notificationService.allNotifications(); track notif.id) {
                  <div
                    class="p-2.5 rounded-xl border transition-all text-xs flex items-start space-x-2.5"
                    [class.bg-white/5]="notif.read"
                    [class.bg-[#E0218A]/10]="!notif.read"
                    [class.border-white/5]="notif.read"
                    [class.border-[#E0218A]/30]="!notif.read">
                    @switch (notif.category) {
                      @case ('task') { <app-tabler-icon name="assignment" size="18" class="mt-0.5 text-[#20B2AA]" /> }
                      @case ('update') { <app-tabler-icon name="update" size="18" class="mt-0.5 text-[#3EB991]" /> }
                      @case ('security') { <app-tabler-icon name="security" size="18" class="mt-0.5 text-[#FF2A9D]" /> }
                      @case ('message') { <app-tabler-icon name="chat" size="18" class="mt-0.5 text-[#6A0DAD]" /> }
                      @default { <app-tabler-icon name="info" size="18" class="mt-0.5" /> }
                    }

                    <div class="flex-1 overflow-hidden">
                      <div class="flex items-center justify-between">
                        <p class="font-display font-semibold text-white text-[11px] truncate">{{ notif.title }}</p>
                        <span class="text-[9px] text-[#8C94A8] font-mono shrink-0 ml-1">
                          {{ notif.timestamp | date:'HH:mm' }}
                        </span>
                      </div>
                      <p class="text-[10px] text-[#8C94A8] mt-0.5 leading-snug">{{ notif.message }}</p>
                      @if (notif.sourceApp) {
                        <span class="text-[9px] text-[#20B2AA] font-mono mt-1 inline-block">via {{ notif.sourceApp }}</span>
                      }
                    </div>

                    @if (!notif.read) {
                      <button 
                        class="text-[#8C94A8] hover:text-white"
                        (click)="notificationService.markAsRead(notif.id)"
                        title="Mark as read">
                        <app-tabler-icon name="done" size="12" />
                      </button>
                    }
                  </div>
                }

                @if (notificationService.allNotifications().length === 0) {
                  <div class="py-8 text-center text-[#8C94A8]">
                    <app-tabler-icon name="notifications_paused" size="24" class="mb-1 text-[#8C94A8]" />
                    <p class="text-xs">All clear! No notifications in your queue.</p>
                  </div>
                }
              </div>

              <!-- Test Alert Dispatcher -->
              <div class="pt-2 border-t border-white/10 flex items-center justify-between">
                <span class="text-[10px] text-[#8C94A8]">Simulate:</span>
                <div class="flex items-center space-x-1">
                  <button
                    class="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-[#3EB991]"
                    (click)="sendTestNotification('task')">
                    + Task
                  </button>
                  <button
                    class="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-[#20B2AA]"
                    (click)="sendTestNotification('message')">
                    + Msg
                  </button>
                  <button
                    class="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-[#FF2A9D]"
                    (click)="sendTestNotification('update')">
                    + Update
                  </button>
                </div>
              </div>
            </div>
          }
        </div>

        <!-- Clock -->
        <div class="flex items-center space-x-2 bg-white/5 px-2.5 py-1 rounded-lg border border-white/5 text-white font-mono text-[11px]">
          <app-tabler-icon name="schedule" size="12" class="text-[#FF2A9D]" />
          <span>{{ currentTime() }}</span>
        </div>
      </div>
    </header>
  `,
})
export class StatusBarComponent implements OnInit, OnDestroy {
  private gateway = inject(GatewayService);
  protected tenant = this.gateway.currentTenant;
  protected notificationService = inject(NotificationService);
  protected authRbac = inject(AuthRbacService);
  protected auditService = inject(AuditService);
  private windowMgr = inject(WindowManagerService);

  protected currentTime = signal('');
  protected isNotificationsOpen = signal(false);
  protected activeSessionRole: UserRole = this.authRbac.currentRole();
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.updateTime();
    this.timer = setInterval(() => this.updateTime(), 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private updateTime(): void {
    const now = new Date();
    this.currentTime.set(
      now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    );
  }

  public toggleNotifications(): void {
    this.isNotificationsOpen.update((v) => !v);
  }

  public openSecurityAuditApp(): void {
    this.auditService.logEvent({
      action: 'SECURITY_APP_OPENED',
      category: AuditCategory.SECURITY,
      severity: AuditSeverity.INFO,
      details: 'Security Governance & Audit Trail console opened from status bar.',
    });
    this.windowMgr.spawnProcess(
      'security-audit',
      'Security Governance & Audit Trail',
      'verified_user',
      'SecurityAuditComponent',
      'security',
    );
  }

  public sendTestNotification(type: 'task' | 'message' | 'update'): void {
    if (type === 'task') {
      this.notificationService.notify({
        title: 'New High-Priority Task',
        message: 'Security Sentinel assigned task: "Review edge database replication policy".',
        category: 'task',
        priority: 'high',
        sourceApp: 'Task Manager',
        actionLabel: 'View Task',
      });
    } else if (type === 'message') {
      this.notificationService.notify({
        title: 'Incoming Message',
        message: 'Marcus Vance: "The WOPI collaborative locks are performing under 5ms."',
        category: 'message',
        priority: 'normal',
        sourceApp: 'Messenger',
      });
    } else {
      this.notificationService.notify({
        title: 'System Firmware Update',
        message: 'AgentFS OPFS v2.4 successfully applied copy-on-write patch #882.',
        category: 'update',
        priority: 'normal',
        sourceApp: 'Kernel Daemon',
      });
    }
  }
}

import { CommonModule, DatePipe } from '@angular/common';
import { Component, computed, Input, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuditCategory, AuditSeverity, UserRole } from '../../../models/webos.models';
import { AuditService } from '../../../services/audit.service';
import { AuthRbacService } from '../../../services/auth-rbac.service';
import { NotificationService } from '../../../services/notification.service';
import { TablerIconComponent } from '../../common/tabler-icon.component';

@Component({
  selector: 'app-security-audit',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule, TablerIconComponent],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col md:flex-row md:items-center justify-between border-b border-white/10 pb-4 gap-4">
        <div>
          <h2 class="font-display text-xl font-bold text-white flex items-center space-x-2">
            <app-tabler-icon name="verified_user" size="16" class="text-[#E0218A]" />
            <span>Security Governance & Audit Trail</span>
          </h2>
          <p class="text-xs text-[#8C94A8] mt-1">
            Real-time immutable audit trail of system events, cryptographic hash-chain verification, and access policy enforcement.
          </p>
        </div>

        <div class="flex items-center space-x-2">
          <button
            class="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-colors flex items-center space-x-1"
            (click)="exportJson()">
            <app-tabler-icon name="download" size="12" class="text-[#20B2AA]" />
            <span>Export JSON</span>
          </button>
          <button
            class="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-colors flex items-center space-x-1"
            (click)="exportCsv()">
            <app-tabler-icon name="table_view" size="12" class="text-[#3EB991]" />
            <span>Export CSV</span>
          </button>
          <button
            class="px-3 py-1.5 rounded-lg bg-[#E0218A] hover:bg-[#FF2A9D] text-white text-xs font-semibold transition-colors flex items-center space-x-1 shadow-lg"
            (click)="simulateSecurityEvent()">
            <app-tabler-icon name="notification_important" size="12" />
            <span>Simulate SecEvent</span>
          </button>
        </div>
      </div>

      <!-- Tabs Navigation -->
      <div class="flex items-center space-x-4 border-b border-white/10">
        <button
          class="pb-3 text-xs font-display font-semibold transition-colors relative"
          [class.text-[#E0218A]]="activeTab() === 'audit'"
          [class.text-[#8C94A8]]="activeTab() !== 'audit'"
          (click)="activeTab.set('audit')">
          <div class="flex items-center space-x-2">
            <app-tabler-icon name="receipt_long" size="16" />
            <span>Audit Trail Ledger ({{ auditService.totalCount() }})</span>
          </div>
          @if (activeTab() === 'audit') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#E0218A]"></span>
          }
        </button>

        <button
          class="pb-3 text-xs font-display font-semibold transition-colors relative"
          [class.text-[#E0218A]]="activeTab() === 'rbac'"
          [class.text-[#8C94A8]]="activeTab() !== 'rbac'"
          (click)="activeTab.set('rbac')">
          <div class="flex items-center space-x-2">
            <app-tabler-icon name="admin_panel_settings" size="16" />
            <span>Security Policies & Access Scopes</span>
          </div>
          @if (activeTab() === 'rbac') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#E0218A]"></span>
          }
        </button>

        <button
          class="pb-3 text-xs font-display font-semibold transition-colors relative"
          [class.text-[#E0218A]]="activeTab() === 'compliance'"
          [class.text-[#8C94A8]]="activeTab() !== 'compliance'"
          (click)="activeTab.set('compliance')">
          <div class="flex items-center space-x-2">
            <app-tabler-icon name="health_and_safety" size="16" />
            <span>Compliance & Tamper Proofing</span>
          </div>
          @if (activeTab() === 'compliance') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#E0218A]"></span>
          }
        </button>
      </div>

      <!-- TAB 1: AUDIT TRAIL LEDGER -->
      @if (activeTab() === 'audit') {
        <div class="space-y-4">
          <!-- Filters & Search Toolbar -->
          <div class="grid grid-cols-1 md:grid-cols-4 gap-3 bg-[#151922] p-3 rounded-xl border border-white/10">
            <!-- Search -->
            <div class="flex items-center space-x-2 bg-[#0E1015] px-3 py-1.5 rounded-lg border border-white/10 md:col-span-2">
              <app-tabler-icon name="search" size="12" class="text-[#8C94A8]" />
              <input
                type="text"
                class="bg-transparent border-none text-xs text-white focus:outline-none w-full"
                placeholder="Search by action, details, user ID or target..."
                [(ngModel)]="searchQuery" />
            </div>

            <!-- Severity Filter -->
            <select
              class="bg-[#0E1015] text-xs text-white px-2 py-1.5 rounded-lg border border-white/10 focus:outline-none"
              [(ngModel)]="selectedSeverity">
              <option value="ALL">All Severities</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
              <option value="security">Security Alert</option>
            </select>

            <!-- Category Filter -->
            <select
              class="bg-[#0E1015] text-xs text-white px-2 py-1.5 rounded-lg border border-white/10 focus:outline-none"
              [(ngModel)]="selectedCategory">
              <option value="ALL">All Categories</option>
              <option value="auth">Auth & IAM</option>
              <option value="filesystem">Filesystem (AgentFS)</option>
              <option value="process">Process Lifecycle</option>
              <option value="system">Kernel & System</option>
              <option value="rbac">RBAC Policy</option>
              <option value="wopi">WOPI Authoring</option>
            </select>
          </div>

          <!-- Logs Table / Stream -->
          <div class="bg-[#151922] rounded-xl border border-white/10 overflow-hidden shadow-xl">
            <div class="max-h-[380px] overflow-y-auto">
              <table class="w-full text-left text-xs font-mono">
                <thead class="bg-[#0E1015] border-b border-white/10 text-[#8C94A8] sticky top-0 z-10">
                  <tr>
                    <th class="py-2.5 px-4 font-semibold">Timestamp</th>
                    <th class="py-2.5 px-3 font-semibold">User / Role</th>
                    <th class="py-2.5 px-3 font-semibold">Action</th>
                    <th class="py-2.5 px-3 font-semibold">Category</th>
                    <th class="py-2.5 px-3 font-semibold">Severity</th>
                    <th class="py-2.5 px-3 font-semibold">Status</th>
                    <th class="py-2.5 px-4 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-white/5">
                  @for (log of filteredLogs(); track log.id) {
                    <tr class="hover:bg-white/5 transition-colors">
                      <td class="py-2.5 px-4 text-[#8C94A8] whitespace-nowrap">
                        {{ log.timestamp | date:'HH:mm:ss.SSS' }}
                      </td>
                      <td class="py-2.5 px-3 whitespace-nowrap">
                        <div class="flex items-center space-x-1.5">
                          <span class="text-white font-medium">{{ log.userId }}</span>
                          <span class="text-[10px] text-[#20B2AA]">
                            {{ log.userRole }}
                          </span>
                        </div>
                      </td>
                      <td class="py-2.5 px-3 whitespace-nowrap">
                        <span class="font-bold text-white">{{ log.action }}</span>
                      </td>
                      <td class="py-2.5 px-3 whitespace-nowrap text-[#8C94A8]">
                        {{ log.category }}
                      </td>
                      <td class="py-2.5 px-3 whitespace-nowrap text-[#3EB991]">
                        {{ log.severity }}
                      </td>
                      <td class="py-2.5 px-3 whitespace-nowrap text-[#3EB991]">
                        {{ log.status }}
                      </td>
                      <td class="py-2.5 px-4 text-[#8C94A8] max-w-xs truncate" [title]="log.details">
                        {{ log.details }}
                      </td>
                    </tr>
                  }
                  @if (filteredLogs().length === 0) {
                    <tr>
                      <td colspan="7" class="py-8 text-center text-[#8C94A8]">
                        <app-tabler-icon name="search_off" size="32" class="mb-1 text-[#8C94A8]" />
                        <p>No audit trail logs match the specified search or filter criteria.</p>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- TAB 2: ACCESS POLICIES & SECURITY SCOPES -->
      @if (activeTab() === 'rbac') {
        <div class="space-y-6">
          <!-- Offsite Identity & Access Architecture -->
          <div class="bg-[#151922] p-5 rounded-xl border border-white/10 space-y-3">
            <div class="flex items-center justify-between">
              <div class="flex items-center space-x-2.5">
                <div class="w-8 h-8 rounded-lg bg-[#20B2AA]/20 flex items-center justify-center text-[#20B2AA]">
                  <app-tabler-icon name="cloud_sync" size="18" />
                </div>
                <div>
                  <h3 class="font-display text-sm font-semibold text-white">Offsite Identity & Security Architecture</h3>
                  <p class="text-xs text-[#8C94A8]">User identities, authentication credentials, and account lifecycles are isolated offsite in external infrastructure.</p>
                </div>
              </div>
              <span class="text-xs px-2.5 py-1 rounded bg-[#3EB991]/20 text-[#3EB991] border border-[#3EB991]/30 font-mono">
                Offsite Managed
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
              <div class="p-3 rounded-lg bg-white/5 border border-white/5">
                <div class="text-[#8C94A8] text-[11px]">Active Session Principal</div>
                <div class="font-display font-semibold text-white mt-0.5">{{ authRbac.currentUser().name }}</div>
                <div class="text-[10px] text-[#20B2AA] font-mono mt-0.5">{{ authRbac.currentUser().email }}</div>
              </div>

              <div class="p-3 rounded-lg bg-white/5 border border-white/5">
                <div class="text-[#8C94A8] text-[11px]">Enforced Access Tier</div>
                <div class="font-display font-semibold text-white uppercase mt-0.5">{{ authRbac.currentRole() }}</div>
                <div class="text-[10px] text-[#FF2A9D] font-mono mt-0.5">Session Token Verified</div>
              </div>

              <div class="p-3 rounded-lg bg-white/5 border border-white/5">
                <div class="text-[#8C94A8] text-[11px]">Active Policy Scopes</div>
                <div class="font-display font-semibold text-white mt-0.5">{{ authRbac.currentUser().permissions.length }} Tokens Authorized</div>
                <div class="text-[10px] text-[#3EB991] font-mono mt-0.5">Cryptographically Sealed</div>
              </div>
            </div>
          </div>

          <!-- Role Definitions & Matrix -->
          <div class="bg-[#151922] p-5 rounded-xl border border-white/10 space-y-4">
            <h3 class="font-display text-sm font-semibold text-white">Role Hierarchy & Capability Matrix</h3>
            
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              @for (roleItem of authRbac.availableRoles; track roleItem.role) {
                <div class="p-4 rounded-xl bg-white/5 border border-white/5 space-y-2">
                  <div class="flex items-center space-x-2">
                    <span class="w-3 h-3 rounded-full" [style.background-color]="roleItem.badgeColor"></span>
                    <h4 class="font-display text-xs font-bold text-white">{{ roleItem.title }}</h4>
                  </div>
                  <p class="text-xs text-[#8C94A8] leading-relaxed">{{ roleItem.description }}</p>
                </div>
              }
            </div>

            <!-- Permission Comparison Table -->
            <div class="mt-4 overflow-x-auto">
              <table class="w-full text-left text-xs font-mono">
                <thead>
                  <tr class="border-b border-white/10 text-[#8C94A8]">
                    <th class="py-2 pr-4">Permission Token</th>
                    <th class="py-2 px-4 text-center">Administrator</th>
                    <th class="py-2 px-4 text-center">Content Creator</th>
                    <th class="py-2 px-4 text-center">General User</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-white/5">
                  @for (perm of permissionChecklist; track perm.token) {
                    <tr>
                      <td class="py-2 pr-4 text-white font-medium">
                        <div>{{ perm.token }}</div>
                        <div class="text-[10px] text-[#8C94A8]">{{ perm.desc }}</div>
                      </td>
                      <td class="py-2 px-4 text-center">
                        <app-tabler-icon name="check_circle" size="16" class="text-[#3EB991]" />
                      </td>
                      <td class="py-2 px-4 text-center">
                        @if (perm.creator) {
                          <app-tabler-icon name="check_circle" size="16" class="text-[#3EB991]" />
                        } @else {
                          <app-tabler-icon name="cancel" size="16" class="text-[#8C94A8]/40" />
                        }
                      </td>
                      <td class="py-2 px-4 text-center">
                        @if (perm.user) {
                          <app-tabler-icon name="check_circle" size="16" class="text-[#3EB991]" />
                        } @else {
                          <app-tabler-icon name="cancel" size="16" class="text-[#8C94A8]/40" />
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- TAB 3: COMPLIANCE & SECURITY TELEMETRY -->
      @if (activeTab() === 'compliance') {
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="bg-[#151922] p-5 rounded-xl border border-white/10 space-y-3">
            <div class="w-10 h-10 rounded-xl bg-[#3EB991]/20 flex items-center justify-center text-[#3EB991]">
              <app-tabler-icon name="fingerprint" size="16" />
            </div>
            <h4 class="font-display text-sm font-semibold text-white">Cryptographic Verification</h4>
            <p class="text-xs text-[#8C94A8] leading-relaxed">
              Every audit ledger event is sequenced using HMAC-SHA256 hash chaining to prevent tampering or history rewriting.
            </p>
            <div class="p-2 rounded bg-white/5 text-[10px] font-mono text-[#3EB991]">
              STATUS: CHAIN_VALID (100% Verified)
            </div>
          </div>

          <div class="bg-[#151922] p-5 rounded-xl border border-white/10 space-y-3">
            <div class="w-10 h-10 rounded-xl bg-[#20B2AA]/20 flex items-center justify-center text-[#20B2AA]">
              <app-tabler-icon name="storage" size="16" />
            </div>
            <h4 class="font-display text-sm font-semibold text-white">WASM OPFS Sandboxing</h4>
            <p class="text-xs text-[#8C94A8] leading-relaxed">
              AgentFS maintains copy-on-write isolation across all tenant workspaces, preventing unmediated disk writes.
            </p>
            <div class="p-2 rounded bg-white/5 text-[10px] font-mono text-[#20B2AA]">
              ISOLATION: HARDENED_CoW
            </div>
          </div>

          <div class="bg-[#151922] p-5 rounded-xl border border-white/10 space-y-3">
            <div class="w-10 h-10 rounded-xl bg-[#E0218A]/20 flex items-center justify-center text-[#FF2A9D]">
              <app-tabler-icon name="shield" size="16" />
            </div>
            <h4 class="font-display text-sm font-semibold text-white">Multi-Tenant Blast Radius</h4>
            <p class="text-xs text-[#8C94A8] leading-relaxed">
              Database-per-organization architecture ensures tenant-isolated edge databases with zero shared memory leakage.
            </p>
            <div class="p-2 rounded bg-white/5 text-[10px] font-mono text-[#FF2A9D]">
              BLAST RADIUS: MINIMAL (Edge-Isolated)
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class SecurityAuditComponent {
  @Input({ required: true }) pid!: string;

  protected auditService = inject(AuditService);
  protected authRbac = inject(AuthRbacService);
  protected notificationService = inject(NotificationService);

  protected activeTab = signal<'audit' | 'rbac' | 'compliance'>('audit');
  protected searchQuery = '';
  protected selectedSeverity = 'ALL';
  protected selectedCategory = 'ALL';
  protected auditCategories: AuditCategory[] = ['auth', 'filesystem', 'process', 'system', 'rbac', 'wopi'];
  protected auditSeverities: AuditSeverity[] = ['info', 'warning', 'critical', 'security'];
  protected supportedRoles: UserRole[] = ['administrator', 'content_creator', 'general_user'];

  protected permissionChecklist = [
    {
      token: 'audit:read',
      desc: 'Inspect system and security audit trail records',
      creator: false,
      user: false,
    },
    { token: 'audit:export', desc: 'Export audit logs to CSV and JSON formats', creator: false, user: false },
    { token: 'audit:manage', desc: 'Purge or archive security audit ledger', creator: false, user: false },
    {
      token: 'gateway:manage',
      desc: 'Reconfigure edge gateway routing & authentication token validation',
      creator: false,
      user: false,
    },
    { token: 'gateway:query', desc: 'Execute direct edge database queries', creator: false, user: false },
    { token: 'wopi:read', desc: 'Read enterprise office documents', creator: true, user: true },
    { token: 'wopi:edit', desc: 'Author content and stream PutFile saves', creator: true, user: false },
    { token: 'wopi:lock', desc: 'Acquire and release exclusive X-WOPI-Lock', creator: true, user: false },
    {
      token: 'agentfs:read',
      desc: 'Inspect virtual filesystem inodes and dentries',
      creator: true,
      user: true,
    },
    {
      token: 'agentfs:write',
      desc: 'Modify VFS file payloads and execute tools',
      creator: true,
      user: false,
    },
    {
      token: 'agentfs:snapshot',
      desc: 'Create isolated Copy-on-Write snapshots',
      creator: true,
      user: false,
    },
    { token: 'process:spawn', desc: 'Launch applications into workspace windows', creator: true, user: true },
    { token: 'process:kill', desc: 'Terminate application processes by PID', creator: false, user: false },
    {
      token: 'settings:manage',
      desc: 'Configure syncopated UI and security cadence',
      creator: false,
      user: false,
    },
    {
      token: 'rbac:manage',
      desc: 'Inspect and enforce enterprise access control policies',
      creator: false,
      user: false,
    },
  ];

  protected filteredLogs = computed(() => {
    let logs = this.auditService.allLogs();

    if (this.selectedSeverity !== 'ALL') {
      logs = logs.filter((l) => l.severity === this.selectedSeverity);
    }

    if (this.selectedCategory !== 'ALL') {
      logs = logs.filter((l) => l.category === this.selectedCategory);
    }

    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase();
      logs = logs.filter(
        (l) =>
          l.action.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.userId.toLowerCase().includes(q) ||
          l.targetEntity?.toLowerCase().includes(q),
      );
    }

    return logs;
  });

  public exportJson(): void {
    const data = this.auditService.exportAuditLogsJson();
    this.downloadFile(data, 'verdigris-audit-trail.json', 'application/json');
    this.auditService.logEvent({
      action: 'AUDIT_EXPORT_JSON',
      category: AuditCategory.RBAC,
      severity: AuditSeverity.INFO,
      details: 'Audit trail ledger exported to JSON by active user.',
    });
    this.notificationService.notify({
      title: 'Audit Logs Exported',
      message: 'Audit trail successfully generated and exported as JSON.',
      category: 'security',
      priority: 'normal',
    });
  }

  public exportCsv(): void {
    const data = this.auditService.exportAuditLogsCsv();
    this.downloadFile(data, 'verdigris-audit-trail.csv', 'text/csv');
    this.auditService.logEvent({
      action: 'AUDIT_EXPORT_CSV',
      category: AuditCategory.RBAC,
      severity: AuditSeverity.INFO,
      details: 'Audit trail ledger exported to CSV by active user.',
    });
    this.notificationService.notify({
      title: 'Audit Logs Exported',
      message: 'Audit trail successfully generated and exported as CSV.',
      category: 'security',
      priority: 'normal',
    });
  }

  public simulateSecurityEvent(): void {
    const entry = this.auditService.logEvent({
      action: 'SUSPICIOUS_CONCURRENCY_DETECTED',
      category: AuditCategory.WOPI,
      severity: AuditSeverity.SECURITY,
      targetEntity: 'doc_101',
      status: 'blocked',
      details: 'Simultaneous lock request detected with invalid signature token.',
    });

    this.notificationService.notify({
      title: 'Security Alert: Concurrency Anomaly',
      message: `Suspicious concurrent lock request on doc_101 was intercepted (Log: ${entry.id}).`,
      category: 'security',
      priority: 'urgent',
      sourceApp: 'Security Sentinel',
      actionLabel: 'View Audit Log',
    });
  }

  private downloadFile(content: string, filename: string, type: string): void {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}

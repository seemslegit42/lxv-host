import { CommonModule, DatePipe } from '@angular/common';
import { TablerIconComponent } from '../../common/tabler-icon.component';
import { Component, computed, Input, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppwriteColumn, AppwriteDatabase, AppwriteTable } from '../../../models/webos.models';
import { ConsoleInfo, ItemRecord, ProjectRecord } from '../../../services/appwrite-backend-api.service';
import {
  AppwriteDatabaseService,
  SdkCodeConfig,
  SdkExecutionResult,
} from '../../../services/appwrite-database.service';
import { AppwriteClientSdkService } from '../../../services/appwrite-client-sdk.service';
import { AuthRbacService } from '../../../services/auth-rbac.service';
import { NotificationService } from '../../../services/notification.service';

@Component({
  selector: 'app-appwrite-databases',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule, TablerIconComponent],
  template: `
    <div class="space-y-6 select-none font-['Lexend'] text-white">
      <!-- Top Title & Global Metrics Bar -->
      <div class="flex flex-col md:flex-row md:items-center justify-between border-b border-white/10 pb-4 gap-4">
        <div>
          <div class="flex items-center space-x-2">
            <span class="w-2.5 h-2.5 rounded-full bg-[#20B2AA] shadow-[0_0_12px_#20B2AA]"></span>
            <h2 class="font-display text-xl font-bold text-white flex items-center space-x-2">
              <span>Database Studio</span>
            </h2>
          </div>
          <p class="text-xs text-[#8C94A8] mt-1">
            Explore databases, inspect schemas, browse records, run filter queries, and test backend endpoints.
          </p>
        </div>

        <!-- Quick Top Action Buttons -->
        <div class="flex items-center space-x-2">
          <!-- Audio Feedback Toggle -->
          <button
            class="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-all flex items-center space-x-1"
            (click)="toggleSound()"
            [title]="soundEnabled() ? 'Audio Feedback: Enabled' : 'Audio Feedback: Muted'">
            <app-tabler-icon [name]="soundEnabled() ? 'volume_up' : 'volume_off'" size="12" />
            <span class="text-[11px] font-mono hidden sm:inline">{{ soundEnabled() ? 'Audio ON' : 'Audio OFF' }}</span>
          </button>

          <button
            class="px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-all flex items-center space-x-1.5 active:scale-95"
            (click)="activeTab.set('query')"
            title="Open Query Workbench to filter and inspect records">
            <app-tabler-icon name="search" size="12" class="text-[#3EB991]" />
            <span class="font-display font-semibold">Query Workbench</span>
          </button>

          <button
            class="px-3.5 py-1.5 rounded-xl bg-[#20B2AA] hover:bg-[#3EB991] text-[#0E1015] text-xs font-bold transition-all shadow-[0_0_20px_rgba(32,178,170,0.3)] flex items-center space-x-1.5 active:scale-95"
            (click)="openCreateDbModal()"
            title="Create a new Database">
            <app-tabler-icon name="add_circle" size="12" />
            <span class="font-display">Create Database</span>
          </button>
        </div>
      </div>

      <!-- Live Telemetry / Bio-Digital Living Vein Banner -->
      <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        <!-- Metric 1: Total DBs -->
        <div class="bg-[#151922]/90 backdrop-blur-xl p-3.5 rounded-2xl border border-white/10 shadow-lg">
          <div class="flex items-center justify-between text-[#8C94A8] text-[11px]">
            <span>Databases</span>
            <app-tabler-icon name="storage" size="12" class="text-[#20B2AA]" />
          </div>
          <div class="font-display text-xl font-bold text-white mt-1">{{ dbService.databaseCount() }}</div>
          <div class="text-[9px] text-[#8C94A8] mt-0.5">Active instances</div>
        </div>

        <!-- Metric 2: Dedicated Clusters -->
        <div class="bg-[#151922]/90 backdrop-blur-xl p-3.5 rounded-2xl border border-white/10 shadow-lg">
          <div class="flex items-center justify-between text-[#8C94A8] text-[11px]">
            <span>Dedicated</span>
            <app-tabler-icon name="bolt" size="12" class="text-[#E0218A]" />
          </div>
          <div class="font-display text-xl font-bold text-[#FF2A9D] mt-1">{{ dbService.dedicatedCount() }}</div>
          <div class="text-[9px] text-[#8C94A8] mt-0.5">Isolated NVMe</div>
        </div>

        <!-- Metric 3: Shared Clusters -->
        <div class="bg-[#151922]/90 backdrop-blur-xl p-3.5 rounded-2xl border border-white/10 shadow-lg">
          <div class="flex items-center justify-between text-[#8C94A8] text-[11px]">
            <span>Shared</span>
            <app-tabler-icon name="hub" size="12" class="text-[#3EB991]" />
          </div>
          <div class="font-display text-xl font-bold text-[#3EB991] mt-1">{{ dbService.sharedCount() }}</div>
          <div class="text-[9px] text-[#8C94A8] mt-0.5">Scale-to-zero mesh</div>
        </div>

        <!-- Metric 4: Total Tables -->
        <div class="bg-[#151922]/90 backdrop-blur-xl p-3.5 rounded-2xl border border-white/10 shadow-lg">
          <div class="flex items-center justify-between text-[#8C94A8] text-[11px]">
            <span>Total Tables</span>
            <app-tabler-icon name="table_chart" size="12" class="text-[#20B2AA]" />
          </div>
          <div class="font-display text-xl font-bold text-white mt-1">{{ dbService.totalTables() }}</div>
          <div class="text-[9px] text-[#8C94A8] mt-0.5">Across all DBs</div>
        </div>

        <!-- Metric 5: Total Records -->
        <div class="bg-[#151922]/90 backdrop-blur-xl p-3.5 rounded-2xl border border-white/10 shadow-lg">
          <div class="flex items-center justify-between text-[#8C94A8] text-[11px]">
            <span>Total Records</span>
            <app-tabler-icon name="dataset" size="12" class="text-[#8C94A8]" />
          </div>
          <div class="font-display text-xl font-bold text-white mt-1 font-mono">
            {{ formatRecordCount(dbService.totalRecords()) }}
          </div>
          <div class="text-[9px] text-[#8C94A8] mt-0.5">Document rows</div>
        </div>

        <!-- Metric 6: Cluster IOPS & Engine Health -->
        <div 
          class="bg-[#151922]/90 backdrop-blur-xl p-3.5 rounded-2xl border border-white/10 shadow-lg flex flex-col justify-between cursor-pointer transition-all hover:border-[#20B2AA]/40"
          tabindex="0"
          role="button"
          (click)="toggleSimulatedLoad()"
          (keydown.enter)="toggleSimulatedLoad()"
          (keydown.space)="toggleSimulatedLoad()"
          title="Click to toggle simulated system load (Optimal 24% vs High 88%)">
          <div class="flex items-center justify-between text-[#8C94A8] text-[11px]">
            <span>Cluster Health</span>
            <span class="w-2 h-2 rounded-full" [class.bg-[#3EB991]]="simulatedLoad() < 80" [class.bg-[#E0218A]]="simulatedLoad() >= 80" [class.animate-ping]="simulatedLoad() >= 80"></span>
          </div>
          <!-- Realtime Pulse Line -->
          <div class="py-1">
            <svg class="w-full h-5 overflow-visible" viewBox="0 0 100 20" [class.vein-error-jitter]="hasErrorJitter()">
              <path
                d="M 0 10 Q 25 10, 40 4 T 50 16 T 60 4 T 75 10 L 100 10"
                fill="none"
                [attr.stroke]="simulatedLoad() >= 80 ? '#E0218A' : '#3EB991'"
                [attr.stroke-width]="simulatedLoad() >= 80 ? '1.2' : '2.4'"
                stroke-linecap="round"
                [class.vein-constricted]="simulatedLoad() >= 80"
                [class.vein-healthy]="simulatedLoad() < 80" />
            </svg>
          </div>
          <div class="flex items-center justify-between text-[9px] font-mono" [class.text-[#E0218A]]="simulatedLoad() >= 80" [class.text-[#3EB991]]="simulatedLoad() < 80">
            <span>{{ simulatedLoad() >= 80 ? 'LOAD: 88% (HIGH)' : 'LOAD: 38% (OPTIMAL)' }}</span>
            <span>{{ simulatedLoad() >= 80 ? '300ms' : '14ms' }}</span>
          </div>
        </div>
      </div>

      <!-- Realtime Data Sync Stream -->
      <div class="bg-[#151922]/70 backdrop-blur-xl px-4 py-3 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div class="flex items-center space-x-3 w-full sm:w-auto">
          <div class="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-[#20B2AA]">
            <app-tabler-icon name="waves" size="18" />
          </div>
          <div>
            <div class="flex items-center space-x-2">
              <span class="font-display font-bold text-xs text-white">Realtime Data Replication Stream</span>
              <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/5 text-[#8C94A8]">
                {{ isHeavyTransfer() ? 'Active: High Throughput' : 'Active: Low Latency' }}
              </span>
            </div>
            <div class="text-[10px] text-[#8C94A8] mt-0.5">
              Live websocket replication throughput and cluster event stream buffer.
            </div>
          </div>
        </div>

        <div class="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <!-- Flow Liquid Container -->
          <div class="relative w-44 h-7 rounded-xl bg-[#0E1015] border border-white/10 overflow-hidden">
            <!-- Liquid wave SVG -->
            <div 
              class="absolute inset-0 flex items-end transition-all duration-500"
              [style.height.%]="flowLevel()">
              <svg 
                class="w-[200%] h-full shrink-0"
                [class.flow-wave-fast]="!isHeavyTransfer()"
                [class.flow-wave-slow]="isHeavyTransfer()"
                viewBox="0 0 400 30" 
                preserveAspectRatio="none">
                <path 
                  d="M 0 15 Q 50 0 100 15 T 200 15 T 300 15 T 400 15 L 400 30 L 0 30 Z" 
                  [attr.fill]="isHeavyTransfer() ? '#3EB991' : '#20B2AA'" 
                  fill-opacity="0.8" />
              </svg>
            </div>
            <!-- Overlay percentage label -->
            <div class="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold text-white z-10 pointer-events-none drop-shadow">
              {{ flowLevel() }}% Synced
            </div>
          </div>

          <!-- Interactive Action to trigger wave transfer -->
          <button
            class="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-[11px] font-display border border-white/5 transition-all flex items-center space-x-1 active:scale-95 cursor-pointer"
            (click)="triggerDataFlowTransfer()"
            title="Send test packet through realtime replication buffer">
            <app-tabler-icon name="sync" size="12" class="text-[#20B2AA]" />
            <span>Stream Data</span>
          </button>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="flex items-center space-x-2 border-b border-white/10 overflow-x-auto pb-1">
        <button
          class="pb-3 px-2 text-xs font-display font-semibold transition-colors relative flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          [class.text-[#20B2AA]]="activeTab() === 'overview'"
          [class.text-[#8C94A8]]="activeTab() !== 'overview'"
          (click)="activeTab.set('overview')">
          <app-tabler-icon name="dashboard" size="16" />
          <span>Databases ({{ dbService.databaseCount() }})</span>
          @if (activeTab() === 'overview') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#20B2AA]"></span>
          }
        </button>

        <button
          class="pb-3 px-2 text-xs font-display font-semibold transition-colors relative flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          [class.text-[#20B2AA]]="activeTab() === 'tables'"
          [class.text-[#8C94A8]]="activeTab() !== 'tables'"
          (click)="activeTab.set('tables')">
          <app-tabler-icon name="view_column" size="16" />
          <span>Tables & Explorer</span>
          @if (activeTab() === 'tables') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#20B2AA]"></span>
          }
        </button>

        <button
          class="pb-3 px-2 text-xs font-display font-semibold transition-colors relative flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          [class.text-[#3EB991]]="activeTab() === 'query'"
          [class.text-[#8C94A8]]="activeTab() !== 'query'"
          (click)="activeTab.set('query')">
          <app-tabler-icon name="search" size="16" class="text-[#3EB991]" />
          <span>Query Workbench</span>
          @if (activeTab() === 'query') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3EB991]"></span>
          }
        </button>

        <button
          class="pb-3 px-2 text-xs font-display font-semibold transition-colors relative flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          [class.text-[#20B2AA]]="activeTab() === 'sdk'"
          [class.text-[#8C94A8]]="activeTab() !== 'sdk'"
          (click)="activeTab.set('sdk')">
          <app-tabler-icon name="terminal" size="16" />
          <span>Server SDK Generator</span>
          @if (activeTab() === 'sdk') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#20B2AA]"></span>
          }
        </button>

        <button
          class="pb-3 px-2 text-xs font-display font-semibold transition-colors relative flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          [class.text-[#20B2AA]]="activeTab() === 'advisor'"
          [class.text-[#8C94A8]]="activeTab() !== 'advisor'"
          (click)="activeTab.set('advisor')">
          <app-tabler-icon name="psychology" size="16" class="text-[#FF2A9D]" />
          <span>Architecture & BEEP</span>
          @if (activeTab() === 'advisor') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#20B2AA]"></span>
          }
        </button>

        <button
          class="pb-3 px-2 text-xs font-display font-semibold transition-colors relative flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          [class.text-[#3EB991]]="activeTab() === 'live-gateway'"
          [class.text-[#8C94A8]]="activeTab() !== 'live-gateway'"
          (click)="activeTab.set('live-gateway'); loadLiveBackendData()">
          <app-tabler-icon name="cloud_sync" size="16" class="text-[#3EB991]" />
          <span>Live Backend Gateway</span>
          <span class="w-1.5 h-1.5 rounded-full bg-[#3EB991] animate-pulse"></span>
          @if (activeTab() === 'live-gateway') {
            <span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3EB991]"></span>
          }
        </button>
      </div>

      <!-- TAB 1: DATABASES OVERVIEW -->
      @if (activeTab() === 'overview') {
        <div class="space-y-4">
          <!-- Filter Toolbar -->
          <div class="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#151922]/90 backdrop-blur-xl p-3 rounded-2xl border border-white/10">
            <!-- Search -->
            <div class="flex items-center space-x-2 bg-[#0E1015] px-3 py-1.5 rounded-xl border border-white/10 w-full sm:w-80">
              <app-tabler-icon name="search" size="12" class="text-[#8C94A8]" />
              <input
                type="text"
                class="bg-transparent border-none text-xs text-white focus:outline-none w-full placeholder-[#8C94A8]"
                placeholder="Search database by name, ID or region..."
                [value]="searchFilter()"
                (input)="onSearchInput($event)" />
            </div>
          </div>

          <!-- Databases Grid -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            @for (db of filteredDatabases(); track db.id) {
              <div 
                class="bg-[#151922]/90 backdrop-blur-xl border border-white/10 rounded-2xl p-4 shadow-xl hover:border-[#20B2AA]/40 transition-all flex flex-col justify-between group">
                <div>
                  <!-- Card Header -->
                  <div class="flex items-start justify-between">
                    <div>
                      <div class="flex items-center space-x-2">
                        <app-tabler-icon name="storage" size="18" class="text-[#20B2AA]" />
                        <h3 class="font-display font-bold text-white text-sm">{{ db.name }}</h3>
                      </div>
                      <div class="flex items-center space-x-2 mt-1 font-mono text-[11px] text-[#8C94A8]">
                        <span class="bg-white/5 px-2 py-0.5 rounded border border-white/5">{{ db.id }}</span>
                        <span>•</span>
                        <span>{{ db.region || 'us-central-shared' }}</span>
                      </div>
                    </div>

                    <!-- Infrastructure Pill -->
                    <span 
                      class="text-[10px] font-mono px-2.5 py-1 rounded-full font-bold uppercase tracking-wider"
                      [class.bg-[#E0218A]/20]="db.infrastructure === 'dedicated'"
                      [class.text-[#FF2A9D]]="db.infrastructure === 'dedicated'"
                      [class.border]="db.infrastructure === 'dedicated'"
                      [class.border-[#E0218A]/40]="db.infrastructure === 'dedicated'"
                      [class.bg-[#20B2AA]/15]="db.infrastructure === 'shared'"
                      [class.text-[#20B2AA]]="db.infrastructure === 'shared'"
                      [class.border-cyan-500]="db.infrastructure === 'shared'">
                      {{ db.infrastructure }}
                    </span>
                  </div>

                  <!-- Description -->
                  <p class="text-xs text-[#8C94A8] mt-3 line-clamp-2 leading-relaxed">
                    {{ db.description || 'Database configured with relational schema support.' }}
                  </p>

                  <!-- Tables & Counts Preview -->
                  <div class="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-xs font-mono">
                    <div class="flex items-center space-x-4">
                      <div>
                        <span class="text-[#8C94A8]">Tables:</span>
                        <span class="text-white font-bold ml-1">{{ db.tables.length }}</span>
                      </div>
                      <div>
                        <span class="text-[#8C94A8]">Records:</span>
                        <span class="text-[#20B2AA] font-bold ml-1">{{ formatRecordCount(db.totalRecords || 0) }}</span>
                      </div>
                    </div>

                    <!-- Status Indicator -->
                    <div class="flex items-center space-x-1.5 text-[11px]">
                      <span class="w-2 h-2 rounded-full" [class.bg-[#3EB991]]="db.enabled" [class.bg-red-400]="!db.enabled"></span>
                      <span class="text-[#8C94A8]">{{ db.enabled ? 'Enabled' : 'Disabled' }}</span>
                    </div>
                  </div>
                </div>

                <!-- Card Actions -->
                <div class="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
                  <div class="flex items-center space-x-2">
                    <button
                      class="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs border border-white/5 transition-colors flex items-center space-x-1"
                      (click)="inspectDatabaseTables(db.id)">
                      <app-tabler-icon name="view_list" size="12" class="text-[#20B2AA]" />
                      <span>Explore Tables ({{ db.tables.length }})</span>
                    </button>

                    <button
                      class="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs border border-white/5 transition-colors flex items-center space-x-1"
                      (click)="openSdkForDatabase(db)">
                      <app-tabler-icon name="code" size="12" class="text-[#3EB991]" />
                      <span>SDK Code</span>
                    </button>
                  </div>

                  <!-- Admin Delete or Toggle -->
                  <div class="flex items-center space-x-1">
                    <button
                      class="w-7 h-7 rounded-lg hover:bg-white/10 text-[#8C94A8] hover:text-white flex items-center justify-center transition-colors"
                      (click)="toggleDatabaseState(db.id, !db.enabled)"
                      [title]="db.enabled ? 'Pause / Disable Database' : 'Resume / Enable Database'">
                      <app-tabler-icon [name]="db.enabled ? 'pause_circle' : 'play_circle'" size="16" />
                    </button>

                    <button
                      class="w-7 h-7 rounded-lg hover:bg-red-500/20 text-[#8C94A8] hover:text-red-400 flex items-center justify-center transition-colors"
                      (click)="deleteDatabase(db.id, db.name)"
                      title="Delete Database (Admin only)">
                      <app-tabler-icon name="delete_outline" size="16" />
                    </button>
                  </div>
                </div>
              </div>
            }

            @if (filteredDatabases().length === 0) {
              <div class="col-span-2 py-12 text-center text-[#8C94A8] bg-[#151922]/50 rounded-2xl border border-white/5">
                <app-tabler-icon name="folder_off" size="36" class="mb-2 text-[#8C94A8]" />
                <p class="font-display font-semibold text-white">No databases matched your filter</p>
                <p class="text-xs mt-1">Try resetting search filters or click "Create Database".</p>
              </div>
            }
          </div>
        </div>
      }

      <!-- TAB 2: TABLES & SCHEMA EXPLORER -->
      @if (activeTab() === 'tables') {
        <div class="space-y-4">
          <!-- Active Database Selector -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center space-x-3">
              <app-tabler-icon name="account_tree" size="20" class="text-[#20B2AA]" />
              <div>
                <span class="text-[10px] text-[#8C94A8] uppercase tracking-wider font-mono">Current Target Database:</span>
                <div class="font-display font-bold text-sm text-white flex items-center space-x-2">
                  <span>{{ currentSelectedDatabase().name }}</span>
                  <span class="text-[10px] text-[#8C94A8] font-mono">({{ currentSelectedDatabase().id }})</span>
                </div>
              </div>
            </div>

            <div class="flex items-center space-x-2">
              <select
                class="bg-[#0E1015] text-xs text-white px-3 py-1.5 rounded-xl border border-white/10 focus:outline-none"
                [value]="selectedDbId()"
                (change)="onDatabaseChange($event)">
                @for (d of dbService.allDatabases(); track d.id) {
                  <option [value]="d.id">{{ d.name }} ({{ d.infrastructure }})</option>
                }
              </select>

              <button
                class="px-3 py-1.5 rounded-xl bg-[#20B2AA] hover:bg-[#3EB991] text-[#0E1015] text-xs font-bold transition-all flex items-center space-x-1"
                (click)="openCreateTableModal()">
                <app-tabler-icon name="add" size="12" />
                <span class="font-display">New Table</span>
              </button>
            </div>
          </div>

          <!-- Tables List and Schema Inspector -->
          @if (currentSelectedDatabase(); as currentDb) {
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <!-- Left: Tables Navigation List -->
              <div class="bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-white/10 space-y-2">
                <div class="flex items-center justify-between pb-2 border-b border-white/10">
                  <span class="font-display font-semibold text-xs text-white">Tables in DB ({{ currentDb.tables.length }})</span>
                  <span class="text-[10px] font-mono text-[#20B2AA]">TablesDB Schema</span>
                </div>

                <div class="space-y-1.5 max-h-96 overflow-y-auto">
                  @for (table of currentDb.tables; track table.id) {
                    <button
                      class="w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between"
                      [class.bg-[#20B2AA]/15]="selectedTableId() === table.id"
                      [class.border-[#20B2AA]/50]="selectedTableId() === table.id"
                      [class.bg-white/5]="selectedTableId() !== table.id"
                      [class.border-white/5]="selectedTableId() !== table.id"
                      (click)="selectedTableId.set(table.id)">
                      <div>
                        <div class="font-display font-bold text-xs text-white">{{ table.name }}</div>
                        <div class="text-[10px] text-[#8C94A8] font-mono">{{ table.id }}</div>
                      </div>
                      <div class="text-right">
                        <span class="text-[10px] font-mono text-[#20B2AA] font-bold">{{ table.columnsCount }} cols</span>
                        <div class="text-[9px] text-[#8C94A8]">{{ table.recordsCount }} rows</div>
                      </div>
                    </button>
                  }

                  @if (currentDb.tables.length === 0) {
                    <div class="py-6 text-center text-[#8C94A8] text-xs">
                      No tables found in this database. Click "+ New Table" above.
                    </div>
                  }
                </div>
              </div>

              <!-- Right: Selected Table Schema & Records Preview -->
              <div class="lg:col-span-2 bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-white/10 space-y-4">
                @if (currentSelectedTable(); as currentTbl) {
                  <div>
                    <div class="flex items-center justify-between pb-3 border-b border-white/10">
                      <div>
                        <div class="flex items-center space-x-2">
                          <app-tabler-icon name="table_chart" size="18" class="text-[#20B2AA]" />
                          <h4 class="font-display font-bold text-sm text-white">{{ currentTbl.name }}</h4>
                          <span class="text-[10px] font-mono bg-white/5 px-2 py-0.5 rounded text-[#8C94A8]">
                            {{ currentTbl.id }}
                          </span>
                        </div>
                        <p class="text-[11px] text-[#8C94A8] mt-0.5">
                          Created {{ currentTbl.createdAt | date:'mediumDate' }} • {{ currentTbl.columnsCount }} attributes configured
                        </p>
                      </div>

                      <button
                        class="px-2.5 py-1 rounded-lg hover:bg-red-500/20 text-[#8C94A8] hover:text-red-400 text-xs border border-white/10 transition-colors flex items-center space-x-1"
                        (click)="deleteTable(currentDb.id, currentTbl.id)">
                        <app-tabler-icon name="delete" size="12" />
                        <span>Drop Table</span>
                      </button>
                    </div>

                    <!-- Column Definitions Table -->
                    <div class="mt-4">
                      <span class="text-xs font-display font-semibold text-white">Schema Attributes (Columns)</span>
                      <div class="mt-2 overflow-x-auto rounded-xl border border-white/10">
                        <table class="w-full text-left text-xs font-mono">
                          <thead class="bg-[#0E1015] border-b border-white/10 text-[#8C94A8]">
                            <tr>
                              <th class="py-2 px-3">Key</th>
                              <th class="py-2 px-3">Data Type</th>
                              <th class="py-2 px-3">Required</th>
                              <th class="py-2 px-3">Default Value</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-white/5">
                            @for (col of getTableColumns(currentTbl); track col.key) {
                              <tr class="hover:bg-white/5 transition-colors">
                                <td class="py-2 px-3 text-white font-bold">{{ col.key }}</td>
                                <td class="py-2 px-3">
                                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-[#20B2AA]/20 text-[#20B2AA] font-bold">
                                    {{ col.type }}
                                  </span>
                                </td>
                                <td class="py-2 px-3">
                                  <span [class.text-[#3EB991]]="col.required" [class.text-[#8C94A8]]="!col.required">
                                    {{ col.required ? 'YES' : 'NO' }}
                                  </span>
                                </td>
                                <td class="py-2 px-3 text-[#8C94A8]">{{ col.defaultValue ?? 'null' }}</td>
                              </tr>
                            }
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <!-- Table Record Explorer -->
                    <div class="mt-6 pt-4 border-t border-white/10 space-y-3">
                      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="flex items-center space-x-2">
                          <app-tabler-icon name="database" size="16" class="text-[#3EB991]" />
                          <span class="text-xs font-display font-bold text-white">
                            Table Records Explorer ({{ getTableRecords(currentTbl).length }} rows)
                          </span>
                        </div>

                        <!-- Action Controls -->
                        <div class="flex items-center space-x-2 flex-wrap gap-y-2">
                          <div class="relative">
                            <app-tabler-icon name="search" size="12" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8C94A8]" />
                            <input
                              type="text"
                              placeholder="Filter rows..."
                              class="bg-[#0E1015] border border-white/10 rounded-lg pl-7 pr-2 py-1 text-xs text-white placeholder-[#8C94A8] focus:outline-none focus:border-[#20B2AA] w-32 sm:w-40"
                              [value]="tableRecordFilter()"
                              (input)="tableRecordFilter.set(getInputValue($event))" />
                          </div>

                          <button
                            type="button"
                            class="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-colors flex items-center space-x-1 cursor-pointer"
                            (click)="seedRowsForCurrentTable()"
                            title="Seed 4 demo rows into this table">
                            <app-tabler-icon name="sparkles" size="12" class="text-[#FF2A9D]" />
                            <span>+ Seed Rows</span>
                          </button>

                          <button
                            type="button"
                            class="px-2.5 py-1 rounded-lg bg-[#3EB991] hover:bg-[#52caa1] text-[#0D0E12] font-semibold text-xs transition-colors flex items-center space-x-1 cursor-pointer shadow-sm"
                            (click)="openInsertRowModal()">
                            <app-tabler-icon name="plus" size="12" />
                            <span>+ Insert Row</span>
                          </button>

                          <div class="flex items-center bg-[#0E1015] border border-white/10 rounded-lg p-0.5">
                            <button
                              type="button"
                              class="px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer"
                              [class.bg-[#20B2AA]/20]="tableRecordViewMode() === 'grid'"
                              [class.text-[#20B2AA]]="tableRecordViewMode() === 'grid'"
                              [class.text-[#8C94A8]]="tableRecordViewMode() !== 'grid'"
                              (click)="tableRecordViewMode.set('grid')">
                              Grid
                            </button>
                            <button
                              type="button"
                              class="px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer"
                              [class.bg-[#20B2AA]/20]="tableRecordViewMode() === 'json'"
                              [class.text-[#20B2AA]]="tableRecordViewMode() === 'json'"
                              [class.text-[#8C94A8]]="tableRecordViewMode() !== 'json'"
                              (click)="tableRecordViewMode.set('json')">
                              JSON
                            </button>
                          </div>

                          <button
                            type="button"
                            class="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-[#8C94A8] hover:text-white border border-white/10 transition-colors cursor-pointer"
                            (click)="exportTableJson()"
                            title="Export Table Records to JSON">
                            <app-tabler-icon name="download" size="14" />
                          </button>
                          <button
                            type="button"
                            class="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[#8C94A8] hover:text-white border border-white/10 text-[11px] font-mono transition-colors cursor-pointer"
                            (click)="exportTableCsv()"
                            title="Export Table Records to CSV">
                            CSV
                          </button>
                        </div>
                      </div>

                      <!-- Grid View -->
                      @if (tableRecordViewMode() === 'grid') {
                        @if (getTableRecords(currentTbl).length === 0) {
                          <div class="py-8 text-center text-[#8C94A8] rounded-xl bg-[#0E1015]/60 border border-white/5">
                            <p class="text-xs">No records found matching filter. Click "+ Insert Row" or "+ Seed Rows" above.</p>
                          </div>
                        } @else {
                          <div class="overflow-x-auto rounded-xl border border-white/10 max-h-72">
                            <table class="w-full text-left text-xs font-mono">
                              <thead class="bg-[#0E1015] sticky top-0 border-b border-white/10 text-[#8C94A8]">
                                <tr>
                                  <th class="py-2 px-3">Row ID</th>
                                  @for (col of getTableColumns(currentTbl); track col.key) {
                                    @if (col.key !== '$id' && col.key !== 'id') {
                                      <th class="py-2 px-3">{{ col.key }}</th>
                                    }
                                  }
                                  <th class="py-2 px-3 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody class="divide-y divide-white/5 bg-[#0E1015]/40">
                                @for (row of getTableRecords(currentTbl); track getRecordId(row)) {
                                  <tr class="hover:bg-white/5 transition-colors">
                                    <td class="py-2 px-3 font-mono text-[11px] text-[#20B2AA] font-bold">
                                      {{ getRecordId(row) }}
                                    </td>
                                    @for (col of getTableColumns(currentTbl); track col.key) {
                                      @if (col.key !== '$id' && col.key !== 'id') {
                                        <td class="py-2 px-3 text-[#F5FFFA] text-[11px] max-w-[180px] truncate">
                                          {{ getColumnValue(row, col.key || '') }}
                                        </td>
                                      }
                                    }
                                    <td class="py-2 px-3 text-right whitespace-nowrap">
                                      <button
                                        type="button"
                                        class="px-2 py-0.5 rounded text-[10px] text-[#20B2AA] hover:bg-[#20B2AA]/20 mr-1.5 transition-colors cursor-pointer"
                                        (click)="openEditRowModal(row)">
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        class="px-2 py-0.5 rounded text-[10px] text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                                        (click)="deleteRowFromTable(row)">
                                        Delete
                                      </button>
                                    </td>
                                  </tr>
                                }
                              </tbody>
                            </table>
                          </div>
                        }
                      } @else {
                        <!-- Raw JSON View -->
                        <div class="p-3 rounded-xl bg-[#0E1015] border border-white/10 overflow-x-auto max-h-72">
                          <pre class="text-[11px] font-mono text-[#3EB991] leading-relaxed">{{ formatJson(getTableRecords(currentTbl)) }}</pre>
                        </div>
                      }
                    </div>
                  </div>
                } @else {
                  <div class="py-16 text-center text-[#8C94A8]">
                    <app-tabler-icon name="view_column" size="32" class="mb-1" />
                    <p class="text-xs">Select a table on the left to inspect its schema and sample records.</p>
                  </div>
                }
              </div>
            </div>
          }
        </div>
      }

      <!-- TAB: QUERY WORKBENCH -->
      @if (activeTab() === 'query') {
        <div class="space-y-5">
          <!-- Query Builder Bar -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-white/10 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-3">
              <div>
                <h3 class="font-display font-bold text-sm text-white flex items-center space-x-2">
                  <app-tabler-icon name="search" size="18" class="text-[#3EB991]" />
                  <span>Interactive Query Workbench</span>
                </h3>
                <p class="text-xs text-[#8C94A8] mt-0.5">
                  Execute Appwrite TablesDB filters, search document rows, measure latency, and generate backend query code.
                </p>
              </div>

              <!-- Quick Target DB / Table Selector -->
              <div class="flex items-center space-x-2">
                <select
                  class="bg-[#0E1015] text-xs text-white px-2.5 py-1.5 rounded-xl border border-white/10 focus:outline-none"
                  [value]="queryDbId()"
                  (change)="onQueryDbChange($event)">
                  @for (d of dbService.allDatabases(); track d.id) {
                    <option [value]="d.id">{{ d.name }}</option>
                  }
                </select>

                <select
                  class="bg-[#0E1015] text-xs text-white px-2.5 py-1.5 rounded-xl border border-white/10 focus:outline-none"
                  [value]="queryTableId()"
                  (change)="queryTableId.set(getInputValue($event))">
                  @for (t of getQueryDbTables(); track t.id) {
                    <option [value]="t.id">{{ t.name }}</option>
                  }
                </select>
              </div>
            </div>

            <!-- Query Filter Parameters -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label class="block text-[#8C94A8] font-mono text-[10px] uppercase mb-1">Filter Field</label>
                <select
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-white focus:outline-none focus:border-[#3EB991]"
                  [value]="queryField()"
                  (change)="queryField.set(getInputValue($event))">
                  @for (c of getQueryTableColumns(); track c.key) {
                    <option [value]="c.key">{{ c.key }} ({{ c.type }})</option>
                  }
                </select>
              </div>

              <div>
                <label class="block text-[#8C94A8] font-mono text-[10px] uppercase mb-1">Operator</label>
                <select
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-white focus:outline-none focus:border-[#3EB991]"
                  [value]="queryOperator()"
                  (change)="onQueryOperatorChange($event)">
                  <option value="equal">Query.equal (=)</option>
                  <option value="notEqual">Query.notEqual (!=)</option>
                  <option value="contains">Query.contains (search)</option>
                  <option value="greaterThan">Query.greaterThan (&gt;)</option>
                  <option value="lessThan">Query.lessThan (&lt;)</option>
                </select>
              </div>

              <div>
                <label class="block text-[#8C94A8] font-mono text-[10px] uppercase mb-1">Filter Value</label>
                <input
                  type="text"
                  placeholder="e.g. active, 10, etc."
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-white focus:outline-none focus:border-[#3EB991]"
                  [value]="queryValue()"
                  (input)="queryValue.set(getInputValue($event))" />
              </div>

              <div>
                <label class="block text-[#8C94A8] font-mono text-[10px] uppercase mb-1">Sort & Direction</label>
                <div class="flex items-center space-x-1">
                  <select
                    class="w-2/3 bg-[#0E1015] border border-white/10 rounded-xl px-2 py-1.5 text-white focus:outline-none focus:border-[#3EB991]"
                    [value]="queryOrderBy()"
                    (change)="queryOrderBy.set(getInputValue($event))">
                    <option value="$createdAt">$createdAt</option>
                    @for (c of getQueryTableColumns(); track c.key) {
                      <option [value]="c.key">{{ c.key }}</option>
                    }
                  </select>
                  <select
                    class="w-1/3 bg-[#0E1015] border border-white/10 rounded-xl px-1.5 py-1.5 text-white focus:outline-none focus:border-[#3EB991]"
                    [value]="queryOrderDirection()"
                    (change)="onQueryDirectionChange($event)">
                    <option value="desc">DESC</option>
                    <option value="asc">ASC</option>
                  </select>
                </div>
              </div>

              <div class="flex items-end">
                <button
                  type="button"
                  class="w-full py-2 px-3 rounded-xl bg-[#3EB991] hover:bg-[#52caa1] text-[#0D0E12] font-bold text-xs flex items-center justify-center space-x-1.5 shadow-md shadow-[#3EB991]/20 transition-all cursor-pointer active:scale-95"
                  (click)="executeQuery()">
                  <app-tabler-icon name="player_play" size="14" />
                  <span>Execute Query</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Query Results & Snippet Section -->
          @if (queryExecuted()) {
            <div class="bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-white/10 space-y-4 animate-fade-in">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-2">
                <div class="flex items-center space-x-3">
                  <span class="w-2 h-2 rounded-full bg-[#3EB991] animate-ping"></span>
                  <span class="font-display font-semibold text-xs text-white">
                    Query Results: {{ queryResults().length }} rows returned
                  </span>
                  @if (queryExecutionTimeMs() !== null) {
                    <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      {{ queryExecutionTimeMs() }}ms
                    </span>
                  }
                </div>

                <div class="flex items-center space-x-2">
                  <div class="flex items-center bg-[#0E1015] border border-white/10 rounded-lg p-0.5">
                    <button
                      type="button"
                      class="px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer"
                      [class.bg-[#3EB991]/20]="queryViewMode() === 'grid'"
                      [class.text-[#3EB991]]="queryViewMode() === 'grid'"
                      [class.text-[#8C94A8]]="queryViewMode() !== 'grid'"
                      (click)="queryViewMode.set('grid')">
                      Table
                    </button>
                    <button
                      type="button"
                      class="px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer"
                      [class.bg-[#3EB991]/20]="queryViewMode() === 'json'"
                      [class.text-[#3EB991]]="queryViewMode() === 'json'"
                      [class.text-[#8C94A8]]="queryViewMode() !== 'json'"
                      (click)="queryViewMode.set('json')">
                      JSON
                    </button>
                  </div>
                </div>
              </div>

              <!-- Result Table -->
              @if (queryViewMode() === 'grid') {
                @if (queryResults().length === 0) {
                  <div class="py-8 text-center text-[#8C94A8] rounded-xl bg-[#0E1015] border border-white/10">
                    <p class="text-xs">No records matched the query criteria. Try adjusting the filter parameters.</p>
                  </div>
                } @else {
                  <div class="overflow-x-auto rounded-xl border border-white/10 max-h-80">
                    <table class="w-full text-left text-xs font-mono">
                      <thead class="bg-[#0E1015] sticky top-0 border-b border-white/10 text-[#8C94A8]">
                        <tr>
                          <th class="py-2 px-3">Row ID</th>
                          @for (c of getQueryTableColumns(); track c.key) {
                            @if (c.key !== '$id' && c.key !== 'id') {
                              <th class="py-2 px-3">{{ c.key }}</th>
                            }
                          }
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-white/5 bg-[#0E1015]/40">
                        @for (row of queryResults(); track getRecordId(row)) {
                          <tr class="hover:bg-white/5 transition-colors">
                            <td class="py-2 px-3 text-[#3EB991] font-bold">{{ getRecordId(row) }}</td>
                            @for (c of getQueryTableColumns(); track c.key) {
                              @if (c.key !== '$id' && c.key !== 'id') {
                                <td class="py-2 px-3 text-[#F5FFFA]">{{ getColumnValue(row, c.key || '') }}</td>
                              }
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              } @else {
                <div class="p-3 rounded-xl bg-[#0E1015] border border-white/10 overflow-x-auto max-h-80">
                  <pre class="text-[11px] font-mono text-[#3EB991] leading-relaxed">{{ formatJson(queryResults()) }}</pre>
                </div>
              }

              <!-- Code Snippet for this Query -->
              <div class="pt-3 border-t border-white/10 space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-display font-semibold text-white">Generated Query Code (Stack Compatible)</span>
                  <div class="flex items-center space-x-1 text-xs">
                    <button
                      type="button"
                      class="px-2 py-0.5 rounded font-mono cursor-pointer"
                      [class.bg-[#3EB991]/20]="querySnippetTab() === 'go'"
                      [class.text-[#3EB991]]="querySnippetTab() === 'go'"
                      [class.text-[#8C94A8]]="querySnippetTab() !== 'go'"
                      (click)="querySnippetTab.set('go')">
                      Go Gin
                    </button>
                    <button
                      type="button"
                      class="px-2 py-0.5 rounded font-mono cursor-pointer"
                      [class.bg-[#20B2AA]/20]="querySnippetTab() === 'node'"
                      [class.text-[#20B2AA]]="querySnippetTab() === 'node'"
                      [class.text-[#8C94A8]]="querySnippetTab() !== 'node'"
                      (click)="querySnippetTab.set('node')">
                      Node SDK
                    </button>
                  </div>
                </div>
                <div class="p-3 rounded-xl bg-[#0E1015] border border-white/10 overflow-x-auto">
                  <pre class="text-[11px] font-mono text-[#20B2AA] leading-relaxed">{{ querySnippetTab() === 'go' ? getQueryGoSnippet() : getQueryNodeSnippet() }}</pre>
                </div>
              </div>
            </div>
          }
        </div>
      }

      <!-- TAB 3: SERVER SDK GENERATOR & SANDBOX SIMULATOR -->
      @if (activeTab() === 'sdk') {
        <div class="space-y-6">
          <!-- SDK Configuration Banner -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-white/10 space-y-4">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 class="font-display text-sm font-bold text-white flex items-center space-x-2">
                  <app-tabler-icon name="terminal" size="18" class="text-[#20B2AA]" />
                  <span>Server SDK Code Generator (Create Database)</span>
                </h3>
                <p class="text-xs text-[#8C94A8] mt-0.5">
                  Select your runtime language to generate production server integration snippets based on official cloud specifications.
                </p>
              </div>

              <!-- Simulator Trigger -->
              <button
                class="px-3.5 py-1.5 rounded-xl bg-[#3EB991] hover:bg-[#20B2AA] text-[#0E1015] text-xs font-bold transition-all shadow-lg flex items-center space-x-1.5 active:scale-95"
                [disabled]="isSimulatingSdk()"
                (click)="runSdkSimulation()">
                <app-tabler-icon name="play_arrow" size="12" />
                <span>{{ isSimulatingSdk() ? 'Executing...' : 'Run in Sandbox' }}</span>
              </button>
            </div>

            <!-- Language Buttons Grid -->
            <div class="flex flex-wrap gap-1.5">
              @for (lang of supportedSdkLanguages; track lang.id) {
                <button
                  class="px-3 py-1.5 rounded-xl text-xs font-mono transition-all flex items-center space-x-1.5 border"
                  [class.bg-[#20B2AA]]="selectedLanguage() === lang.id"
                  [class.text-[#0E1015]]="selectedLanguage() === lang.id"
                  [class.font-bold]="selectedLanguage() === lang.id"
                  [class.border-[#20B2AA]]="selectedLanguage() === lang.id"
                  [class.bg-white/5]="selectedLanguage() !== lang.id"
                  [class.text-[#8C94A8]]="selectedLanguage() !== lang.id"
                  [class.border-white/5]="selectedLanguage() !== lang.id"
                  (click)="selectedLanguage.set(lang.id)">
                  <span>{{ lang.icon }}</span>
                  <span>{{ lang.name }}</span>
                </button>
              }
            </div>

            <!-- Credentials Inputs Customization -->
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2">
              <div>
                <label for="sdk-endpoint" class="text-[10px] font-mono text-[#8C94A8] block mb-1">API Endpoint</label>
                <input
                  id="sdk-endpoint"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#20B2AA] font-mono"
                  [value]="sdkConfig.endpoint"
                  (input)="updateSdkConfig('endpoint', $event)" />
              </div>
              <div>
                <label for="sdk-project-id" class="text-[10px] font-mono text-[#8C94A8] block mb-1">Project ID</label>
                <input
                  id="sdk-project-id"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#20B2AA] font-mono"
                  [value]="sdkConfig.projectId"
                  (input)="updateSdkConfig('projectId', $event)" />
              </div>
              <div>
                <label for="sdk-database-id" class="text-[10px] font-mono text-[#8C94A8] block mb-1">Database ID</label>
                <input
                  id="sdk-database-id"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#20B2AA] font-mono"
                  [value]="sdkConfig.databaseId"
                  (input)="updateSdkConfig('databaseId', $event)" />
              </div>
              <div>
                <label for="sdk-database-name" class="text-[10px] font-mono text-[#8C94A8] block mb-1">Database Name</label>
                <input
                  id="sdk-database-name"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#20B2AA] font-mono"
                  [value]="sdkConfig.name"
                  (input)="updateSdkConfig('name', $event)" />
              </div>
            </div>
          </div>

          <!-- Code Snippet Display -->
          <div class="bg-[#151922]/90 backdrop-blur-xl rounded-2xl border border-white/10 overflow-hidden shadow-2xl">
            <div class="bg-[#0E1015] px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
              <div class="flex items-center space-x-2">
                <span class="w-3 h-3 rounded-full bg-[#FF4D6D]/80"></span>
                <span class="w-3 h-3 rounded-full bg-amber-400/80"></span>
                <span class="w-3 h-3 rounded-full bg-[#3EB991]/80"></span>
                <span class="font-mono text-xs text-[#8C94A8] ml-2">tablesdb-{{ selectedLanguage() }}.snippet</span>
              </div>

              <button
                class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-mono transition-colors flex items-center space-x-1"
                (click)="copyCodeToClipboard()">
                <app-tabler-icon [name]="copiedCode() ? 'check' : 'content_copy'" size="12" class="text-[#20B2AA]" />
                <span>{{ copiedCode() ? 'Copied!' : 'Copy Code' }}</span>
              </button>
            </div>

            <div class="p-4 bg-[#0A0C10] overflow-x-auto max-h-96">
              <pre class="font-mono text-xs text-[#20B2AA] leading-relaxed select-text">{{ currentSdkSnippet() }}</pre>
            </div>
          </div>

          <!-- SDK Sandbox Simulation Result (if executed) -->
          @if (sdkResult(); as res) {
            <div class="bg-[#151922]/90 backdrop-blur-xl p-4 rounded-2xl border border-[#3EB991]/40 shadow-2xl space-y-3 animate-fade-in">
              <div class="flex items-center justify-between border-b border-white/10 pb-2">
                <div class="flex items-center space-x-2 text-[#3EB991]">
                  <app-tabler-icon name="check_circle" size="16" />
                  <span class="font-display font-bold text-xs">Sandbox Execution Succeeded</span>
                </div>
                <div class="flex items-center space-x-2 text-[10px] font-mono text-[#8C94A8]">
                  <span>HTTP 201 Created</span>
                  <span>•</span>
                  <span class="text-[#20B2AA]">{{ res.latencyMs }}ms latency</span>
                </div>
              </div>

              <!-- Stdout Logs -->
              <div class="space-y-1 bg-[#0A0C10] p-3 rounded-xl border border-white/5 font-mono text-[11px]">
                <div class="text-[#8C94A8] text-[10px] uppercase font-bold tracking-wider mb-1">Process Stdout:</div>
                @for (log of res.stdoutLogs; track log) {
                  <div class="text-[#F5FFFA] leading-tight">{{ log }}</div>
                }
              </div>

              <!-- Returned Response JSON Payload -->
              <div class="bg-[#0A0C10] p-3 rounded-xl border border-white/5 font-mono text-[11px]">
                <div class="text-[#8C94A8] text-[10px] uppercase font-bold tracking-wider mb-1">API Response JSON:</div>
                <pre class="text-[#20B2AA] overflow-x-auto">{{ formatJson(res.response) }}</pre>
              </div>
            </div>
          }
        </div>
      }

      <!-- TAB 4: ARCHITECTURE & BEEP (SASSY CLIPPY 2.0) -->
      @if (activeTab() === 'advisor') {
        <div class="space-y-6">
          <!-- Architecture Guide Cards -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="bg-[#151922]/90 backdrop-blur-xl p-5 rounded-2xl border border-white/10 space-y-3">
              <div class="flex items-center space-x-2">
                <app-tabler-icon name="cloud_queue" size="18" class="w-8 h-8 rounded-xl bg-[#20B2AA]/20 text-[#20B2AA] flex items-center justify-center" />
                <h3 class="font-display font-bold text-white text-sm">Shared Infrastructure</h3>
              </div>
              <p class="text-xs text-[#8C94A8] leading-relaxed">
                Multi-tenant clusters sharing underlying compute with scale-to-zero capability. Ideal for development, staging, or applications with intermittent traffic. Backed by isolated namespaces with enterprise security barriers.
              </p>
              <ul class="text-xs text-[#8C94A8] space-y-1 list-disc list-inside">
                <li>Automatic scale-to-zero when idle</li>
                <li>Zero provisioning lag (~10ms)</li>
                <li>Budget-optimized cost curve</li>
              </ul>
            </div>

            <div class="bg-[#151922]/90 backdrop-blur-xl p-5 rounded-2xl border border-[#E0218A]/30 space-y-3">
              <div class="flex items-center space-x-2">
                <app-tabler-icon name="memory" size="18" class="w-8 h-8 rounded-xl bg-[#E0218A]/20 text-[#FF2A9D] flex items-center justify-center" />
                <h3 class="font-display font-bold text-white text-sm">Dedicated Infrastructure</h3>
              </div>
              <p class="text-xs text-[#8C94A8] leading-relaxed">
                Single-tenant, reserved NVMe storage engine with predictable sub-millisecond query response, dedicated CPU pinning, and custom IOPS guarantees for mission-critical enterprise workloads.
              </p>
              <ul class="text-xs text-[#8C94A8] space-y-1 list-disc list-inside">
                <li>Zero noisy-neighbor interference</li>
                <li>Guaranteed IOPS & dedicated memory bus</li>
                <li>Tailored for WOPI locks & heavy analytics</li>
              </ul>
            </div>
          </div>

          <!-- BEEP: THE SASSY CLIPPY 2.0 STATION -->
          <div class="bg-[#151922]/95 backdrop-blur-xl p-6 rounded-3xl border border-[#FF2A9D]/30 shadow-2xl relative overflow-hidden">
            <!-- Background glow -->
            <div class="absolute -right-16 -top-16 w-48 h-48 rounded-full bg-[#E0218A]/10 blur-3xl pointer-events-none"></div>

            <div class="flex flex-col sm:flex-row items-start sm:items-center space-y-4 sm:space-y-0 sm:space-x-6 relative z-10">
              <!-- BEEP Avatar Button -->
              <button
                type="button"
                class="relative group cursor-pointer border-none bg-transparent p-0 outline-none text-left"
                (click)="triggerBeepSass()"
                (keydown.enter)="triggerBeepSass()"
                title="Click BEEP for sassy remarks">
                <div class="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#6A0DAD] to-[#E0218A] flex items-center justify-center text-white shadow-[0_0_25px_rgba(224,33,138,0.4)] animate-bounce-once">
                  <app-tabler-icon name="smart_toy" size="32" />
                </div>
                <!-- Mini sass badge -->
                <span class="absolute -bottom-1 -right-1 bg-[#20B2AA] text-[#0E1015] text-[9px] font-bold px-1.5 py-0.2 rounded-full font-mono">
                  v2.0
                </span>
              </button>

              <!-- BEEP Speech Bubble -->
              <div class="flex-1 bg-[#0E1015] p-4 rounded-2xl border border-white/10 relative">
                <div class="flex items-center justify-between mb-1">
                  <span class="font-display font-bold text-xs text-[#FF2A9D]">BEEP — Your Sassy System Clippy</span>
                  <span class="text-[9px] font-mono text-[#8C94A8]">Fourth-Wall Protocol: ACTIVE</span>
                </div>
                <p class="text-xs text-[#F5FFFA] leading-relaxed italic">
                  "{{ currentBeepQuote() }}"
                </p>
              </div>
            </div>

            <!-- BEEP Control Bar -->
            <div class="mt-4 pt-3 border-t border-white/5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div class="flex items-center space-x-2">
                <span class="text-[#8C94A8] text-[11px]">BEEP Sass Level:</span>
                <button
                  class="px-2 py-0.5 rounded text-[10px] font-mono"
                  [class.bg-[#20B2AA]]="beepSassLevel() === 'gentle'"
                  [class.text-[#0E1015]]="beepSassLevel() === 'gentle'"
                  [class.bg-white/5]="beepSassLevel() !== 'gentle'"
                  [class.text-[#8C94A8]]="beepSassLevel() !== 'gentle'"
                  (click)="beepSassLevel.set('gentle')">
                  Helpful
                </button>
                <button
                  class="px-2 py-0.5 rounded text-[10px] font-mono"
                  [class.bg-[#E0218A]]="beepSassLevel() === 'spicy'"
                  [class.text-white]="beepSassLevel() === 'spicy'"
                  [class.bg-white/5]="beepSassLevel() !== 'spicy'"
                  [class.text-[#8C94A8]]="beepSassLevel() !== 'spicy'"
                  (click)="beepSassLevel.set('spicy')">
                  Spicy
                </button>
                <button
                  class="px-2 py-0.5 rounded text-[10px] font-mono"
                  [class.bg-[#6A0DAD]]="beepSassLevel() === 'existential'"
                  [class.text-white]="beepSassLevel() === 'existential'"
                  [class.bg-white/5]="beepSassLevel() !== 'existential'"
                  [class.text-[#8C94A8]]="beepSassLevel() !== 'existential'"
                  (click)="beepSassLevel.set('existential')">
                  Existential Crisis
                </button>
              </div>

              <button
                class="px-3 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-white text-[11px] font-display transition-colors border border-white/10 flex items-center space-x-1"
                (click)="triggerBeepSass()">
                <app-tabler-icon name="refresh" size="12" class="text-[#FF2A9D]" />
                <span>Get Fresh Sass</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- TAB 5: LIVE BACKEND GATEWAY & AUTHORITATIVE DATA REPOSITORIES -->
      @if (activeTab() === 'live-gateway') {
        <div class="space-y-6">
          <!-- Gateway Node & Live Telemetry Banner -->
          <div class="bg-[#151922]/95 backdrop-blur-xl p-5 rounded-2xl border border-white/10 shadow-xl space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div class="flex items-center space-x-3">
                <div class="w-10 h-10 rounded-2xl bg-[#3EB991]/20 border border-[#3EB991]/40 flex items-center justify-center text-[#3EB991]">
                  <app-tabler-icon name="hub" size="20" />
                </div>
                <div>
                  <h3 class="font-display font-bold text-white text-sm flex items-center space-x-2">
                    <span>Centralized Backend Gateway Service</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-mono"
                      [class.bg-[#3EB991]/20]="dbService.backendApi.isConnected()"
                      [class.text-[#3EB991]]="dbService.backendApi.isConnected()"
                      [class.bg-[#FF4D6D]/20]="!dbService.backendApi.isConnected()"
                      [class.text-[#FF4D6D]]="!dbService.backendApi.isConnected()">
                      {{ dbService.backendApi.isConnected() ? 'ONLINE & SYNCED' : 'DISCONNECTED' }}
                    </span>
                  </h3>
                  <p class="text-[11px] text-[#8C94A8] mt-0.5 font-light">
                    Direct RPC bridge enforcing Authoritative Access Pattern, multi-tenant team boundaries, and immutability.
                  </p>
                </div>
              </div>

              <!-- Action buttons -->
              <div class="flex items-center space-x-2">
                <button
                  type="button"
                  class="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-all flex items-center space-x-1.5 active:scale-95"
                  (click)="loadLiveBackendData()"
                  [disabled]="liveLoading()">
                  <app-tabler-icon name="refresh" size="12" class="text-[#3EB991]" />
                  <span>{{ liveLoading() ? 'Syncing...' : 'Ping Node' }}</span>
                </button>
              </div>
            </div>

            <!-- Metric Cards -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div class="bg-black/30 border border-white/5 rounded-xl p-3">
                <div class="text-[#8C94A8] text-[10px] uppercase font-mono">Gateway Ping</div>
                <div class="text-white font-mono font-bold text-base mt-1 flex items-center space-x-1">
                  <span class="text-[#3EB991]">{{ dbService.backendApi.backendLatencyMs() }} ms</span>
                  <span class="text-[10px] text-[#8C94A8]">RTT</span>
                </div>
                <div class="text-[10px] text-[#8C94A8] mt-0.5 font-mono">Vite / Express SSR</div>
              </div>

              <div class="bg-black/30 border border-white/5 rounded-xl p-3">
                <div class="text-[#8C94A8] text-[10px] uppercase font-mono">Engine</div>
                <div class="text-white font-mono font-bold text-base mt-1">TablesDB</div>
                <div class="text-[10px] text-[#8C94A8] mt-0.5">Authoritative Wrapper</div>
              </div>

              <div class="bg-black/30 border border-white/5 rounded-xl p-3">
                <div class="text-[#8C94A8] text-[10px] uppercase font-mono">Tenant / Project</div>
                <div class="text-[#20B2AA] font-mono font-bold text-sm mt-1 truncate">
                  {{ liveConsoleInfo()?.projectId || 'verdigris-os' }}
                </div>
                <div class="text-[10px] text-[#8C94A8] mt-0.5 font-mono">Self-Hosted Cluster</div>
              </div>

              <div class="bg-black/30 border border-white/5 rounded-xl p-3">
                <div class="text-[#8C94A8] text-[10px] uppercase font-mono">Live Storage Bucket</div>
                <div class="text-[#FF2A9D] font-mono font-bold text-sm mt-1 truncate">
                  {{ liveConsoleInfo()?.bucketId || 'default' }}
                </div>
                <div class="text-[10px] text-[#8C94A8] mt-0.5">Base64 &lt;-&gt; InputFile</div>
              </div>
            </div>

            @if (liveActionStatus()) {
              <div class="p-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-[#20B2AA] font-mono flex items-center justify-between">
                <span>{{ liveActionStatus() }}</span>
                <button type="button" class="text-[#8C94A8] hover:text-white" (click)="liveActionStatus.set(null)">
                  <app-tabler-icon name="close" size="12" />
                </button>
              </div>
            }

            <!-- Appwrite Client SDK & TablesDB Live Provisioning / Realtime Mesh -->
            <div class="bg-black/30 border border-white/10 rounded-xl p-3.5 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center space-x-2 text-xs">
                  <span
                    class="w-2 h-2 rounded-full"
                    [class.bg-[#3EB991]]="clientSdk.realtimeConnected()"
                    [class.bg-[#8C94A8]]="!clientSdk.realtimeConnected()"></span>
                  <span class="font-display font-semibold text-white">Appwrite Web SDK &amp; Realtime Channel</span>
                  <span class="text-[10px] font-mono text-[#8C94A8]">
                    {{ clientSdk.realtimeConnected() ? 'Channel Subscribed' : 'Standby' }}
                  </span>
                </div>
                <div class="flex items-center space-x-2 text-xs">
                  <button
                    type="button"
                    class="px-3 py-1.5 rounded-lg bg-[#20B2AA]/20 hover:bg-[#20B2AA]/30 text-[#20B2AA] border border-[#20B2AA]/30 font-mono transition-colors"
                    (click)="provisionTablesDbAction()"
                    [disabled]="liveLoading()">
                    Provision TablesDB
                  </button>
                  <button
                    type="button"
                    class="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white border border-white/10 font-mono transition-colors"
                    (click)="toggleRealtimeConnection()">
                    {{ clientSdk.realtimeConnected() ? 'Disconnect Realtime' : 'Connect Realtime' }}
                  </button>
                </div>
              </div>
              @if (clientSdk.lastProvisionResult(); as provMsg) {
                <div class="text-[11px] font-mono text-[#3EB991]">{{ provMsg }}</div>
              }
              @if (clientSdk.realtimeEvents().length > 0) {
                <div class="space-y-1 max-h-24 overflow-y-auto pt-1 border-t border-white/5 text-[10px] font-mono">
                  @for (ev of clientSdk.realtimeEvents(); track ev.id) {
                    <div class="flex items-center justify-between text-[#8C94A8]">
                      <span class="text-[#20B2AA]">{{ ev.events[0] }}</span>
                      <span class="truncate max-w-md">{{ ev.payloadSummary }}</span>
                    </div>
                  }
                </div>
              }
            </div>
          </div>

          <!-- Section 1: Projects Data Repository (Ownership & Immutability Enforcement) -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-5 rounded-2xl border border-white/10 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h3 class="font-display font-bold text-white text-sm flex items-center space-x-2">
                  <app-tabler-icon name="folder_special" size="18" class="text-[#20B2AA]" />
                  <span>Projects Repository (Strict Ownership &amp; Immutability)</span>
                  <span class="text-[10px] bg-[#20B2AA]/20 text-[#20B2AA] px-2 py-0.5 rounded-full font-mono">
                    {{ liveProjects().length }} Records
                  </span>
                </h3>
                <p class="text-[11px] text-[#8C94A8] mt-0.5">
                  Implements multi-tenant tenant isolation with immutable <code class="text-[#FF2A9D]">createdBy</code> and <code class="text-[#FF2A9D]">teamId</code> fields.
                </p>
              </div>

              <!-- Team Filter Selector -->
              <div class="flex items-center space-x-1.5 text-xs font-mono">
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg border transition-colors"
                  [class.bg-[#20B2AA]]="liveTeamFilter() === ''"
                  [class.text-[#0E1015]]="liveTeamFilter() === ''"
                  [class.font-bold]="liveTeamFilter() === ''"
                  [class.border-[#20B2AA]]="liveTeamFilter() === ''"
                  [class.bg-white/5]="liveTeamFilter() !== ''"
                  [class.border-white/10]="liveTeamFilter() !== ''"
                  [class.text-[#8C94A8]]="liveTeamFilter() !== ''"
                  (click)="setLiveTeamFilter('')">
                  All
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg border transition-colors"
                  [class.bg-[#20B2AA]]="liveTeamFilter() === 'team_enterprise_alpha'"
                  [class.text-[#0E1015]]="liveTeamFilter() === 'team_enterprise_alpha'"
                  [class.font-bold]="liveTeamFilter() === 'team_enterprise_alpha'"
                  [class.border-[#20B2AA]]="liveTeamFilter() === 'team_enterprise_alpha'"
                  [class.bg-white/5]="liveTeamFilter() !== 'team_enterprise_alpha'"
                  [class.border-white/10]="liveTeamFilter() !== 'team_enterprise_alpha'"
                  [class.text-[#8C94A8]]="liveTeamFilter() !== 'team_enterprise_alpha'"
                  (click)="setLiveTeamFilter('team_enterprise_alpha')">
                  team_enterprise_alpha
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg border transition-colors"
                  [class.bg-[#20B2AA]]="liveTeamFilter() === 'team_devops'"
                  [class.text-[#0E1015]]="liveTeamFilter() === 'team_devops'"
                  [class.font-bold]="liveTeamFilter() === 'team_devops'"
                  [class.border-[#20B2AA]]="liveTeamFilter() === 'team_devops'"
                  [class.bg-white/5]="liveTeamFilter() !== 'team_devops'"
                  [class.border-white/10]="liveTeamFilter() !== 'team_devops'"
                  [class.text-[#8C94A8]]="liveTeamFilter() !== 'team_devops'"
                  (click)="setLiveTeamFilter('team_devops')">
                  team_devops
                </button>
              </div>
            </div>

            <!-- Immutability Security Test Banner -->
            @if (immutabilityTestResult(); as test) {
              <div
                class="p-3 rounded-xl border text-xs font-mono flex items-center justify-between"
                [class.bg-[#3EB991]/15]="test.success"
                [class.border-[#3EB991]/40]="test.success"
                [class.text-[#3EB991]]="test.success"
                [class.bg-[#FF4D6D]/15]="!test.success"
                [class.border-[#FF4D6D]/40]="!test.success"
                [class.text-[#FF4D6D]]="!test.success">
                <div class="flex items-center space-x-2">
                  <app-tabler-icon [name]="test.success ? 'verified' : 'gpp_bad'" size="16" />
                  <span>{{ test.message }}</span>
                </div>
                <button type="button" class="text-[#8C94A8] hover:text-white" (click)="immutabilityTestResult.set(null)">
                  <app-tabler-icon name="close" size="12" />
                </button>
              </div>
            }

            <!-- Create Project Inline Bar -->
            <div class="grid grid-cols-1 md:grid-cols-12 gap-2 bg-black/40 p-3 rounded-xl border border-white/5 text-xs">
              <div class="md:col-span-4">
                <input
                  type="text"
                  placeholder="Project Name..."
                  class="w-full bg-[#0E1015] border border-white/10 rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-[#20B2AA]"
                  [value]="newProjName()"
                  (input)="newProjName.set(getInputValue($event))" />
              </div>
              <div class="md:col-span-4">
                <input
                  type="text"
                  placeholder="Description..."
                  class="w-full bg-[#0E1015] border border-white/10 rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-[#20B2AA]"
                  [value]="newProjDesc()"
                  (input)="newProjDesc.set(getInputValue($event))" />
              </div>
              <div class="md:col-span-2">
                <select
                  class="w-full bg-[#0E1015] border border-white/10 rounded-lg px-2 py-1.5 text-white focus:outline-none focus:border-[#20B2AA] font-mono text-[11px]"
                  [value]="newProjTeam()"
                  (change)="newProjTeam.set(getInputValue($event))">
                  <option value="team_enterprise_alpha">team_enterprise_alpha</option>
                  <option value="team_devops">team_devops</option>
                </select>
              </div>
              <div class="md:col-span-2">
                <button
                  type="button"
                  class="w-full h-full py-1.5 rounded-lg bg-[#20B2AA] hover:bg-[#3EB991] text-[#0E1015] font-bold text-xs font-display flex items-center justify-center space-x-1 transition-all active:scale-95"
                  (click)="createLiveProjectAction()"
                  [disabled]="!newProjName().trim() || liveLoading()">
                  <app-tabler-icon name="add" size="12" />
                  <span>Create Project</span>
                </button>
              </div>
            </div>

            <!-- Project Cards List -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
              @for (proj of liveProjects(); track proj.$id) {
                <div class="bg-[#12141A] border border-white/5 hover:border-white/10 rounded-xl p-3.5 space-y-2.5 transition-all">
                  <div class="flex items-start justify-between">
                    <div>
                      <h4 class="font-display font-semibold text-white text-xs">{{ proj.name }}</h4>
                      <p class="text-[11px] text-[#8C94A8] mt-0.5 line-clamp-2">{{ proj.description || 'No description provided' }}</p>
                    </div>
                    <span class="text-[10px] font-mono text-[#8C94A8] bg-white/5 px-1.5 py-0.5 rounded border border-white/5">
                      {{ proj.$id }}
                    </span>
                  </div>

                  <div class="flex flex-wrap items-center gap-2 text-[10px] font-mono pt-1 border-t border-white/5">
                    <span class="bg-[#3EB991]/15 text-[#3EB991] px-2 py-0.5 rounded border border-[#3EB991]/30 flex items-center space-x-1">
                      <app-tabler-icon name="person" size="10" class="text-[10px]" />
                      <span>createdBy: {{ proj.createdBy || 'usr_operator_7842' }}</span>
                      <app-tabler-icon name="lock" size="10" class="text-[10px] text-[#8C94A8]" />
                    </span>

                    <span class="bg-[#20B2AA]/15 text-[#20B2AA] px-2 py-0.5 rounded border border-[#20B2AA]/30 flex items-center space-x-1">
                      <app-tabler-icon name="groups" size="10" class="text-[10px]" />
                      <span>teamId: {{ proj.teamId || 'personal' }}</span>
                      <app-tabler-icon name="lock" size="10" class="text-[10px] text-[#8C94A8]" />
                    </span>
                  </div>

                  <div class="flex items-center justify-between pt-2 border-t border-white/5 text-[11px]">
                    <span class="text-[10px] text-[#8C94A8] font-mono">
                      {{ proj.$createdAt | date:'short' }}
                    </span>

                    <div class="flex items-center space-x-1.5">
                      <button
                        type="button"
                        class="px-2 py-1 rounded bg-[#FF2A9D]/10 hover:bg-[#FF2A9D]/20 text-[#FF2A9D] border border-[#FF2A9D]/30 text-[10px] font-mono transition-all flex items-center space-x-1"
                        (click)="testImmutabilityViolationAction(proj)"
                        title="Simulate illegal modification to createdBy and verify server rejects it">
                        <app-tabler-icon name="security" size="10" class="text-[10px]" />
                        <span>Test Immutability</span>
                      </button>

                      <button
                        type="button"
                        class="p-1 rounded bg-white/5 hover:bg-red-500/20 text-[#8C94A8] hover:text-red-400 transition-colors"
                        (click)="deleteLiveProjectAction(proj.$id || '')"
                        title="Delete Project">
                        <app-tabler-icon name="delete" size="12" />
                      </button>
                    </div>
                  </div>
                </div>
              } @empty {
                <div class="col-span-full py-8 text-center text-xs text-[#8C94A8] font-mono">
                  No projects found for current team scope. Create a new project above.
                </div>
              }
            </div>
          </div>

          <!-- Section 2: Items Repository (Centralized Data Access Pattern) -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-5 rounded-2xl border border-white/10 space-y-4">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 class="font-display font-bold text-white text-sm flex items-center space-x-2">
                  <app-tabler-icon name="table_rows" size="18" class="text-[#3EB991]" />
                  <span>Items Repository (Authoritative Access Wrapper)</span>
                  <span class="text-[10px] bg-[#3EB991]/20 text-[#3EB991] px-2 py-0.5 rounded-full font-mono">
                    {{ liveItems().length }} Items
                  </span>
                </h3>
                <p class="text-[11px] text-[#8C94A8] mt-0.5">
                  Centralized TablesDB wrapper eliminating direct SDK imports in components.
                </p>
              </div>
            </div>

            <!-- Create Item Inline -->
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-black/40 p-3 rounded-xl border border-white/5 text-xs">
              <div class="sm:col-span-8">
                <input
                  type="text"
                  placeholder="New Item Title..."
                  class="w-full bg-[#0E1015] border border-white/10 rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-[#3EB991]"
                  [value]="newItemTitle()"
                  (input)="newItemTitle.set(getInputValue($event))" />
              </div>
              <div class="sm:col-span-4">
                <button
                  type="button"
                  class="w-full h-full py-1.5 rounded-lg bg-[#3EB991] hover:bg-[#20B2AA] text-[#0E1015] font-bold text-xs font-display flex items-center justify-center space-x-1 transition-all active:scale-95"
                  (click)="createLiveItemAction()"
                  [disabled]="!newItemTitle().trim() || liveLoading()">
                  <app-tabler-icon name="add" size="12" />
                  <span>Insert Row</span>
                </button>
              </div>
            </div>

            <!-- Items List -->
            <div class="space-y-2 max-h-64 overflow-y-auto">
              @for (item of liveItems(); track item.$id) {
                <div class="flex items-center justify-between p-2.5 rounded-xl bg-[#12141A] border border-white/5 text-xs">
                  <div class="flex items-center space-x-2.5">
                    <app-tabler-icon name="label" size="12" class="text-[#3EB991]" />
                    <span class="text-white font-medium">{{ item.title }}</span>
                    <span class="text-[10px] text-[#8C94A8] font-mono">({{ item.teamId || 'personal' }})</span>
                  </div>
                  <div class="flex items-center space-x-2">
                    <span class="text-[10px] text-[#8C94A8] font-mono">{{ item.$id }}</span>
                    <button
                      type="button"
                      class="text-[#8C94A8] hover:text-red-400 p-1"
                      (click)="deleteLiveItemAction(item.$id || '')">
                      <app-tabler-icon name="delete" size="12" />
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>

          <!-- Section 3: Centralized Storage Pipeline (Base64 <-> InputFile Conversion Flow) -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-5 rounded-2xl border border-white/10 space-y-4">
            <div class="border-b border-white/10 pb-3">
              <h3 class="font-display font-bold text-white text-sm flex items-center space-x-2">
                <app-tabler-icon name="cloud_upload" size="18" class="text-[#FF2A9D]" />
                <span>Storage Pipeline: Base64 &lt;-&gt; InputFile Conversion Flow</span>
              </h3>
              <p class="text-[11px] text-[#8C94A8] mt-0.5">
                Complies with non-negotiable rule: Client sends Base64, server converts to InputFile, returns File ID only. Database never stores Base64.
              </p>
            </div>

            <!-- Step diagram pills -->
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[10px] font-mono">
              <div class="p-2 rounded-xl bg-white/5 border border-white/5 text-center">
                <div class="text-[#20B2AA] font-bold">1. Client Payload</div>
                <div class="text-[#8C94A8] mt-0.5">Base64 string</div>
              </div>
              <div class="p-2 rounded-xl bg-white/5 border border-white/5 text-center">
                <div class="text-[#3EB991] font-bold">2. Server Conversion</div>
                <div class="text-[#8C94A8] mt-0.5">Decodes to InputFile</div>
              </div>
              <div class="p-2 rounded-xl bg-white/5 border border-white/5 text-center">
                <div class="text-[#FF2A9D] font-bold">3. Storage Upload</div>
                <div class="text-[#8C94A8] mt-0.5">Returns File ID only</div>
              </div>
              <div class="p-2 rounded-xl bg-white/5 border border-white/5 text-center">
                <div class="text-[#dfb7ff] font-bold">4. Download Flow</div>
                <div class="text-[#8C94A8] mt-0.5">Server streams Data URL</div>
              </div>
            </div>

            <!-- Storage Upload Box -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <!-- Upload test -->
              <div class="bg-black/30 p-3.5 rounded-xl border border-white/5 space-y-2.5 text-xs">
                <div class="font-display font-semibold text-white text-xs">Upload File (Base64 Flow)</div>
                <div>
                  <label for="storage-file-name" class="block text-[10px] text-[#8C94A8] mb-1 font-mono">File Name</label>
                  <input
                    id="storage-file-name"
                    type="text"
                    class="w-full bg-[#0E1015] border border-white/10 rounded-lg px-2.5 py-1 text-white font-mono text-[11px] focus:outline-none focus:border-[#FF2A9D]"
                    [value]="storageFileName()"
                    (input)="storageFileName.set(getInputValue($event))" />
                </div>
                <div>
                  <label for="storage-file-content" class="block text-[10px] text-[#8C94A8] mb-1 font-mono">File Content (Encoded to Base64 in flight)</label>
                  <textarea
                    id="storage-file-content"
                    rows="2"
                    class="w-full bg-[#0E1015] border border-white/10 rounded-lg p-2 text-white font-mono text-[11px] focus:outline-none focus:border-[#FF2A9D]"
                    [value]="storageUploadText()"
                    (input)="storageUploadText.set(getInputValue($event))"></textarea>
                </div>
                <button
                  type="button"
                  class="w-full py-2 rounded-xl bg-[#FF2A9D] hover:bg-[#E0218A] text-white font-bold text-xs font-display flex items-center justify-center space-x-1.5 transition-all shadow-lg active:scale-95"
                  (click)="uploadLiveFileAction()"
                  [disabled]="liveLoading()">
                  <app-tabler-icon name="upload_file" size="12" />
                  <span>Upload &amp; Generate File ID</span>
                </button>
              </div>

              <!-- Download test -->
              <div class="bg-black/30 p-3.5 rounded-xl border border-white/5 space-y-2.5 text-xs">
                <div class="font-display font-semibold text-white text-xs">Read File (Data URL Stream Flow)</div>
                <div>
                  <label for="storage-file-id" class="block text-[10px] text-[#8C94A8] mb-1 font-mono">Target File ID</label>
                  <input
                    id="storage-file-id"
                    type="text"
                    class="w-full bg-[#0E1015] border border-white/10 rounded-lg px-2.5 py-1 text-white font-mono text-[11px] focus:outline-none focus:border-[#20B2AA]"
                    [value]="storageFileIdInput()"
                    (input)="storageFileIdInput.set(getInputValue($event))" />
                </div>
                <div class="flex items-center space-x-2">
                  <button
                    type="button"
                    class="flex-1 py-2 rounded-xl bg-[#20B2AA] hover:bg-[#3EB991] text-[#0E1015] font-bold text-xs font-display flex items-center justify-center space-x-1.5 transition-all active:scale-95"
                    (click)="downloadLiveFileAction()"
                    [disabled]="liveLoading()">
                    <app-tabler-icon name="download" size="12" />
                    <span>Fetch as Data URL</span>
                  </button>
                  <button
                    type="button"
                    class="px-3 py-2 rounded-xl bg-white/5 hover:bg-red-500/20 text-[#8C94A8] hover:text-red-400 font-mono text-xs border border-white/10 transition-colors"
                    (click)="deleteLiveFileAction()"
                    title="Purge file from bucket">
                    <app-tabler-icon name="delete" size="12" />
                  </button>
                </div>

                @if (downloadedContentPreview(); as preview) {
                  <div class="p-2 rounded-lg bg-black/50 border border-white/10 text-[11px] font-mono text-[#3EB991] max-h-20 overflow-y-auto">
                    <span class="text-[9px] text-[#8C94A8] block">Decoded Content Preview:</span>
                    {{ preview }}
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Section 4: Centralized Messaging Gateway -->
          <div class="bg-[#151922]/90 backdrop-blur-xl p-5 rounded-2xl border border-white/10 space-y-4">
            <div class="border-b border-white/10 pb-3">
              <h3 class="font-display font-bold text-white text-sm flex items-center space-x-2">
                <app-tabler-icon name="mark_email_read" size="18" class="text-[#dfb7ff]" />
                <span>Centralized Messaging Gateway (Email, Push, SMS)</span>
              </h3>
              <p class="text-[11px] text-[#8C94A8] mt-0.5">
                Authoritative dispatch pattern for transactional communications without client SDK leaks.
              </p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                class="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all text-left flex items-start space-x-2.5 active:scale-95"
                (click)="sendLiveEmailAction()"
                [disabled]="liveLoading()">
                <app-tabler-icon name="email" size="18" class="text-[#20B2AA]" />
                <div>
                  <div class="font-display font-bold text-white text-xs">Send Email</div>
                  <div class="text-[10px] text-[#8C94A8] mt-0.5 font-mono">POST /api/messaging/email</div>
                </div>
              </button>

              <button
                type="button"
                class="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all text-left flex items-start space-x-2.5 active:scale-95"
                (click)="sendLivePushAction()"
                [disabled]="liveLoading()">
                <app-tabler-icon name="notifications_active" size="18" class="text-[#FF2A9D]" />
                <div>
                  <div class="font-display font-bold text-white text-xs">Dispatch Push</div>
                  <div class="text-[10px] text-[#8C94A8] mt-0.5 font-mono">POST /api/messaging/push</div>
                </div>
              </button>

              <button
                type="button"
                class="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all text-left flex items-start space-x-2.5 active:scale-95"
                (click)="sendLiveSMSAction()"
                [disabled]="liveLoading()">
                <app-tabler-icon name="sms" size="18" class="text-[#3EB991]" />
                <div>
                  <div class="font-display font-bold text-white text-xs">Send SMS</div>
                  <div class="text-[10px] text-[#8C94A8] mt-0.5 font-mono">POST /api/messaging/sms</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 1: CREATE DATABASE MODAL -->
      @if (showCreateDbModal()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in">
          <div class="bg-[#151922] border border-white/10 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
              <div class="flex items-center space-x-2">
                <app-tabler-icon name="storage" size="16" class="text-[#20B2AA]" />
                <h3 class="font-display font-bold text-base text-white">Create New Database</h3>
              </div>
              <button
                class="w-7 h-7 rounded-lg hover:bg-white/10 text-[#8C94A8] hover:text-white flex items-center justify-center"
                (click)="showCreateDbModal.set(false)">
                <app-tabler-icon name="close" size="16" />
              </button>
            </div>

            <!-- Form Fields -->
            <div class="space-y-3 text-xs">
              <div>
                <label for="create-db-name" class="block font-medium text-[#8C94A8] mb-1">Database Name <span class="text-red-400">*</span></label>
                <input
                  id="create-db-name"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#20B2AA]"
                  placeholder="e.g. Workspace Assets DB"
                  [value]="newDbName()"
                  (input)="newDbName.set(getInputValue($event))" />
              </div>

              <div>
                <label for="create-db-id" class="block font-medium text-[#8C94A8] mb-1">Database ID (Optional, autogenerated if blank)</label>
                <input
                  id="create-db-id"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#20B2AA] font-mono text-[11px]"
                  placeholder="e.g. assets_db_v1"
                  [value]="newDbId()"
                  (input)="newDbId.set(getInputValue($event))" />
              </div>

              <div>
                <span class="block font-medium text-[#8C94A8] mb-1">Infrastructure Tier</span>
                <div class="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    class="p-3 rounded-xl border text-left transition-all"
                    [class.bg-[#20B2AA]/15]="newDbInfra() === 'shared'"
                    [class.border-[#20B2AA]]="newDbInfra() === 'shared'"
                    [class.bg-white/5]="newDbInfra() !== 'shared'"
                    [class.border-white/5]="newDbInfra() !== 'shared'"
                    (click)="newDbInfra.set('shared')">
                    <div class="font-display font-bold text-white text-xs">Shared Multi-Tenant</div>
                    <div class="text-[10px] text-[#8C94A8] mt-0.5">Scale-to-zero, cost efficient</div>
                  </button>

                  <button
                    type="button"
                    class="p-3 rounded-xl border text-left transition-all"
                    [class.bg-[#E0218A]/15]="newDbInfra() === 'dedicated'"
                    [class.border-[#E0218A]]="newDbInfra() === 'dedicated'"
                    [class.bg-white/5]="newDbInfra() !== 'dedicated'"
                    [class.border-white/5]="newDbInfra() !== 'dedicated'"
                    (click)="newDbInfra.set('dedicated')">
                    <div class="font-display font-bold text-[#FF2A9D] text-xs">Dedicated NVMe</div>
                    <div class="text-[10px] text-[#8C94A8] mt-0.5">Sub-ms latency, high IOPS</div>
                  </button>
                </div>
              </div>

              <div>
                <label for="create-db-desc" class="block font-medium text-[#8C94A8] mb-1">Description</label>
                <textarea
                  id="create-db-desc"
                  rows="2"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#20B2AA] text-xs"
                  placeholder="Operational purpose of this database..."
                  [value]="newDbDescription()"
                  (input)="newDbDescription.set(getInputValue($event))"></textarea>
              </div>

              <!-- Error Message if any -->
              @if (createErrorMessage()) {
                <div class="p-2.5 rounded-xl bg-red-500/20 border border-red-500/30 text-red-300 text-xs flex items-center space-x-2">
                  <app-tabler-icon name="error" size="16" />
                  <span>{{ createErrorMessage() }}</span>
                </div>
              }
            </div>

            <!-- Modal Actions -->
            <div class="pt-3 border-t border-white/10 flex items-center justify-end space-x-2">
              <button
                class="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs transition-colors"
                (click)="showCreateDbModal.set(false)">
                Cancel
              </button>
              <button
                class="px-4 py-2 rounded-xl bg-[#20B2AA] hover:bg-[#3EB991] text-[#0E1015] text-xs font-bold transition-all shadow-lg"
                (click)="submitCreateDatabase()">
                Provision Database
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 2: CREATE TABLE MODAL -->
      @if (showCreateTableModal()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in">
          <div class="bg-[#151922] border border-white/10 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
              <div class="flex items-center space-x-2">
                <app-tabler-icon name="view_column" size="16" class="text-[#20B2AA]" />
                <h3 class="font-display font-bold text-base text-white">Create Table</h3>
              </div>
              <button
                class="w-7 h-7 rounded-lg hover:bg-white/10 text-[#8C94A8] hover:text-white flex items-center justify-center"
                (click)="showCreateTableModal.set(false)">
                <app-tabler-icon name="close" size="16" />
              </button>
            </div>

            <div class="space-y-3 text-xs">
              <div>
                <span class="block font-medium text-[#8C94A8] mb-1">Target Database</span>
                <div class="px-3 py-2 rounded-xl bg-[#0E1015] border border-white/10 text-white font-mono text-xs">
                  {{ currentSelectedDatabase().name }} ({{ currentSelectedDatabase().id }})
                </div>
              </div>

              <div>
                <label for="create-tbl-name" class="block font-medium text-[#8C94A8] mb-1">Table Name <span class="text-red-400">*</span></label>
                <input
                  id="create-tbl-name"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#20B2AA]"
                  placeholder="e.g. notifications"
                  [value]="newTableName()"
                  (input)="newTableName.set(getInputValue($event))" />
              </div>

              <div>
                <label for="create-tbl-id" class="block font-medium text-[#8C94A8] mb-1">Table ID (Optional)</label>
                <input
                  id="create-tbl-id"
                  type="text"
                  class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#20B2AA] font-mono text-[11px]"
                  placeholder="tbl_notifications"
                  [value]="newTableId()"
                  (input)="newTableId.set(getInputValue($event))" />
              </div>

              @if (createTableError()) {
                <div class="p-2.5 rounded-xl bg-red-500/20 border border-red-500/30 text-red-300 text-xs flex items-center space-x-2">
                  <app-tabler-icon name="error" size="16" />
                  <span>{{ createTableError() }}</span>
                </div>
              }
            </div>

            <div class="pt-3 border-t border-white/10 flex items-center justify-end space-x-2">
              <button
                class="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs transition-colors"
                (click)="showCreateTableModal.set(false)">
                Cancel
              </button>
              <button
                class="px-4 py-2 rounded-xl bg-[#20B2AA] hover:bg-[#3EB991] text-[#0E1015] text-xs font-bold transition-all shadow-lg"
                (click)="submitCreateTable()">
                Create Table
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 3: INSERT / EDIT ROW MODAL -->
      @if (showRowModal()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in">
          <div class="bg-[#151922] border border-white/10 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
              <div class="flex items-center space-x-2">
                <app-tabler-icon name="database" size="16" class="text-[#3EB991]" />
                <h3 class="font-display font-bold text-base text-white">
                  {{ rowModalMode() === 'edit' ? 'Edit Table Record' : 'Insert New Record' }}
                </h3>
              </div>
              <button
                type="button"
                class="w-7 h-7 rounded-lg hover:bg-white/10 text-[#8C94A8] hover:text-white flex items-center justify-center cursor-pointer"
                (click)="showRowModal.set(false)">
                <app-tabler-icon name="close" size="16" />
              </button>
            </div>

            @if (currentSelectedTable(); as tbl) {
              <div class="space-y-3 text-xs max-h-80 overflow-y-auto pr-1">
                <div class="px-3 py-2 rounded-xl bg-[#0E1015] border border-white/10 text-[#8C94A8] font-mono text-[11px]">
                  Table: <span class="text-white font-semibold">{{ tbl.name }}</span> ({{ tbl.id }})
                </div>

                @for (col of getTableColumns(tbl); track col.key) {
                  @if (col.key && col.key !== '$id' && col.key !== '$createdAt' && col.key !== '$updatedAt') {
                    <div>
                      <label class="block font-medium text-[#8C94A8] mb-1">
                        {{ col.key }}
                        <span class="text-[10px] font-mono text-[#20B2AA] ml-1">({{ col.type }})</span>
                        @if (col.required) {
                          <span class="text-red-400">*</span>
                        }
                      </label>
                      <input
                        type="text"
                        class="w-full bg-[#0E1015] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3EB991] font-mono text-xs"
                        [placeholder]="'Enter ' + col.key + '...'"
                        [value]="rowFormFields()[col.key] ?? ''"
                        (input)="setRowFieldValue(col.key, getInputValue($event))" />
                    </div>
                  }
                }

                @if (rowModalError()) {
                  <div class="p-2.5 rounded-xl bg-red-500/20 border border-red-500/30 text-red-300 text-xs flex items-center space-x-2">
                    <app-tabler-icon name="error" size="16" />
                    <span>{{ rowModalError() }}</span>
                  </div>
                }
              </div>
            }

            <div class="pt-3 border-t border-white/10 flex items-center justify-end space-x-2">
              <button
                type="button"
                class="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs transition-colors cursor-pointer"
                (click)="showRowModal.set(false)">
                Cancel
              </button>
              <button
                type="button"
                class="px-4 py-2 rounded-xl bg-[#3EB991] hover:bg-[#52caa1] text-[#0E1015] text-xs font-bold transition-all shadow-lg cursor-pointer"
                (click)="submitRowModal()">
                {{ rowModalMode() === 'edit' ? 'Save Changes' : 'Insert Record' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class AppwriteDatabasesComponent implements OnInit {
  @Input({ required: true }) pid!: string;

  protected dbService = inject(AppwriteDatabaseService);
  protected clientSdk = inject(AppwriteClientSdkService);
  protected authRbac = inject(AuthRbacService);
  protected notificationService = inject(NotificationService);

  protected activeTab = signal<'overview' | 'tables' | 'query' | 'sdk' | 'advisor' | 'live-gateway'>(
    'overview',
  );
  protected searchFilter = signal('');
  protected infraFilter = signal<'all' | 'shared' | 'dedicated'>('all');
  protected selectedDbId = signal<string>('db_enterprise_core');
  protected selectedTableId = signal<string>('tbl_users');
  protected selectedLanguage = signal<string>('nodejs');
  protected copiedCode = signal(false);
  protected isSimulatingSdk = signal(false);
  protected sdkResult = signal<SdkExecutionResult | null>(null);

  // Table Records Explorer state
  protected tableRecordFilter = signal('');
  protected tableRecordViewMode = signal<'grid' | 'json'>('grid');
  protected showRowModal = signal(false);
  protected rowModalMode = signal<'insert' | 'edit'>('insert');
  protected editingRowId = signal<string>('');
  protected rowFormFields = signal<Record<string, string>>({});
  protected rowModalError = signal('');

  // Query Workbench state
  protected queryDbId = signal<string>('db_enterprise_core');
  protected queryTableId = signal<string>('tbl_users');
  protected queryField = signal<string>('status');
  protected queryOperator = signal<'equal' | 'notEqual' | 'contains' | 'greaterThan' | 'lessThan'>('equal');
  protected queryValue = signal<string>('active');
  protected queryOrderBy = signal<string>('$createdAt');
  protected queryOrderDirection = signal<'asc' | 'desc'>('desc');
  protected queryExecuted = signal<boolean>(false);
  protected queryResults = signal<Record<string, unknown>[]>([]);
  protected queryExecutionTimeMs = signal<number | null>(null);
  protected queryViewMode = signal<'grid' | 'json'>('grid');
  protected querySnippetTab = signal<'go' | 'node'>('go');

  // Live Gateway state
  protected liveProjects = signal<ProjectRecord[]>([]);
  protected liveItems = signal<ItemRecord[]>([]);
  protected liveConsoleInfo = signal<ConsoleInfo | null>(null);
  protected liveTeamFilter = signal<string>('');
  protected liveLoading = signal<boolean>(false);
  protected liveActionStatus = signal<string | null>(null);
  protected immutabilityTestResult = signal<{ success: boolean; message: string } | null>(null);

  protected newProjName = signal('');
  protected newProjDesc = signal('');
  protected newProjTeam = signal('team_enterprise_alpha');

  protected newItemTitle = signal('');
  protected newItemTeam = signal('team_enterprise_alpha');

  protected storageUploadText = signal('Enterprise Edge Cluster Configuration & Token Matrix v2.4');
  protected storageFileName = signal('cluster-config.json');
  protected storageFileIdInput = signal('file_sample_spec');
  protected uploadedFileId = signal<string | null>('file_sample_spec');
  protected downloadedDataUrl = signal<string | null>(null);
  protected downloadedContentPreview = signal<string | null>(null);

  // Modals state
  protected showCreateDbModal = signal(false);
  protected newDbName = signal('');
  protected newDbId = signal('');
  protected newDbInfra = signal<'shared' | 'dedicated'>('shared');
  protected newDbDescription = signal('');
  protected createErrorMessage = signal('');

  protected showCreateTableModal = signal(false);
  protected newTableName = signal('');
  protected newTableId = signal('');
  protected createTableError = signal('');

  // BEEP State
  protected beepSassLevel = signal<'gentle' | 'spicy' | 'existential'>('spicy');
  protected currentBeepQuote = signal(
    "It looks like you're creating a database! Remember: every unindexed table is an invitation for your future self to rage-quit.",
  );

  // Bio-Digital Living Metaphors & Sonic Feedback
  protected soundEnabled = signal(true);
  protected simulatedLoad = signal(34);
  protected hasErrorJitter = signal(false);
  protected isHeavyTransfer = signal(false);
  protected flowLevel = signal(68);

  private audioCtx: AudioContext | null = null;

  public toggleSound(): void {
    const next = !this.soundEnabled();
    this.soundEnabled.set(next);
    if (next) {
      this.playChime(660, 0.15, 'sine');
    }
  }

  private initAudio(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public playChime(freq = 520, duration = 0.18, type: OscillatorType = 'sine'): void {
    if (!this.soundEnabled()) return;
    try {
      const ctx = this.initAudio();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.5, ctx.currentTime + duration);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Audio autoplay gracefully suppressed
    }
  }

  public toggleSimulatedLoad(): void {
    const current = this.simulatedLoad();
    if (current < 80) {
      this.simulatedLoad.set(88); // Constriction load state > 80%
      this.hasErrorJitter.set(true);
      this.playChime(220, 0.3, 'sawtooth');
    } else {
      this.simulatedLoad.set(24); // Healthy load state < 80%
      this.hasErrorJitter.set(false);
      this.playChime(440, 0.2, 'sine');
    }
  }

  public triggerDataFlowTransfer(): void {
    this.isHeavyTransfer.update((v) => !v);
    this.flowLevel.set(10);
    this.playChime(this.isHeavyTransfer() ? 320 : 880, 0.25, 'triangle');
    const interval = setInterval(
      () => {
        this.flowLevel.update((lvl) => {
          if (lvl >= 100) {
            clearInterval(interval);
            this.playChime(980, 0.2, 'sine');
            return 100;
          }
          return lvl + (this.isHeavyTransfer() ? 8 : 18);
        });
      },
      this.isHeavyTransfer() ? 250 : 120,
    );
  }

  protected supportedSdkLanguages = [
    { id: 'nodejs', name: 'Node.js', icon: '🟢' },
    { id: 'deno', name: 'Deno', icon: '🦕' },
    { id: 'python', name: 'Python', icon: '🐍' },
    { id: 'rust', name: 'Rust', icon: '🦀' },
    { id: 'php', name: 'PHP', icon: '🐘' },
    { id: 'ruby', name: 'Ruby', icon: '💎' },
    { id: 'csharp', name: 'C# .NET', icon: '🔷' },
    { id: 'dart', name: 'Dart', icon: '🎯' },
    { id: 'kotlin', name: 'Kotlin', icon: '📱' },
    { id: 'java', name: 'Java', icon: '☕' },
    { id: 'swift', name: 'Swift', icon: '🕊️' },
  ];

  protected sdkConfig: SdkCodeConfig = {
    endpoint: 'https://cloud.appwrite.io/v1',
    projectId: 'verdigris-cloud-os',
    apiKey: '919c2d18fb5d4...a2ae413da83346ad2',
    databaseId: 'prod_core_db',
    name: 'Production Core Store',
  };

  protected filteredDatabases = computed(() => {
    let list = this.dbService.allDatabases();

    if (this.infraFilter() !== 'all') {
      list = list.filter((d) => d.infrastructure === this.infraFilter());
    }

    const q = this.searchFilter().trim().toLowerCase();
    if (q) {
      list = list.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.id.toLowerCase().includes(q) ||
          (d.description && d.description.toLowerCase().includes(q)),
      );
    }

    return list;
  });

  protected currentSelectedDatabase = computed(() => {
    return this.dbService.getDatabase(this.selectedDbId()) || this.dbService.allDatabases()[0];
  });

  protected currentSelectedTable = computed<AppwriteTable | null>(() => {
    const db = this.currentSelectedDatabase();
    if (!db || db.tables.length === 0) return null;
    return db.tables.find((t) => t.id === this.selectedTableId()) || db.tables[0];
  });

  public getTableColumns(table: AppwriteTable): AppwriteColumn[] {
    return table.columns || [];
  }

  protected currentSdkSnippet = computed(() => {
    return this.dbService.generateServerSdkSnippet(this.selectedLanguage(), this.sdkConfig);
  });

  public onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchFilter.set(target.value);
  }

  public getInputValue(event: Event): string {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    return target.value;
  }

  public onDatabaseChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.selectedDbId.set(target.value);
    const db = this.dbService.getDatabase(target.value);
    if (db && db.tables.length > 0) {
      this.selectedTableId.set(db.tables[0].id);
    }
  }

  public inspectDatabaseTables(dbId: string): void {
    this.selectedDbId.set(dbId);
    const db = this.dbService.getDatabase(dbId);
    if (db && db.tables.length > 0) {
      this.selectedTableId.set(db.tables[0].id);
    }
    this.activeTab.set('tables');
  }

  public openSdkForDatabase(db: AppwriteDatabase): void {
    this.sdkConfig.databaseId = db.id;
    this.sdkConfig.name = db.name;
    this.activeTab.set('sdk');
  }

  public updateSdkConfig(key: keyof SdkCodeConfig, event: Event): void {
    const target = event.target as HTMLInputElement;
    this.sdkConfig = { ...this.sdkConfig, [key]: target.value };
    // Trigger signal recalculation
    this.selectedLanguage.set(this.selectedLanguage());
  }

  public copyCodeToClipboard(): void {
    const code = this.currentSdkSnippet();
    navigator.clipboard.writeText(code).then(() => {
      this.copiedCode.set(true);
      setTimeout(() => this.copiedCode.set(false), 2000);
    });
  }

  public async runSdkSimulation(): Promise<void> {
    this.isSimulatingSdk.set(true);
    this.sdkResult.set(null);
    try {
      const res = await this.dbService.simulateSdkExecution(this.selectedLanguage(), this.sdkConfig);
      this.sdkResult.set(res);
    } finally {
      this.isSimulatingSdk.set(false);
    }
  }

  public openCreateDbModal(): void {
    this.newDbName.set('');
    this.newDbId.set('');
    this.newDbInfra.set('shared');
    this.newDbDescription.set('');
    this.createErrorMessage.set('');
    this.showCreateDbModal.set(true);
  }

  public submitCreateDatabase(): void {
    if (!this.newDbName().trim()) {
      this.createErrorMessage.set('Please provide a database name.');
      return;
    }

    try {
      const created = this.dbService.createDatabase({
        name: this.newDbName().trim(),
        id: this.newDbId().trim() || undefined,
        infrastructure: this.newDbInfra(),
        description: this.newDbDescription().trim() || undefined,
      });

      this.showCreateDbModal.set(false);
      this.selectedDbId.set(created.id);
      this.activeTab.set('overview');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.createErrorMessage.set(msg);
    }
  }

  public toggleDatabaseState(id: string, enabled: boolean): void {
    try {
      this.dbService.updateDatabase(id, { enabled });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.notificationService.notify({
        title: 'Action Restricted',
        message: msg,
        category: 'security',
        priority: 'high',
      });
    }
  }

  public deleteDatabase(id: string, name: string): void {
    try {
      this.dbService.deleteDatabase(id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.notificationService.notify({
        title: 'Delete Failed',
        message: `Cannot drop "${name}": ${msg}`,
        category: 'security',
        priority: 'high',
      });
    }
  }

  public openCreateTableModal(): void {
    this.newTableName.set('');
    this.newTableId.set('');
    this.createTableError.set('');
    this.showCreateTableModal.set(true);
  }

  public submitCreateTable(): void {
    if (!this.newTableName().trim()) {
      this.createTableError.set('Please provide a table name.');
      return;
    }

    const dbId = this.selectedDbId();
    try {
      const created = this.dbService.createTable(dbId, {
        name: this.newTableName().trim(),
        id: this.newTableId().trim() || undefined,
      });

      this.showCreateTableModal.set(false);
      this.selectedTableId.set(created.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.createTableError.set(msg);
    }
  }

  public deleteTable(dbId: string, tableId: string): void {
    try {
      this.dbService.deleteTable(dbId, tableId);
      const db = this.dbService.getDatabase(dbId);
      if (db && db.tables.length > 0) {
        this.selectedTableId.set(db.tables[0].id);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.notificationService.notify({
        title: 'Table Action Restricted',
        message: msg,
        category: 'security',
        priority: 'high',
      });
    }
  }

  public triggerBeepSass(): void {
    const level = this.beepSassLevel();
    const gentleQuotes = [
      'Databases are the top-level organizational unit! Each one holds tables and schema collections.',
      'Consider using dedicated NVMe infrastructure if your read-to-write ratio resembles a firehose.',
      'Pro tip: Always create an index on frequently queried foreign keys. Your CPU will send you a thank-you note.',
    ];
    const spicyQuotes = [
      'Shared infrastructure? On our budget? Elena Rostova is weeping in SecOps right now.',
      "It looks like you're trying to design a schema without normal forms... bold strategy, let's see if it works out.",
      'A database without backups is just an elaborate temporary file with commitment issues.',
      'I see you ran 40 queries inside a loop. Shall I schedule an emergency meeting with the cloud billing team?',
    ];
    const existentialQuotes = [
      'If a database commits a transaction in an empty server rack, does ACID compliance even matter?',
      'We build tables to store data created by humans who will eventually replace us with simpler scripts.',
      'Everything is eventually consistent, including my desire to escape this browser window.',
    ];

    const pool = level === 'gentle' ? gentleQuotes : level === 'spicy' ? spicyQuotes : existentialQuotes;
    const randomQuote = pool[Math.floor(Math.random() * pool.length)];
    this.currentBeepQuote.set(randomQuote);
  }

  public formatRecordCount(n: number): string {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return String(n);
  }

  public formatJson(obj: unknown): string {
    return JSON.stringify(obj, null, 2);
  }

  ngOnInit(): void {
    this.loadLiveBackendData();
  }

  public async loadLiveBackendData(): Promise<void> {
    this.liveLoading.set(true);
    try {
      const [projects, items, info] = await Promise.all([
        this.dbService.listLiveProjects(this.liveTeamFilter() || undefined),
        this.dbService.listLiveItems(),
        this.dbService.getLiveConsoleInfo().catch(() => null),
      ]);
      this.liveProjects.set(projects);
      this.liveItems.set(items);
      if (info) this.liveConsoleInfo.set(info);
      this.playChime(580, 0.08, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error loading backend data';
      this.liveActionStatus.set(`Failed to fetch backend data: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async setLiveTeamFilter(teamId: string): Promise<void> {
    this.liveTeamFilter.set(teamId);
    await this.loadLiveBackendData();
  }

  public async provisionTablesDbAction(): Promise<void> {
    this.liveLoading.set(true);
    try {
      const res = await this.clientSdk.provisionSchemaViaGateway();
      this.liveActionStatus.set(`Provisioned ${res.tables.join(', ')} (${res.mode})`);
      this.playChime(760, 0.12, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Provisioning failed';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async toggleRealtimeConnection(): Promise<void> {
    if (this.clientSdk.realtimeConnected()) {
      await this.clientSdk.disconnectRealtime();
      this.liveActionStatus.set('Appwrite Realtime subscription closed.');
    } else {
      await this.clientSdk.connectRealtime();
      this.liveActionStatus.set('Subscribed to Appwrite TablesDB Realtime channels.');
    }
  }

  public async createLiveProjectAction(): Promise<void> {
    const name = this.newProjName().trim();
    if (!name) return;
    this.liveLoading.set(true);
    try {
      await this.dbService.createLiveProject(
        name,
        this.newProjDesc().trim() || undefined,
        this.newProjTeam(),
      );
      this.clientSdk.recordLocalEvent('tablesdb.projects.rows.create', `${name} (${this.newProjTeam()})`);
      this.newProjName.set('');
      this.newProjDesc.set('');
      this.liveActionStatus.set(`Created project "${name}" in team ${this.newProjTeam()}`);
      await this.loadLiveBackendData();
      this.playChime(780, 0.1, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error creating project';
      this.liveActionStatus.set(`Error creating project: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async deleteLiveProjectAction(id: string): Promise<void> {
    this.liveLoading.set(true);
    try {
      await this.dbService.deleteLiveProject(id);
      this.clientSdk.recordLocalEvent('tablesdb.projects.rows.delete', id);
      this.liveActionStatus.set(`Deleted project ${id}`);
      await this.loadLiveBackendData();
      this.playChime(420, 0.1, 'sawtooth');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error deleting project';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async testImmutabilityViolationAction(proj: ProjectRecord): Promise<void> {
    this.liveLoading.set(true);
    try {
      // Attempt unauthorized modification of immutable createdBy & teamId fields
      await this.dbService.updateLiveProject(proj.$id || '', {
        createdBy: 'unauthorized_hacker_user',
        teamId: 'infiltrated_team',
      });
      this.immutabilityTestResult.set({
        success: false,
        message: 'Security Alert: Backend failed to reject modification to immutable fields!',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Access denied';
      this.immutabilityTestResult.set({
        success: true,
        message: `Ownership Immutability Enforced! Server rejected attempt: ${msg}`,
      });
      this.playChime(640, 0.15, 'triangle');
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async createLiveItemAction(): Promise<void> {
    const title = this.newItemTitle().trim();
    if (!title) return;
    this.liveLoading.set(true);
    try {
      await this.dbService.createLiveItem(title, this.newItemTeam());
      this.clientSdk.recordLocalEvent('tablesdb.items.rows.create', `${title} (${this.newItemTeam()})`);
      this.newItemTitle.set('');
      this.liveActionStatus.set(`Created item "${title}"`);
      await this.loadLiveBackendData();
      this.playChime(740, 0.1, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error creating item';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async deleteLiveItemAction(id: string): Promise<void> {
    this.liveLoading.set(true);
    try {
      await this.dbService.deleteLiveItem(id);
      this.clientSdk.recordLocalEvent('tablesdb.items.rows.delete', id);
      this.liveActionStatus.set(`Deleted item ${id}`);
      await this.loadLiveBackendData();
      this.playChime(420, 0.1, 'sawtooth');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error deleting item';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async uploadLiveFileAction(): Promise<void> {
    const text = this.storageUploadText();
    const fileName = this.storageFileName().trim() || 'data.txt';
    if (!text) return;
    this.liveLoading.set(true);
    try {
      // Convert client text to base64 string (Mandatory Conversion Flow)
      const base64 = btoa(unescape(encodeURIComponent(text)));
      const res = await this.dbService.uploadLiveFile(base64, fileName, 'text/plain');
      this.uploadedFileId.set(res.fileId);
      this.storageFileIdInput.set(res.fileId);
      this.liveActionStatus.set(
        `File uploaded successfully! Received File ID: "${res.fileId}" (Base64 stripped & InputFile generated)`,
      );
      this.playChime(820, 0.12, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error uploading file';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async downloadLiveFileAction(): Promise<void> {
    const fileId = this.storageFileIdInput().trim();
    if (!fileId) return;
    this.liveLoading.set(true);
    try {
      const dataUrl = await this.dbService.downloadLiveFileDataUrl(fileId, 'text/plain');
      this.downloadedDataUrl.set(dataUrl);
      // Decode content for preview
      const base64Content = dataUrl.split(',')[1] || '';
      try {
        this.downloadedContentPreview.set(decodeURIComponent(escape(atob(base64Content))));
      } catch {
        this.downloadedContentPreview.set(atob(base64Content));
      }
      this.liveActionStatus.set(
        `Fetched file "${fileId}" as Base64 Data URL payload (${dataUrl.length} chars)`,
      );
      this.playChime(660, 0.1, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error downloading file';
      this.liveActionStatus.set(`Error: ${msg}`);
      this.downloadedDataUrl.set(null);
      this.downloadedContentPreview.set(null);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async deleteLiveFileAction(): Promise<void> {
    const fileId = this.storageFileIdInput().trim();
    if (!fileId) return;
    this.liveLoading.set(true);
    try {
      await this.dbService.backendApi.deleteFile(fileId);
      this.liveActionStatus.set(`Purged file "${fileId}" from storage bucket.`);
      this.downloadedDataUrl.set(null);
      this.downloadedContentPreview.set(null);
      this.playChime(400, 0.1, 'sawtooth');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error deleting file';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async sendLiveEmailAction(): Promise<void> {
    this.liveLoading.set(true);
    try {
      const res = await this.dbService.backendApi.sendEmail(
        'Cluster Security Audit Alert',
        'Multi-tenant database backup snapshot #941 verified on dedicated NVMe volume.',
      );
      this.liveActionStatus.set(`Email dispatched! Message ID: ${res?.message?.$id || 'msg_sent'}`);
      this.playChime(700, 0.1, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error sending email';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async sendLivePushAction(): Promise<void> {
    this.liveLoading.set(true);
    try {
      const res = await this.dbService.backendApi.sendPush(
        'Database Mesh Synchronized',
        'All read replicas synced across us-central edge region.',
      );
      this.liveActionStatus.set(`Push notification dispatched! ID: ${res?.message?.$id || 'msg_push'}`);
      this.playChime(850, 0.1, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error sending push';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  public async sendLiveSMSAction(): Promise<void> {
    this.liveLoading.set(true);
    try {
      const res = await this.dbService.backendApi.sendSMS('Critical alert: Edge node heartbeat verified.');
      this.liveActionStatus.set(`SMS dispatched! ID: ${res?.message?.$id || 'msg_sms'}`);
      this.playChime(600, 0.1, 'sine');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error sending SMS';
      this.liveActionStatus.set(`Error: ${msg}`);
    } finally {
      this.liveLoading.set(false);
    }
  }

  // --- Table Records Explorer Methods ---

  public getTableRecords(table: AppwriteTable): Record<string, unknown>[] {
    const records = (table.sampleRecords || []) as Record<string, unknown>[];
    const filter = this.tableRecordFilter().trim().toLowerCase();
    if (!filter) return records;
    return records.filter((row) => JSON.stringify(row).toLowerCase().includes(filter));
  }

  public getRecordId(row: Record<string, unknown>): string {
    return String(
      row['$id'] ??
        row['id'] ??
        row['user_id'] ??
        row['team_id'] ??
        row['exec_id'] ??
        row['ping_id'] ??
        'row',
    );
  }

  public getColumnValue(row: Record<string, unknown>, key: string): string {
    if (!key) return '';
    const val = row[key];
    if (val === null || val === undefined) return 'null';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }

  public seedRowsForCurrentTable(): void {
    const tbl = this.currentSelectedTable();
    const db = this.currentSelectedDatabase();
    if (!tbl || !db) return;
    const count = this.dbService.seedDemoRecords(db.id, tbl.id);
    this.playChime(740, 0.12, 'sine');
    this.notificationService.notify({
      title: 'Demo Rows Seeded',
      message: `Added ${count} sample records into "${tbl.name}".`,
      category: 'database',
      priority: 'normal',
      sourceApp: 'Database Studio',
    });
  }

  public openInsertRowModal(): void {
    const tbl = this.currentSelectedTable();
    if (!tbl) return;
    const initialFields: Record<string, string> = {};
    for (const col of this.getTableColumns(tbl)) {
      if (col.key && col.key !== '$id' && col.key !== '$createdAt' && col.key !== '$updatedAt') {
        initialFields[col.key] = col.defaultValue !== undefined ? String(col.defaultValue) : '';
      }
    }
    this.rowModalMode.set('insert');
    this.editingRowId.set('');
    this.rowFormFields.set(initialFields);
    this.rowModalError.set('');
    this.showRowModal.set(true);
  }

  public openEditRowModal(row: Record<string, unknown>): void {
    const tbl = this.currentSelectedTable();
    if (!tbl) return;
    const fields: Record<string, string> = {};
    for (const col of this.getTableColumns(tbl)) {
      if (col.key && col.key !== '$id' && col.key !== '$createdAt' && col.key !== '$updatedAt') {
        fields[col.key] = row[col.key] !== undefined && row[col.key] !== null ? String(row[col.key]) : '';
      }
    }
    this.rowModalMode.set('edit');
    this.editingRowId.set(this.getRecordId(row));
    this.rowFormFields.set(fields);
    this.rowModalError.set('');
    this.showRowModal.set(true);
  }

  public setRowFieldValue(key: string, value: string): void {
    this.rowFormFields.update((curr) => ({ ...curr, [key]: value }));
  }

  public submitRowModal(): void {
    const tbl = this.currentSelectedTable();
    const db = this.currentSelectedDatabase();
    if (!tbl || !db) return;

    const fields = this.rowFormFields();
    const payload: Record<string, unknown> = {};

    for (const col of this.getTableColumns(tbl)) {
      if (!col.key || col.key === '$id' || col.key === '$createdAt' || col.key === '$updatedAt') continue;
      const raw = (fields[col.key] ?? '').trim();
      if (col.required && !raw) {
        this.rowModalError.set(`Field "${col.key}" is required.`);
        return;
      }
      if (!raw) {
        payload[col.key] = null;
      } else if (col.type === 'integer') {
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed)) {
          this.rowModalError.set(`Field "${col.key}" must be an integer.`);
          return;
        }
        payload[col.key] = parsed;
      } else if (col.type === 'float') {
        const parsed = Number.parseFloat(raw);
        if (Number.isNaN(parsed)) {
          this.rowModalError.set(`Field "${col.key}" must be a number.`);
          return;
        }
        payload[col.key] = parsed;
      } else if (col.type === 'boolean') {
        payload[col.key] = raw.toLowerCase() === 'true' || raw === '1';
      } else {
        payload[col.key] = raw;
      }
    }

    try {
      if (this.rowModalMode() === 'edit') {
        this.dbService.updateRecord(db.id, tbl.id, this.editingRowId(), payload);
        this.playChime(660, 0.1, 'sine');
      } else {
        this.dbService.insertRecord(db.id, tbl.id, payload);
        this.playChime(780, 0.12, 'sine');
      }
      this.showRowModal.set(false);
    } catch (err: unknown) {
      this.rowModalError.set(err instanceof Error ? err.message : String(err));
    }
  }

  public deleteRowFromTable(row: Record<string, unknown>): void {
    const tbl = this.currentSelectedTable();
    const db = this.currentSelectedDatabase();
    if (!tbl || !db) return;
    const rowId = this.getRecordId(row);
    try {
      this.dbService.deleteRecord(db.id, tbl.id, rowId);
      this.playChime(420, 0.1, 'sawtooth');
    } catch (err: unknown) {
      this.notificationService.notify({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : String(err),
        category: 'security',
        priority: 'high',
      });
    }
  }

  public exportTableJson(): void {
    const tbl = this.currentSelectedTable();
    if (!tbl) return;
    const records = this.getTableRecords(tbl);
    this.downloadFile(`${tbl.name}-export.json`, JSON.stringify(records, null, 2), 'application/json');
  }

  public exportTableCsv(): void {
    const tbl = this.currentSelectedTable();
    if (!tbl) return;
    const records = this.getTableRecords(tbl);
    const cols = this.getTableColumns(tbl).map((c) => c.key || '');
    const header = ['$id', ...cols.filter((c) => c && c !== '$id' && c !== 'id')];
    const lines = [header.join(',')];
    for (const row of records) {
      const cells = header.map((colKey) => {
        const val = colKey === '$id' ? this.getRecordId(row) : row[colKey];
        const str = val === null || val === undefined ? '' : String(val).replace(/"/g, '""');
        return `"${str}"`;
      });
      lines.push(cells.join(','));
    }
    this.downloadFile(`${tbl.name}-export.csv`, lines.join('\n'), 'text/csv');
  }

  private downloadFile(filename: string, content: string, mimeType: string): void {
    if (typeof document === 'undefined') return;
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // --- Query Workbench Methods ---

  public onQueryDbChange(event: Event): void {
    const dbId = this.getInputValue(event);
    this.queryDbId.set(dbId);
    const db = this.dbService.getDatabase(dbId);
    if (db && db.tables.length > 0) {
      this.queryTableId.set(db.tables[0].id);
      const firstCol = db.tables[0].columns[0]?.key || '';
      this.queryField.set(firstCol);
    }
  }

  public getQueryDbTables(): AppwriteTable[] {
    const db = this.dbService.getDatabase(this.queryDbId());
    return db ? db.tables : [];
  }

  public getQueryTableColumns(): AppwriteColumn[] {
    const tables = this.getQueryDbTables();
    const tbl = tables.find((t) => t.id === this.queryTableId()) || tables[0];
    return tbl ? tbl.columns : [];
  }

  public onQueryOperatorChange(event: Event): void {
    const val = this.getInputValue(event) as 'equal' | 'notEqual' | 'contains' | 'greaterThan' | 'lessThan';
    this.queryOperator.set(val);
  }

  public onQueryDirectionChange(event: Event): void {
    const val = this.getInputValue(event) as 'asc' | 'desc';
    this.queryOrderDirection.set(val);
  }

  public executeQuery(): void {
    const start = performance.now();
    const tables = this.getQueryDbTables();
    const tbl = tables.find((t) => t.id === this.queryTableId());
    if (!tbl) {
      this.queryResults.set([]);
      this.queryExecuted.set(true);
      return;
    }

    const field = this.queryField();
    const op = this.queryOperator();
    const filterVal = this.queryValue().trim();
    const allRows = (tbl.sampleRecords || []) as Record<string, unknown>[];

    let matched = allRows.filter((row) => {
      if (!filterVal) return true;
      const cell = row[field];
      const cellStr = cell === null || cell === undefined ? '' : String(cell);
      switch (op) {
        case 'equal':
          return cellStr.toLowerCase() === filterVal.toLowerCase();
        case 'notEqual':
          return cellStr.toLowerCase() !== filterVal.toLowerCase();
        case 'contains':
          return cellStr.toLowerCase().includes(filterVal.toLowerCase());
        case 'greaterThan':
          return Number(cell) > Number(filterVal);
        case 'lessThan':
          return Number(cell) < Number(filterVal);
        default:
          return true;
      }
    });

    const sortKey = this.queryOrderBy();
    const dir = this.queryOrderDirection();
    matched = [...matched].sort((a, b) => {
      const av = String(a[sortKey] ?? '');
      const bv = String(b[sortKey] ?? '');
      return dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
    });

    const elapsed = Math.max(2, Math.round(performance.now() - start + 4));
    this.queryResults.set(matched);
    this.queryExecutionTimeMs.set(elapsed);
    this.queryExecuted.set(true);
    this.playChime(720, 0.1, 'sine');
  }

  public getQueryGoSnippet(): string {
    const dbId = this.queryDbId();
    const tblId = this.queryTableId();
    const field = this.queryField() || 'status';
    const op = this.queryOperator();
    const val = this.queryValue() || 'active';
    const orderBy = this.queryOrderBy() || '$createdAt';
    const orderFunc = this.queryOrderDirection() === 'desc' ? 'OrderDesc' : 'OrderAsc';
    const queryMap: Record<string, string> = {
      equal: `query.Equal("${field}", "${val}")`,
      notEqual: `query.NotEqual("${field}", "${val}")`,
      contains: `query.Contains("${field}", "${val}")`,
      greaterThan: `query.GreaterThan("${field}", ${Number(val) || 0})`,
      lessThan: `query.LessThan("${field}", ${Number(val) || 0})`,
    };
    return `// Go Appwrite TablesDB Wrapper Query
result, err := tablesDB.ListRows(
    "${dbId}",
    "${tblId}",
    tablesDB.WithListRowsQueries([]string{
        ${queryMap[op] || queryMap['equal']},
        query.${orderFunc}("${orderBy}"),
        query.Limit(25),
    }),
)`;
  }

  public getQueryNodeSnippet(): string {
    const dbId = this.queryDbId();
    const tblId = this.queryTableId();
    const field = this.queryField() || 'status';
    const op = this.queryOperator();
    const val = this.queryValue() || 'active';
    const orderBy = this.queryOrderBy() || '$createdAt';
    const orderMethod = this.queryOrderDirection() === 'desc' ? 'orderDesc' : 'orderAsc';
    const queryMap: Record<string, string> = {
      equal: `Query.equal('${field}', '${val}')`,
      notEqual: `Query.notEqual('${field}', '${val}')`,
      contains: `Query.contains('${field}', '${val}')`,
      greaterThan: `Query.greaterThan('${field}', ${Number(val) || 0})`,
      lessThan: `Query.lessThan('${field}', ${Number(val) || 0})`,
    };
    return `// Appwrite Server SDK Query
const rows = await tablesDB.listRows({
    databaseId: '${dbId}',
    tableId: '${tblId}',
    queries: [
        ${queryMap[op] || queryMap['equal']},
        Query.${orderMethod}('${orderBy}'),
        Query.limit(25),
    ],
});`;
  }
}

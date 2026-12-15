/**
 * Cartridge Supervisor Implementation
 * OS-isolated micro-app cartridge supervisor and lifecycle engine
 */

import type {
  CartridgeDescriptor,
  CartridgeProvisionResult,
  CartridgeWakeResult,
  CartridgeHealthReport,
  CartridgeSupervisor,
  ResourceQuota,
} from '../contracts/cartridge-manifest.js';
import { InMemoryCartridgeRegistry, InMemoryCartridgeStateManager } from '../registry/cartridge-registry.js';

export interface CartridgeProcessHandle {
  cartridgeId: string;
  pid: number;
  startTime: number;
  resourceUsage: {
    cpuCores: number;
    memoryMegabytes: number;
  };
}

export interface CartridgeSupervisorConfig {
  maxConcurrentCartridges: number;
  defaultQuota: ResourceQuota;
  healthCheckIntervalMs: number;
  hibernationCheckIntervalMs: number;
  wakeTimeoutMs: number;
}

export class CartridgeSupervisorImpl implements CartridgeSupervisor {
  private readonly registry: InMemoryCartridgeRegistry;
  private readonly stateManager: InMemoryCartridgeStateManager;
  private readonly config: CartridgeSupervisorConfig;
  private readonly processes = new Map<string, CartridgeProcessHandle>();
  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;
  private hibernationTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    registry: InMemoryCartridgeRegistry,
    stateManager: InMemoryCartridgeStateManager,
    config: Partial<CartridgeSupervisorConfig> = {},
  ) {
    this.registry = registry;
    this.stateManager = stateManager;
    this.config = {
      maxConcurrentCartridges: config.maxConcurrentCartridges ?? 1000,
      defaultQuota: config.defaultQuota ?? {
        cpuCores: 1,
        memoryMegabytes: 512,
        buildTimeoutSeconds: 300,
        executionTimeoutSeconds: 60,
        inactiveThresholdSeconds: 300,
      },
      healthCheckIntervalMs: config.healthCheckIntervalMs ?? 30000,
      hibernationCheckIntervalMs: config.hibernationCheckIntervalMs ?? 60000,
      wakeTimeoutMs: config.wakeTimeoutMs ?? 5000,
    };
  }

  async start(): Promise<void> {
    this.healthCheckTimer = setInterval(() => this.runHealthChecks(), this.config.healthCheckIntervalMs);
    this.hibernationTimer = setInterval(
      () => this.runHibernationCycle(),
      this.config.hibernationCheckIntervalMs,
    );
  }

  async stop(): Promise<void> {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }
    if (this.hibernationTimer) {
      clearInterval(this.hibernationTimer);
      this.hibernationTimer = null;
    }
    // Gracefully terminate all cartridge processes
    for (const [cartridgeId] of this.processes) {
      await this.teardown(cartridgeId);
    }
  }

  async provision(descriptor: CartridgeDescriptor): Promise<CartridgeProvisionResult> {
    // Validate quota
    const quota = descriptor.quota ?? this.config.defaultQuota;
    this.validateQuota(quota);

    // Check capacity
    if (this.processes.size >= this.config.maxConcurrentCartridges) {
      throw new Error(`Maximum concurrent cartridges (${this.config.maxConcurrentCartridges}) reached`);
    }

    // Check for existing cartridge
    const existing = this.registry.get(descriptor.cartridgeId);
    if (existing) {
      throw new Error(`Cartridge ${descriptor.cartridgeId} already exists`);
    }

    // Register descriptor
    this.registry.register(descriptor);
    this.stateManager.setState(descriptor.cartridgeId, 'provisioning');
    this.stateManager.updateLastActive(descriptor.cartridgeId, Date.now());

    try {
      // Simulate cartridge process spawning (in real implementation, this would spawn OS-isolated process)
      const processHandle = await this.spawnCartridgeProcess(descriptor, quota);
      this.processes.set(descriptor.cartridgeId, processHandle);

      // Update state to ready
      this.stateManager.setState(descriptor.cartridgeId, 'ready');
      this.registry.register(descriptor); // Re-register to update state index

      return {
        cartridgeId: descriptor.cartridgeId,
        state: 'ready',
        endpoint: this.generateEndpoint(descriptor.cartridgeId),
      };
    } catch (error) {
      // Cleanup on failure
      this.stateManager.setState(descriptor.cartridgeId, 'terminated');
      this.registry.unregister(descriptor.cartridgeId);
      throw error;
    }
  }

  async wake(cartridgeId: string): Promise<CartridgeWakeResult> {
    const startTime = Date.now();

    const descriptor = this.registry.get(cartridgeId);
    if (!descriptor) {
      throw new Error(`Cartridge ${cartridgeId} not found`);
    }

    const currentState = this.stateManager.getState(cartridgeId);
    if (currentState === 'ready') {
      // Already active, just update last active
      this.stateManager.updateLastActive(cartridgeId, Date.now());
      return {
        cartridgeId,
        state: 'ready',
        wakeLatencyMs: Date.now() - startTime,
      };
    }

    if (currentState === 'terminated') {
      throw new Error(`Cannot wake terminated cartridge ${cartridgeId}`);
    }

    // Wake from hibernated or degraded state
    this.stateManager.setState(cartridgeId, 'provisioning');

    try {
      // Re-spawn cartridge process
      const quota = descriptor.quota ?? this.config.defaultQuota;
      const processHandle = await this.spawnCartridgeProcess(descriptor, quota);
      this.processes.set(cartridgeId, processHandle);

      this.stateManager.setState(cartridgeId, 'ready');
      this.stateManager.updateLastActive(cartridgeId, Date.now());

      return {
        cartridgeId,
        state: 'ready',
        wakeLatencyMs: Date.now() - startTime,
      };
    } catch (error) {
      this.stateManager.setState(cartridgeId, 'degraded');
      throw error;
    }
  }

  async hibernateInactive(cutoffTimestampMs: number): Promise<{
    hibernatedCartridgeIds: readonly string[];
    reclaimedResources: { cpuCores: number; memoryMegabytes: number };
  }> {
    const hibernated: string[] = [];
    let reclaimedCpu = 0;
    let reclaimedMemory = 0;

    for (const descriptor of this.registry.getAll()) {
      const lastActive = this.stateManager.getLastActive(descriptor.cartridgeId);
      const state = this.stateManager.getState(descriptor.cartridgeId);

      if (lastActive && lastActive < cutoffTimestampMs && state === 'ready') {
        // Hibernate this cartridge
        await this.hibernateCartridge(descriptor.cartridgeId);
        hibernated.push(descriptor.cartridgeId);
        reclaimedCpu += descriptor.quota.cpuCores;
        reclaimedMemory += descriptor.quota.memoryMegabytes;
      }
    }

    return {
      hibernatedCartridgeIds: hibernated,
      reclaimedResources: { cpuCores: reclaimedCpu, memoryMegabytes: reclaimedMemory },
    };
  }

  async teardown(cartridgeId: string): Promise<{
    cartridgeId: string;
    state: 'terminated';
    releasedResources: { cpuCores: number; memoryMegabytes: number };
  }> {
    const descriptor = this.registry.get(cartridgeId);
    if (!descriptor) {
      throw new Error(`Cartridge ${cartridgeId} not found`);
    }

    // Kill process if running
    const process = this.processes.get(cartridgeId);
    if (process) {
      await this.killCartridgeProcess(process);
      this.processes.delete(cartridgeId);
    }

    const releasedResources = {
      cpuCores: descriptor.quota.cpuCores,
      memoryMegabytes: descriptor.quota.memoryMegabytes,
    };

    // Update state and cleanup
    this.stateManager.setState(cartridgeId, 'terminated');
    this.registry.unregister(cartridgeId);

    return {
      cartridgeId,
      state: 'terminated',
      releasedResources,
    };
  }

  async inspectHealth(cartridgeId: string): Promise<CartridgeHealthReport> {
    const descriptor = this.registry.get(cartridgeId);
    if (!descriptor) {
      throw new Error(`Cartridge ${cartridgeId} not found`);
    }

    const state = this.stateManager.getState(cartridgeId) ?? 'terminated';
    const process = this.processes.get(cartridgeId);

    let latencyMs = 0;
    let cpuPercent = 0;
    let memoryMegabytes = 0;

    if (process) {
      // Simulate health check latency
      const start = Date.now();
      await this.pingCartridgeProcess(process);
      latencyMs = Date.now() - start;

      cpuPercent = Math.min(process.resourceUsage.cpuCores * 100, 100);
      memoryMegabytes = process.resourceUsage.memoryMegabytes;
    } else if (state === 'hibernated') {
      latencyMs = -1; // Indicates hibernated
    }

    return {
      cartridgeId,
      state,
      latencyMs,
      lastActiveMs: this.stateManager.getLastActive(cartridgeId) ?? 0,
      resourceUsage: { cpuPercent, memoryMegabytes },
    };
  }

  private async runHealthChecks(): Promise<void> {
    for (const cartridgeId of this.processes.keys()) {
      try {
        const health = await this.inspectHealth(cartridgeId);
        if (health.latencyMs > 5000 || health.state === 'degraded') {
          this.stateManager.setState(cartridgeId, 'degraded');
        }
      } catch {
        this.stateManager.setState(cartridgeId, 'degraded');
      }
    }
  }

  private async runHibernationCycle(): Promise<void> {
    const cutoff = Date.now() - this.config.defaultQuota.inactiveThresholdSeconds * 1000;
    await this.hibernateInactive(cutoff);
  }

  private async hibernateCartridge(cartridgeId: string): Promise<void> {
    const process = this.processes.get(cartridgeId);
    if (process) {
      await this.killCartridgeProcess(process);
      this.processes.delete(cartridgeId);
    }
    this.stateManager.setState(cartridgeId, 'hibernated');
  }

  private validateQuota(quota: ResourceQuota): void {
    if (quota.cpuCores <= 0 || quota.cpuCores > 16) {
      throw new Error('Invalid cpuCores: must be between 1 and 16');
    }
    if (quota.memoryMegabytes < 64 || quota.memoryMegabytes > 32768) {
      throw new Error('Invalid memoryMegabytes: must be between 64 and 32768');
    }
    if (quota.buildTimeoutSeconds < 30 || quota.buildTimeoutSeconds > 3600) {
      throw new Error('Invalid buildTimeoutSeconds: must be between 30 and 3600');
    }
    if (quota.executionTimeoutSeconds < 5 || quota.executionTimeoutSeconds > 300) {
      throw new Error('Invalid executionTimeoutSeconds: must be between 5 and 300');
    }
    if (quota.inactiveThresholdSeconds < 60 || quota.inactiveThresholdSeconds > 86400) {
      throw new Error('Invalid inactiveThresholdSeconds: must be between 60 and 86400');
    }
  }

  private async spawnCartridgeProcess(
    descriptor: CartridgeDescriptor,
    quota: ResourceQuota,
  ): Promise<CartridgeProcessHandle> {
    // In real implementation, this would spawn an OS-isolated process (container, gVisor, Firecracker, etc.)
    // For now, simulate with a mock process handle
    const pid = Math.floor(Math.random() * 100000) + 1000;
    return {
      cartridgeId: descriptor.cartridgeId,
      pid,
      startTime: Date.now(),
      resourceUsage: {
        cpuCores: quota.cpuCores,
        memoryMegabytes: quota.memoryMegabytes,
      },
    };
  }

  private async killCartridgeProcess(process: CartridgeProcessHandle): Promise<void> {
    void process;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  private async pingCartridgeProcess(process: CartridgeProcessHandle): Promise<void> {
    void process;
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 50));
  }

  private generateEndpoint(cartridgeId: string): string {
    return `http://cartridge-${cartridgeId}.internal:8080`;
  }
}

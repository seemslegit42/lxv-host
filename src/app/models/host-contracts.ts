// Hand-maintained host contracts.
//
// These types used to be appended by hand to src/generated/api.types.ts, which
// is pure openapi-typescript output and must never be hand-edited. They are not
// yet described in contracts/openapi/host.v1.yaml, so they live here until the
// canonical spec covers them; once it does, replace each one with an alias to
// components['schemas'][...] from the generated module.

export interface SystemPreferences {
  id: string;
  theme: 'light' | 'dark' | 'system';
  wallpaper_url?: string | null;
  scaling_factor: number;
  dock_position: 'left' | 'bottom' | 'right';
  sound_enabled: boolean;
  desktop_toasts_enabled: boolean;
  min_priority: 'low' | 'normal' | 'high' | 'critical';
  updated_at: number;
}

export interface Process {
  pid: string;
  name: string;
  binary_path: string;
  status: 'running' | 'suspended' | 'crashed' | 'terminated';
  memory_usage: number;
  started_at: number;
}

export interface WindowState {
  window_id: string;
  pid: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z_index: number;
  is_minimized: boolean;
  is_maximized: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'administrator' | 'content_creator' | 'general_user';
  avatar?: string | null;
  department?: string | null;
  permissions: string[];
}

export interface TenantContext {
  userId: string;
  tenantId: string;
  roles: string[];
  tursoConnUrl: string;
}

export interface PolarIngestEvent {
  name: string;
  customer_id?: string | null;
  external_customer_id: string;
  timestamp?: number;
  metadata: {
    total_tokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
    duration_ms?: number;
    bytes?: number;
    model?: string;
    _cost?: {
      amount: number;
      currency: 'usd';
    };
    [key: string]: unknown;
  };
}

export interface PolarCheckoutSession {
  checkoutId: string;
  url: string;
  status: 'open' | 'confirmed' | 'succeeded' | 'expired';
  products: string[];
  externalCustomerId?: string;
  customerEmail?: string;
  successUrl: string;
}

export interface PolarCustomerState {
  customerId: string;
  externalCustomerId: string;
  email: string;
  name: string;
  subscriptions: Record<string, unknown>[];
  benefits: Record<string, unknown>[];
  meters: Record<string, unknown>[];
}

export interface CogniOpsCogsBreakdown {
  cInfra: number;
  wInfra: number;
  cExec: number;
  wExec: number;
  cAlign: number;
  wAlign: number;
  cValid: number;
  wValid: number;
}

export interface XiFloorData {
  xiFloorUsd: number;
  fiatPegCurrency: 'CAD' | 'USD';
  fiatRatio: number;
  components: CogniOpsCogsBreakdown;
  lastUpdated: number;
}

export interface PoAContributionParams {
  contributorId: string;
  datasetWeightNk: number;
  qualityFactorFk: number;
  efficacyImpactEdata: number;
}

export interface PoARewardResult {
  rewardXi: number;
  calculationBreakdown: string;
  classification: 'strategic_cogs_investment';
  timestamp: number;
}

export interface XiSankeyFlow {
  nodes: {
    id: string;
    label: string;
    category: string;
    value: number;
  }[];
  links: {
    source: string;
    target: string;
    value: number;
  }[];
  totalVolumeXi: number;
  totalFiatInflowUsd: number;
  strategicCogsRatio: number;
}

// Canonical aliases matching downstream types
export type SystemPreferencesContract = SystemPreferences;
export type ProcessContract = Process;
export type WindowStateContract = WindowState;
export type UserProfileContract = UserProfile;
export type TenantContextContract = TenantContext;
export type PolarIngestEventContract = PolarIngestEvent;
export type PolarCheckoutSessionContract = PolarCheckoutSession;
export type PolarCustomerStateContract = PolarCustomerState;
export type CogniOpsCogsBreakdownContract = CogniOpsCogsBreakdown;
export type XiFloorDataContract = XiFloorData;
export type PoAContributionParamsContract = PoAContributionParams;
export type PoARewardResultContract = PoARewardResult;
export type XiSankeyFlowContract = XiSankeyFlow;

// Global declarations for Verdigris WebOS & Native Federation
export {};

declare global {
  interface Window {
    __NF_REGISTRY__?: unknown;
    __NF_REGISTRY_READONLY__?: {
      remotes: readonly unknown[];
      subscriptionCount: number;
    };
  }
}

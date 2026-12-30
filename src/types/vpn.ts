export type VlessTransport = 'tcp' | 'ws' | 'grpc' | 'httpupgrade' | 'xhttp' | 'kcp';
export type VlessSecurity = 'reality' | 'tls' | 'none';
export type VlessFlow = '' | 'xtls-rprx-vision' | 'xtls-rprx-vision-udp443';
export type UtlsFingerprint =
  | 'chrome'
  | 'firefox'
  | 'safari'
  | 'ios'
  | 'android'
  | 'edge'
  | 'random'
  | 'randomized';

export interface VlessProfile {
  id: string;
  name: string;
  countryCode: string;
  location: string;
  address: string;
  port: number;
  uuid: string;
  encryption: string;
  flow: VlessFlow;
  transport: VlessTransport;
  security: VlessSecurity;
  // TLS / Reality shared
  sni: string;
  fingerprint: UtlsFingerprint;
  alpn: string;
  allowInsecure: boolean;
  // Reality specific
  publicKey: string;
  shortId: string;
  spiderX: string;
  // Transport specific
  path: string;
  host: string;
  serviceName: string;
  headerType: 'none' | 'http';
  mode: string;
  // Metadata
  isDemo?: boolean;
  subscriptionId?: string;
  lastLatencyMs?: number | null;
  lastTestedAt?: number | null;
  createdAt: number;
}

export interface Subscription {
  id: string;
  name: string;
  url: string;
  nodeCount: number;
  lastUpdated: number | null;
  lastError?: string | null;
}

export type RoutingMode = 'global' | 'bypass-lan' | 'custom';
export type SplitTunnelMode = 'off' | 'exclude' | 'include';

export interface AndroidAppItem {
  packageName: string;
  label: string;
  category: string;
  selected: boolean;
  isCustom?: boolean;
}

export interface CustomRoutingRule {
  id: string;
  type: 'domain' | 'ip';
  value: string;
  outbound: 'direct' | 'proxy' | 'block';
  label: string;
}

export interface RoutingConfig {
  mode: RoutingMode;
  dnsPreset: 'cloudflare' | 'quad9' | 'google' | 'adguard' | 'custom';
  remoteDns: string;
  localDns: string;
  fakeDns: boolean;
  blockAds: boolean;
  splitTunnelMode: SplitTunnelMode;
  apps: AndroidAppItem[];
  customRules: CustomRoutingRule[];
}

export interface AppSettings {
  killSwitch: boolean;
  autoReconnect: boolean;
  enableMux: boolean;
  muxConcurrency: number;
  enableFragment: boolean;
  fragmentLength: string;
  fragmentInterval: string;
  ipv6Enabled: boolean;
  mtu: number;
  socksPort: number;
  httpPort: number;
  logLevel: 'warning' | 'info' | 'debug' | 'error';
  sniffingEnabled: boolean;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'disconnecting';

export type NavSection = 'tunnel' | 'profiles' | 'routing' | 'android' | 'mockups' | 'settings';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'ok' | 'warn' | 'error';
  source: string;
  message: string;
}

export interface VlessBackupPayload {
  version: number;
  exportedAt: string;
  profiles: VlessProfile[];
  activeProfileId: string | null;
  subscriptions?: Subscription[];
  routing: RoutingConfig;
  settings: AppSettings;
}

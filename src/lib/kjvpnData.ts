import type {
  KjvpnState,
  KjvpnSubAdminPermissions,
  KjvpnSubscription,
  ServerKind,
  ServerProtocol,
} from '../types/kjvpn';

export const SUBADMIN_PERMISSION_KEYS: {
  key: keyof KjvpnSubAdminPermissions;
  label: string;
  desc: string;
  sensitive?: boolean;
}[] = [
  { key: 'resellers', label: 'Ses revendeurs', desc: 'Créer et suivre ses propres revendeurs' },
  { key: 'clients', label: 'Clients', desc: 'Ajouter, modifier ou suspendre des clients' },
  { key: 'subscriptions', label: 'Abonnements', desc: 'Ajuster les quotas Go et les jours' },
  { key: 'devices', label: 'Appareils', desc: 'Autoriser, bloquer ou réinitialiser les appareils' },
  { key: 'plans', label: 'Forfaits', desc: 'Consulter et gérer les offres' },
  { key: 'services', label: 'Services VPN', desc: 'Gérer les services inclus' },
  { key: 'servers', label: 'Serveurs & protocoles', desc: 'Autoriser la modification des serveurs', sensitive: true },
  { key: 'relayServers', label: 'Serveurs relais', desc: 'Autoriser l’utilisation d’un serveur relais externe', sensitive: true },
  { key: 'vlessAccounts', label: 'Comptes VLESS', desc: 'Autoriser la génération de comptes VLESS (iPhone / clients externes)', sensitive: true },
  { key: 'vouchers', label: 'Vouchers', desc: 'Générer ou révoquer des codes de recharge', sensitive: true },
  { key: 'campaigns', label: 'Campagnes', desc: 'Créer ou activer des campagnes promo', sensitive: true },
  { key: 'settings', label: 'Paramètres système', desc: 'Accès aux réglages avancés du panel', sensitive: true },
];

export const SUBADMIN_PRESETS: Record<'40' | '50' | '80' | '90' | '100', KjvpnSubAdminPermissions> = {
  '40': {
    resellers: true,
    clients: true,
    subscriptions: true,
    devices: true,
    plans: false,
    services: false,
    servers: false,
    relayServers: false,
    vlessAccounts: false,
    vouchers: false,
    campaigns: false,
    settings: false,
  },
  '50': {
    resellers: true,
    clients: true,
    subscriptions: true,
    devices: true,
    plans: true,
    services: false,
    servers: false,
    relayServers: false,
    vlessAccounts: false,
    vouchers: false,
    campaigns: false,
    settings: false,
  },
  '80': {
    resellers: true,
    clients: true,
    subscriptions: true,
    devices: true,
    plans: true,
    services: true,
    servers: false,
    relayServers: false,
    vlessAccounts: false,
    vouchers: false,
    campaigns: false,
    settings: false,
  },
  '90': {
    resellers: true,
    clients: true,
    subscriptions: true,
    devices: true,
    plans: true,
    services: true,
    servers: false,
    relayServers: false,
    vlessAccounts: false,
    vouchers: true,
    campaigns: true,
    settings: false,
  },
  '100': {
    resellers: true,
    clients: true,
    subscriptions: true,
    devices: true,
    plans: true,
    services: true,
    servers: true,
    relayServers: false,
    vlessAccounts: false,
    vouchers: true,
    campaigns: true,
    settings: true,
  },
};

export function normalizeSubAdminPermissions(
  perms?: Partial<KjvpnSubAdminPermissions> | null
): KjvpnSubAdminPermissions {
  return {
    resellers: Boolean(perms?.resellers),
    clients: Boolean(perms?.clients),
    subscriptions: Boolean(perms?.subscriptions),
    devices: Boolean(perms?.devices),
    plans: Boolean(perms?.plans),
    services: Boolean(perms?.services),
    servers: Boolean(perms?.servers),
    relayServers: Boolean(perms?.relayServers),
    vlessAccounts: Boolean(perms?.vlessAccounts),
    vouchers: Boolean(perms?.vouchers),
    campaigns: Boolean(perms?.campaigns),
    settings: Boolean(perms?.settings),
  };
}

export function computeSubAdminAccessPct(perms: KjvpnSubAdminPermissions): number {
  const keys = SUBADMIN_PERMISSION_KEYS.map((k) => k.key);
  const enabled = keys.filter((k) => Boolean(perms[k])).length;
  return Math.round((enabled / keys.length) * 100);
}

export function getServerKind(proto?: ServerProtocol | ServerKind): ServerKind {
  if (proto === 'udp' || proto === 'payload' || proto === 'ssh') return proto;
  return 'vless';
}

export const KJVPN_STORAGE_KEY = 'kjvpn_panel_state_v2';
const LEGACY_KJVPN_STORAGE_KEY = 'kjvpn_panel_state_v1';

export const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://localhost:3001';

// Format Go matching KJVPN rule: 60 -> "60 Go", 59.4 -> "59,4 Go", 12.345 -> "12,345 Go"
export function formatGo(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 1000) / 1000;
  return `${rounded.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  })} Go`;
}

// Smart data usage formatting: displays Ko, Mo, or Go accurately even for tiny usage
export function formatDataSmart(goValue: number): string {
  const go = Math.max(0, Number(goValue) || 0);
  if (go === 0) return '0 Mo';
  const mo = go * 1024;
  if (mo < 1) {
    const ko = Math.max(1, Math.round(mo * 1024));
    return `${ko.toLocaleString('fr-FR')} Ko`;
  }
  if (go < 1) {
    const decimals = mo < 10 ? 2 : 1;
    return `${mo.toLocaleString('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals,
    })} Mo`;
  }
  return `${go.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} Go`;
}

// Format live throughput from kbps (kilobits/s) into Ko/s or Mo/s
export function formatSpeedKbps(kbpsValue?: number): string {
  const kbps = Math.max(0, Number(kbpsValue) || 0);
  if (kbps <= 0) return '0 Ko/s';
  const koPerSec = kbps / 8;
  if (koPerSec >= 1024) {
    return `${(koPerSec / 1024).toLocaleString('fr-FR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    })} Mo/s`;
  }
  return `${Math.max(1, Math.round(koPerSec)).toLocaleString('fr-FR')} Ko/s`;
}

export function formatFcfa(value: number): string {
  return `${Math.round(Number(value) || 0).toLocaleString('fr-FR')} FCFA`;
}

export function formatDateFr(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR');
}

export function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString();
}

export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateCode(prefix = 'KJ'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${prefix}-${part(4)}-${part(4)}`;
}

export function generateActivationToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `KJVPN-USER-${part(4)}-${part(4)}`;
}

export function getSubscriptionStatus(
  sub: KjvpnSubscription,
  clientStatus?: 'actif' | 'suspendu'
): 'Actif' | 'Suspendu' | 'Client suspendu' | 'Expiré' | 'Épuisé' {
  if (sub.statut === 'suspendu') return 'Suspendu';
  if (clientStatus === 'suspendu') return 'Client suspendu';
  if (new Date(sub.expiration).getTime() <= Date.now()) return 'Expiré';
  if (!sub.illimite && Number(sub.quotaRestantGo) <= 0) return 'Épuisé';
  return 'Actif';
}

export function createInitialKjvpnState(): KjvpnState {
  return {
    authorizedDomains: ['kjfbtech.xyz'],
    whatsappGroupUrl: 'https://chat.whatsapp.com/Gz0oHJ2n8YR88eX5WU6HoW',
    activeResellerId: '',
    activeSubAdminId: '',
    subAdmins: [],
    bandwidthSeries: [],
    resellers: [],
    clients: [],
    plans: [],
    subscriptions: [],
    devices: [],
    servers: [],
    vlessAccounts: [],
    vlessDefaultHost: '',
    vlessDefaultSni: '',
    vouchers: [],
    campaigns: [],
    services: [],
    tickets: [],
    history: [],
  };
}

export function loadKjvpnState(): KjvpnState {
  try {
    localStorage.removeItem(LEGACY_KJVPN_STORAGE_KEY);
    const raw = localStorage.getItem(KJVPN_STORAGE_KEY);
    if (!raw) return createInitialKjvpnState();
    const parsed = JSON.parse(raw) as Partial<KjvpnState>;
    const fallback = createInitialKjvpnState();
    return {
      ...fallback,
      ...parsed,
      clients: Array.isArray(parsed.clients) ? parsed.clients : fallback.clients,
      plans: Array.isArray(parsed.plans) ? parsed.plans : fallback.plans,
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : fallback.subscriptions,
      devices: Array.isArray(parsed.devices) ? parsed.devices : fallback.devices,
      servers: Array.isArray(parsed.servers)
        ? parsed.servers.map((s) => ({
            ...s,
            kind:
              s.kind ||
              (s.protocole === 'udp' || s.protocole === 'payload' || s.protocole === 'ssh'
                ? s.protocole
                : 'vless'),
          }))
        : fallback.servers,
      vlessAccounts: Array.isArray(parsed.vlessAccounts) ? parsed.vlessAccounts : [],
      vlessDefaultHost:
        typeof parsed.vlessDefaultHost === 'string' ? parsed.vlessDefaultHost : '',
      vlessDefaultSni:
        typeof parsed.vlessDefaultSni === 'string' ? parsed.vlessDefaultSni : '',
      resellers: Array.isArray(parsed.resellers)
        ? parsed.resellers.map((r) => ({
            ...r,
            allowedProtocols: Array.isArray(r.allowedProtocols)
              ? r.allowedProtocols
              : ['vless'],
          }))
        : fallback.resellers,
      subAdmins: Array.isArray(parsed.subAdmins) && parsed.subAdmins.length > 0
        ? parsed.subAdmins.map((sa) => ({
            ...sa,
            permissions: normalizeSubAdminPermissions(sa.permissions),
          }))
        : fallback.subAdmins,
      activeSubAdminId:
        typeof parsed.activeSubAdminId === 'string' && parsed.activeSubAdminId
          ? parsed.activeSubAdminId
          : fallback.activeSubAdminId,
      vouchers: Array.isArray(parsed.vouchers) ? parsed.vouchers : fallback.vouchers,
      campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : fallback.campaigns,
      services: Array.isArray(parsed.services) ? parsed.services : fallback.services,
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : fallback.tickets,
      history: Array.isArray(parsed.history) ? parsed.history : fallback.history,
      bandwidthSeries: Array.isArray(parsed.bandwidthSeries)
        ? parsed.bandwidthSeries
        : fallback.bandwidthSeries,
      authorizedDomains: Array.isArray(parsed.authorizedDomains)
        ? parsed.authorizedDomains
        : fallback.authorizedDomains,
      whatsappGroupUrl:
        typeof parsed.whatsappGroupUrl === 'string' && parsed.whatsappGroupUrl.trim().length > 0
          ? parsed.whatsappGroupUrl
          : fallback.whatsappGroupUrl,
    };
  } catch {
    return createInitialKjvpnState();
  }
}

export function saveKjvpnState(state: KjvpnState): void {
  try {
    localStorage.setItem(KJVPN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function parseVlessDomainCheck(
  uri: string,
  _authorizedDomains?: string[]
): {
  error?: string;
  host?: string;
  port?: number;
  protocol?: 'tcp' | 'ws' | 'grpc';
  security?: 'reality' | 'tls' | 'none';
  sni?: string;
  path?: string;
  hostHeader?: string;
  name?: string;
  extraParams?: Record<string, string>;
  paramOrder?: string[];
} {
  try {
    const trimmed = uri.trim();
    if (!trimmed.startsWith('vless://')) {
      return { error: 'Le lien doit commencer par vless://.' };
    }
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!host) {
      return { error: 'Adresse serveur manquante.' };
    }
    const port = Number(u.port) || 443;
    const rawType = (u.searchParams.get('type') || 'tcp').toLowerCase();
    const protocol: 'tcp' | 'ws' | 'grpc' =
      rawType === 'ws' ? 'ws' : rawType === 'grpc' ? 'grpc' : 'tcp';
    const rawSec = (u.searchParams.get('security') || 'none').toLowerCase();
    const security: 'reality' | 'tls' | 'none' =
      rawSec === 'reality' ? 'reality' : rawSec === 'tls' ? 'tls' : 'none';
    const sni = u.searchParams.get('sni') ?? undefined;
    const path = u.searchParams.get('path') ?? undefined;
    const hostHeader = u.searchParams.get('host') ?? undefined;
    const name = u.hash ? decodeURIComponent(u.hash.replace(/^#/, '')) : host;

    // Preserve every non-secret query parameter & exact original order (UUID in u.username is NEVER kept)
    const managedKeys = new Set(['type', 'security', 'sni', 'path', 'host']);
    const extraParams: Record<string, string> = {};
    const paramOrder: string[] = [];
    u.searchParams.forEach((value, key) => {
      if (!paramOrder.includes(key)) paramOrder.push(key);
      if (!managedKeys.has(key)) {
        extraParams[key] = value;
      }
    });

    return { host, port, protocol, security, sni, path, hostHeader, name, extraParams, paramOrder };
  } catch {
    return { error: 'Format de lien vless:// invalide.' };
  }
}

export function formatKjvpnEmail(raw: string): string {
  const withoutDomain = raw.trim().split('@')[0] || '';
  const slug = withoutDomain
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .replace(/\.{2,}/g, '.');
  return `${slug || 'compte'}@kjfbtech.xyz`;
}

export function generateAccountPassword(length = 12): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789@#';
  const buf = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Date.now() + i * 37);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
}

export function generateZivpnPassword(length = 8): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Date.now() + i * 53);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
}

export const PANEL_LOGIN_URL = 'https://kjvpn.kjfbtech.xyz:8443/panel/';
export const ZIVPN_OFFICIAL_URL = 'https://zivpn.com';
export const DEFAULT_PHONE_PREFIX = '237 ';

export function normalizeCameroonPhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '237' || trimmed === '+237') return '';
  return trimmed;
}

export function formatAccountShareText(params: {
  roleLabel: string;
  nom: string;
  email: string;
  password: string;
}): string {
  return [
    `Accès KJVPN (${params.roleLabel} · ${params.nom})`,
    `Lien du panel : ${PANEL_LOGIN_URL}`,
    `Identifiant / Email : ${params.email}`,
    `Mot de passe : ${params.password}`,
    '',
    'Ouvrez le lien ci-dessus, saisissez vos identifiants puis cliquez sur « Se connecter ».',
  ].join('\n');
}

export function formatZivpnShareText(params: {
  clientNom: string;
  host: string;
  port: string;
  obfs?: string;
  password: string;
  expirationIso: string;
}): string {
  const lines = [
    'KJVPN — Configuration UDP ZiVPN (fiche ouverte)',
    `Client : ${params.clientNom}`,
    `Serveur (IP/Domaine) : ${params.host}`,
    `Port / Plage UDP : ${params.port}`,
  ];
  if (params.obfs) {
    lines.push(`Obfuscation : ${params.obfs}`);
  }
  lines.push(`Mot de passe : ${params.password}`);
  lines.push(`Valide jusqu’au : ${formatDateFr(params.expirationIso)}`);
  lines.push('');
  lines.push('Étapes dans l’app ZiVPN :');
  lines.push('1. Ouvrez ZiVPN et activez UDP.');
  lines.push(`2. Saisissez le serveur (${params.host}) et votre mot de passe ci-dessus.`);
  lines.push('3. Appuyez sur Démarrer.');
  lines.push(`Application ZiVPN : ${ZIVPN_OFFICIAL_URL}`);
  return lines.join('\n');
}

export function downloadZivpnPlainFile(params: {
  clientNom: string;
  host: string;
  port: string;
  obfs?: string;
  password: string;
  expirationIso: string;
}): void {
  const slug =
    params.clientNom
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'client';
  const content = formatZivpnShareText(params);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kjvpn-zivpn-${slug}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatRelayShareText(params: {
  kind: 'vless' | 'ssh' | 'payload';
  clientNom: string;
  serviceNom: string;
  host: string;
  port: string;
  expirationIso: string;
  vlessUri?: string;
  sni?: string;
  transport?: string;
  security?: string;
  sshUsername?: string;
  sshPassword?: string;
  payload?: string;
}): string {
  const titleMap = {
    vless: 'VLESS (serveur relais)',
    ssh: 'Custom SSH (serveur relais)',
    payload: 'Custom Payload (serveur relais)',
  } as const;
  const lines = [
    `KJVPN — Configuration ${titleMap[params.kind]}`,
    `Client : ${params.clientNom}`,
    `Service : ${params.serviceNom}`,
    `Serveur (IP/Domaine) : ${params.host}`,
    `Port : ${params.port}`,
  ];
  if (params.transport) lines.push(`Transport : ${params.transport.toUpperCase()}`);
  if (params.security) lines.push(`Sécurité : ${params.security.toUpperCase()}`);
  if (params.sni) lines.push(`SNI / Host : ${params.sni}`);
  if (params.sshUsername) lines.push(`Utilisateur SSH : ${params.sshUsername}`);
  if (params.sshPassword) lines.push(`Mot de passe SSH : ${params.sshPassword}`);
  if (params.payload) {
    lines.push('');
    lines.push('Payload :');
    lines.push(params.payload);
  }
  if (params.vlessUri) {
    lines.push('');
    lines.push('Lien VLESS :');
    lines.push(params.vlessUri);
  }
  lines.push('');
  lines.push(`Valide jusqu’au : ${formatDateFr(params.expirationIso)}`);
  return lines.join('\n');
}

export function downloadPlainTextFile(filenameBase: string, content: string): void {
  const slug =
    filenameBase
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'config';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kjvpn-${slug}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function generateVlessUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  const seg = (n: number) => Array.from({ length: n }, hex).join('');
  return `${seg(8)}-${seg(4)}-4${seg(3)}-a${seg(3)}-${seg(12)}`;
}

export function maskUuid(uuid: string): string {
  const clean = uuid.trim();
  if (clean.length < 12) return '••••-••••';
  return `${clean.slice(0, 8)}-••••-••••-${clean.slice(-4)}`;
}

function encodeVlessParamValue(key: string, value: string): string {
  const encoded = encodeURIComponent(value);
  if (key === 'alpn') {
    return encoded.replace(/%2C/gi, ',').replace(/%2F/gi, '/');
  }
  return encoded;
}

const DEFAULT_VLESS_PARAM_ORDER = [
  'encryption',
  'security',
  'sni',
  'fp',
  'type',
  'host',
  'path',
  'allowInsecure',
];

export function buildVlessUri(params: {
  uuid: string;
  serverAdresse: string;
  port: number;
  transport: 'ws' | 'tcp' | 'grpc';
  security: 'tls' | 'reality' | 'none';
  host?: string;
  sni?: string;
  path?: string;
  allowInsecure?: boolean;
  extraParams?: Record<string, string>;
  paramOrder?: string[];
  remark: string;
}): string {
  const addr = params.serverAdresse.trim();
  const formattedAddr = addr.includes(':') && !addr.startsWith('[') ? `[${addr}]` : addr;

  const extra = params.extraParams ? { ...params.extraParams } : {};
  const map = new Map<string, string>();

  // Copy imported extra params verbatim first (encryption, fp, alpn, flow, pbk, sid, spx, mode, headerType, serviceName…)
  Object.entries(extra).forEach(([k, v]) => {
    if (v !== undefined && v !== '') map.set(k, v);
  });

  if (!map.has('encryption')) {
    map.set('encryption', 'none');
  }
  map.set('security', params.security);
  map.set('type', params.transport);

  const cleanSni = (params.sni || '').trim();
  const cleanHost = (params.host || '').trim();
  const rawPath = (params.path || '').trim();
  const cleanPath =
    params.transport === 'ws' && rawPath
      ? rawPath.startsWith('/')
        ? rawPath
        : `/${rawPath}`
      : rawPath;

  if (cleanSni && params.security !== 'none') {
    map.set('sni', cleanSni);
  }
  if (cleanHost) {
    map.set('host', cleanHost);
    if (params.transport === 'tcp' && !map.has('headerType')) {
      map.set('headerType', 'http');
    }
  }
  if (params.transport === 'ws') {
    if (cleanPath) map.set('path', cleanPath);
    else if (!params.paramOrder || params.paramOrder.includes('path')) map.set('path', '/');
  } else if (params.transport === 'grpc' && cleanPath && !map.has('serviceName')) {
    map.set('serviceName', cleanPath);
  }

  if (params.security === 'tls') {
    if (params.allowInsecure && !map.has('allowInsecure')) {
      map.set('allowInsecure', '1');
    }
    if (!map.has('fp')) {
      map.set('fp', 'chrome');
    }
  }

  // Emit query params in exact imported order, or the exact KJVPN default order
  const baseOrder =
    params.paramOrder && params.paramOrder.length > 0
      ? params.paramOrder
      : DEFAULT_VLESS_PARAM_ORDER;
  const orderedKeys: string[] = [];
  baseOrder.forEach((k) => {
    if (map.has(k) && !orderedKeys.includes(k)) orderedKeys.push(k);
  });
  map.forEach((_v, k) => {
    if (!orderedKeys.includes(k)) orderedKeys.push(k);
  });

  const queryString = orderedKeys
    .map((k) => `${encodeURIComponent(k)}=${encodeVlessParamValue(k, map.get(k) || '')}`)
    .join('&');

  const label = encodeURIComponent(params.remark.trim() || 'KJVPN-VLESS');
  return `vless://${params.uuid.trim()}@${formattedAddr}:${params.port}/?${queryString}#${label}`;
}

export function formatVlessAccountShareText(params: {
  nom: string;
  clientNom: string;
  serverAdresse: string;
  port: number;
  host: string;
  sni: string;
  transport: 'ws' | 'tcp' | 'grpc';
  security: 'tls' | 'reality' | 'none';
  quotaGo: number;
  expirationIso: string;
  vlessUri: string;
  portalUrl?: string;
  portalLogin?: string;
  portalPassword?: string;
}): string {
  const lines = [
    `KJVPN — Compte VLESS (iPhone / compatible)`,
    `Compte : ${params.nom}`,
    `Client : ${params.clientNom}`,
    `Serveur : ${params.serverAdresse}:${params.port}`,
    `Transport : ${params.transport.toUpperCase()} · Sécurité : ${params.security.toUpperCase()}`,
  ];
  if (params.host.trim()) lines.push(`Host : ${params.host.trim()}`);
  if (params.sni.trim()) lines.push(`SNI : ${params.sni.trim()}`);
  lines.push(`Quota : ${formatGo(params.quotaGo)}`);
  lines.push(`Valide jusqu’au : ${formatDateFr(params.expirationIso)}`);
  lines.push('');
  lines.push('Lien VLESS à importer (V2Box, Streisand, Shadowrocket ou v2rayNG) :');
  lines.push(params.vlessUri);
  if (params.portalUrl) {
    lines.push('');
    lines.push('Suivre votre consommation (hors panel admin) :');
    lines.push(`Lien : ${params.portalUrl}`);
    if (params.portalLogin) lines.push(`Identifiant : ${params.portalLogin}`);
    if (params.portalPassword) lines.push(`Mot de passe : ${params.portalPassword}`);
  }
  return lines.join('\n');
}

export function generatePortalCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `KJVPN-SUIVI-${part(4)}-${part(4)}`;
}

export function buildClientPortalUrl(portalCode: string): string {
  const base = PANEL_LOGIN_URL.replace(/\/+$/, '/');
  return `${base}?suivi=${encodeURIComponent(portalCode.trim())}`;
}

export function buildPortalLoginSlug(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 24);
  return cleaned || 'client.kjvpn';
}

function bytesToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPortalPassword(
  password: string,
  existingSalt?: string
): Promise<{ salt: string; hash: string }> {
  const saltBytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(saltBytes);
  } else {
    for (let i = 0; i < saltBytes.length; i++) saltBytes[i] = Math.floor(Math.random() * 256);
  }
  const salt = existingSalt || bytesToHex(saltBytes);
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return { salt, hash: bytesToHex(digest) };
  }
  // Minimal deterministic fallback if crypto.subtle is unavailable (never returns raw password)
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return { salt, hash: `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}` };
}

export async function verifyPortalPassword(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return false;
  const computed = await hashPortalPassword(password, salt);
  return computed.hash === expectedHash;
}

export function buildVlessXrayJson(params: {
  uuid: string;
  serverAdresse: string;
  port: number;
  transport: 'ws' | 'tcp' | 'grpc';
  security: 'tls' | 'reality' | 'none';
  host?: string;
  sni?: string;
  path?: string;
  allowInsecure?: boolean;
  extraParams?: Record<string, string>;
  remark: string;
}): string {
  const cleanHost = (params.host || '').trim();
  const cleanSni = (params.sni || '').trim();
  const extra = params.extraParams || {};
  const rawPath = (params.path || '').trim();
  const cleanPath =
    params.transport === 'ws'
      ? rawPath
        ? rawPath.startsWith('/')
          ? rawPath
          : `/${rawPath}`
        : '/'
      : rawPath;

  const streamSettings: Record<string, unknown> = {
    network: params.transport,
    security: params.security,
  };

  const allowInsecureFlag =
    extra.allowInsecure !== undefined
      ? extra.allowInsecure === '1' || extra.allowInsecure.toLowerCase() === 'true'
      : Boolean(params.allowInsecure);
  const fp = extra.fp || 'chrome';
  const alpnList = extra.alpn
    ? extra.alpn
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean)
    : undefined;

  if (params.security === 'tls') {
    const tlsSettings: Record<string, unknown> = {
      serverName: cleanSni || cleanHost || params.serverAdresse.trim(),
      allowInsecure: allowInsecureFlag,
      fingerprint: fp,
    };
    if (alpnList && alpnList.length > 0) {
      tlsSettings.alpn = alpnList;
    }
    streamSettings.tlsSettings = tlsSettings;
  } else if (params.security === 'reality') {
    const realitySettings: Record<string, unknown> = {
      serverName: cleanSni || params.serverAdresse.trim(),
      fingerprint: fp,
    };
    if (extra.pbk) realitySettings.publicKey = extra.pbk;
    if (extra.sid) realitySettings.shortId = extra.sid;
    if (extra.spx) realitySettings.spiderX = extra.spx;
    streamSettings.realitySettings = realitySettings;
  }

  if (params.transport === 'ws') {
    const wsSettings: Record<string, unknown> = {
      path: cleanPath,
    };
    if (cleanHost) {
      wsSettings.headers = { Host: cleanHost };
    }
    streamSettings.wsSettings = wsSettings;
  } else if (params.transport === 'grpc') {
    const grpcSettings: Record<string, unknown> = {
      serviceName: extra.serviceName || cleanPath || 'kjvpn-grpc',
    };
    if (extra.mode) grpcSettings.multiMode = extra.mode === 'multi';
    streamSettings.grpcSettings = grpcSettings;
  } else if (params.transport === 'tcp' && (cleanHost || extra.headerType === 'http')) {
    streamSettings.tcpSettings = {
      header: {
        type: 'http',
        ...(cleanHost
          ? {
              request: {
                headers: {
                  Host: [cleanHost],
                },
              },
            }
          : {}),
      },
    };
  }

  const userObj: Record<string, unknown> = {
    id: params.uuid.trim(),
    encryption: extra.encryption || 'none',
  };
  if (extra.flow) {
    userObj.flow = extra.flow;
  }

  const config = {
    remarks: params.remark.trim() || 'KJVPN-VLESS',
    log: {
      loglevel: 'warning',
    },
    inbounds: [
      {
        tag: 'socks-in',
        port: 10808,
        listen: '127.0.0.1',
        protocol: 'socks',
        settings: { auth: 'noauth', udp: true },
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'] },
      },
      {
        tag: 'http-in',
        port: 10809,
        listen: '127.0.0.1',
        protocol: 'http',
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'] },
      },
    ],
    outbounds: [
      {
        tag: 'proxy',
        protocol: 'vless',
        settings: {
          vnext: [
            {
              address: params.serverAdresse.trim(),
              port: params.port,
              users: [userObj],
            },
          ],
        },
        streamSettings,
      },
      { tag: 'direct', protocol: 'freedom' },
      { tag: 'block', protocol: 'blackhole' },
    ],
    routing: {
      domainStrategy: 'AsIs',
      rules: [
        {
          type: 'field',
          ip: ['geoip:private'],
          outboundTag: 'direct',
        },
      ],
    },
  };

  return JSON.stringify(config, null, 2);
}

export function downloadJsonFile(filenameBase: string, content: string): void {
  const slug =
    filenameBase
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'config';
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kjvpn-${slug}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}






import type {
  AppSettings,
  RoutingConfig,
  UtlsFingerprint,
  VlessFlow,
  VlessProfile,
  VlessSecurity,
  VlessTransport,
} from '../types/vpn';

const VALID_TRANSPORTS: VlessTransport[] = ['tcp', 'ws', 'grpc', 'httpupgrade', 'xhttp', 'kcp'];
const VALID_SECURITIES: VlessSecurity[] = ['reality', 'tls', 'none'];
const VALID_FLOWS: VlessFlow[] = ['', 'xtls-rprx-vision', 'xtls-rprx-vision-udp443'];
const VALID_FPS: UtlsFingerprint[] = [
  'chrome',
  'firefox',
  'safari',
  'ios',
  'android',
  'edge',
  'random',
  'randomized',
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(uuid: string): boolean {
  return UUID_REGEX.test(uuid.trim());
}

export function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function inferCountryCode(name: string, address: string): { code: string; location: string } {
  const hay = `${name} ${address}`.toLowerCase();
  if (hay.includes('paris') || hay.includes('france') || hay.includes('.fr')) return { code: 'FR', location: 'France' };
  if (hay.includes('frankfurt') || hay.includes('francfort') || hay.includes('germany') || hay.includes('.de')) return { code: 'DE', location: 'Allemagne' };
  if (hay.includes('zurich') || hay.includes('geneva') || hay.includes('suisse') || hay.includes('.ch')) return { code: 'CH', location: 'Suisse' };
  if (hay.includes('amsterdam') || hay.includes('pays-bas') || hay.includes('.nl')) return { code: 'NL', location: 'Pays-Bas' };
  if (hay.includes('london') || hay.includes('londres') || hay.includes('.uk')) return { code: 'GB', location: 'Royaume-Uni' };
  if (hay.includes('montreal') || hay.includes('toronto') || hay.includes('canada') || hay.includes('.ca')) return { code: 'CA', location: 'Canada' };
  if (hay.includes('new york') || hay.includes('dallas') || hay.includes('miami') || hay.includes('.us')) return { code: 'US', location: 'États-Unis' };
  if (hay.includes('tokyo') || hay.includes('osaka') || hay.includes('.jp')) return { code: 'JP', location: 'Japon' };
  if (hay.includes('singapore') || hay.includes('singapour') || hay.includes('.sg')) return { code: 'SG', location: 'Singapour' };
  if (hay.includes('bruxelles') || hay.includes('brussels') || hay.includes('.be')) return { code: 'BE', location: 'Belgique' };
  if (hay.includes('madrid') || hay.includes('.es')) return { code: 'ES', location: 'Espagne' };
  if (hay.includes('milan') || hay.includes('rome') || hay.includes('.it')) return { code: 'IT', location: 'Italie' };
  return { code: 'GL', location: 'Serveur distant' };
}

export function validateProfile(profile: Partial<VlessProfile>): string[] {
  const errors: string[] = [];
  if (!profile.name?.trim()) errors.push('Le nom du profil est requis.');
  if (!profile.address?.trim()) errors.push("L'adresse du serveur (domaine ou IP) est requise.");
  const port = Number(profile.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('Le port doit être un entier entre 1 et 65535.');
  }
  if (!profile.uuid?.trim() || !isValidUuid(profile.uuid)) {
    errors.push("L'UUID VLESS est invalide (format 8-4-4-4-12 attendu).");
  }
  if (profile.security === 'reality' && !profile.publicKey?.trim()) {
    errors.push('La clé publique Reality (pbk) est requise quand la sécurité est Reality.');
  }
  if (profile.flow === 'xtls-rprx-vision' && profile.transport !== 'tcp') {
    errors.push('Le flux xtls-rprx-vision requiert le transport TCP.');
  }
  if (profile.security === 'reality' && !profile.sni?.trim()) {
    errors.push('Le SNI cible est recommandé et requis pour Reality.');
  }
  return errors;
}

/**
 * Parses a standard vless:// URI into a VlessProfile object.
 */
export function parseVlessUri(rawUri: string): { profile?: VlessProfile; error?: string } {
  const trimmed = rawUri.trim();
  if (!trimmed.toLowerCase().startsWith('vless://')) {
    return { error: "L'URI doit commencer par vless://" };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { error: "Format d'URL VLESS invalide." };
  }

  const uuid = decodeURIComponent(url.username || '').trim();
  if (!isValidUuid(uuid)) {
    return { error: `UUID VLESS invalide : "${uuid || '(vide)'}".` };
  }

  const address = url.hostname.replace(/^\[|\]$/g, '');
  if (!address) {
    return { error: 'Adresse serveur manquante.' };
  }

  const port = url.port ? Number(url.port) : 443;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { error: `Port invalide : ${url.port}.` };
  }

  const p = url.searchParams;
  const rawType = (p.get('type') || 'tcp').toLowerCase();
  const transport: VlessTransport = VALID_TRANSPORTS.includes(rawType as VlessTransport)
    ? (rawType as VlessTransport)
    : 'tcp';

  const rawSec = (p.get('security') || 'none').toLowerCase();
  const security: VlessSecurity = VALID_SECURITIES.includes(rawSec as VlessSecurity)
    ? (rawSec as VlessSecurity)
    : 'none';

  const rawFlow = p.get('flow') || '';
  const flow: VlessFlow = VALID_FLOWS.includes(rawFlow as VlessFlow)
    ? (rawFlow as VlessFlow)
    : '';

  const rawFp = (p.get('fp') || 'chrome').toLowerCase();
  const fingerprint: UtlsFingerprint = VALID_FPS.includes(rawFp as UtlsFingerprint)
    ? (rawFp as UtlsFingerprint)
    : 'chrome';

  let remark = '';
  try {
    remark = url.hash ? decodeURIComponent(url.hash.slice(1)).trim() : '';
  } catch {
    remark = url.hash ? url.hash.slice(1).trim() : '';
  }

  const finalName = remark || `${address}:${port}`;
  const inferred = inferCountryCode(finalName, address);

  const profile: VlessProfile = {
    id: `vless_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: finalName,
    countryCode: inferred.code,
    location: inferred.location,
    address,
    port,
    uuid,
    encryption: p.get('encryption') || 'none',
    flow,
    transport,
    security,
    sni: p.get('sni') || p.get('peer') || '',
    fingerprint,
    alpn: p.get('alpn') || '',
    allowInsecure: p.get('allowInsecure') === '1' || p.get('allowInsecure') === 'true',
    publicKey: p.get('pbk') || '',
    shortId: p.get('sid') || '',
    spiderX: p.get('spx') || '',
    path: p.get('path') || '/',
    host: p.get('host') || '',
    serviceName: p.get('serviceName') || '',
    headerType: p.get('headerType') === 'http' ? 'http' : 'none',
    mode: p.get('mode') || 'gun',
    isDemo: false,
    lastLatencyMs: null,
    lastTestedAt: null,
    createdAt: Date.now(),
  };

  return { profile };
}

/**
 * Serializes a VlessProfile into a standard vless:// URI compatible with v2rayNG, NekoBox, Hiddify, Happ.
 */
export function buildVlessUri(profile: VlessProfile): string {
  const host = profile.address.includes(':') && !profile.address.startsWith('[')
    ? `[${profile.address}]`
    : profile.address;
  const params = new URLSearchParams();

  params.set('encryption', profile.encryption || 'none');
  if (profile.flow) params.set('flow', profile.flow);
  params.set('security', profile.security);

  if (profile.security === 'tls' || profile.security === 'reality') {
    if (profile.sni) params.set('sni', profile.sni);
    if (profile.fingerprint) params.set('fp', profile.fingerprint);
    if (profile.security === 'tls' && profile.alpn) params.set('alpn', profile.alpn);
    if (profile.security === 'tls' && profile.allowInsecure) params.set('allowInsecure', '1');
  }

  if (profile.security === 'reality') {
    if (profile.publicKey) params.set('pbk', profile.publicKey);
    if (profile.shortId) params.set('sid', profile.shortId);
    if (profile.spiderX) params.set('spx', profile.spiderX);
  }

  params.set('type', profile.transport);

  if (profile.transport === 'tcp' && profile.headerType === 'http') {
    params.set('headerType', 'http');
    if (profile.host) params.set('host', profile.host);
    if (profile.path) params.set('path', profile.path);
  } else if (profile.transport === 'ws' || profile.transport === 'httpupgrade' || profile.transport === 'xhttp') {
    if (profile.host) params.set('host', profile.host);
    if (profile.path) params.set('path', profile.path);
  } else if (profile.transport === 'grpc') {
    if (profile.serviceName) params.set('serviceName', profile.serviceName);
    params.set('mode', profile.mode || 'gun');
  }

  const fragment = encodeURIComponent(profile.name.trim() || `${profile.address}:${profile.port}`);
  return `vless://${encodeURIComponent(profile.uuid.trim())}@${host}:${profile.port}?${params.toString()}#${fragment}`;
}

/**
 * Decodes either plain multi-line vless:// URIs or a Base64-encoded subscription body.
 */
export function parseSubscriptionInput(input: string): {
  profiles: VlessProfile[];
  errors: string[];
} {
  let content = input.trim();
  const profiles: VlessProfile[] = [];
  const errors: string[] = [];

  if (!content) {
    return { profiles, errors: ['Collez au moins un lien vless:// ou un abonnement Base64.'] };
  }

  if (!content.toLowerCase().includes('vless://')) {
    try {
      const normalized = content.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
      const decoded = atob(normalized);
      if (decoded.toLowerCase().includes('vless://')) {
        content = decoded;
      }
    } catch {
      return {
        profiles,
        errors: ['Aucun lien vless:// détecté et le contenu Base64 est invalide.'],
      };
    }
  }

  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  lines.forEach((line, index) => {
    if (!line.toLowerCase().startsWith('vless://')) {
      return;
    }
    const res = parseVlessUri(line);
    if (res.profile) {
      profiles.push(res.profile);
    } else if (res.error) {
      errors.push(`Ligne ${index + 1} : ${res.error}`);
    }
  });

  if (profiles.length === 0 && errors.length === 0) {
    errors.push('Aucun lien vless:// valide trouvé dans le texte saisi.');
  }

  return { profiles, errors };
}

/**
 * Generates a valid Xray-core JSON configuration suitable for Android libXray / libv2ray.
 */
export function buildXrayConfig(
  profile: VlessProfile,
  routing: RoutingConfig,
  settings: AppSettings
): Record<string, unknown> {
  const streamSettings: Record<string, unknown> = {
    network: profile.transport,
    security: profile.security,
  };

  if (profile.security === 'tls') {
    streamSettings.tlsSettings = {
      serverName: profile.sni || profile.address,
      allowInsecure: profile.allowInsecure,
      fingerprint: profile.fingerprint || 'chrome',
      ...(profile.alpn
        ? {
            alpn: profile.alpn
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : {}),
    };
  } else if (profile.security === 'reality') {
    streamSettings.realitySettings = {
      show: false,
      fingerprint: profile.fingerprint || 'chrome',
      serverName: profile.sni || profile.address,
      publicKey: profile.publicKey,
      shortId: profile.shortId || '',
      spiderX: profile.spiderX || '/',
    };
  }

  if (profile.transport === 'tcp') {
    streamSettings.tcpSettings =
      profile.headerType === 'http'
        ? {
            header: {
              type: 'http',
              request: {
                path: [profile.path || '/'],
                headers: profile.host ? { Host: [profile.host] } : {},
              },
            },
          }
        : { header: { type: 'none' } };
  } else if (profile.transport === 'ws') {
    streamSettings.wsSettings = {
      path: profile.path || '/',
      ...(profile.host ? { host: profile.host } : {}),
    };
  } else if (profile.transport === 'grpc') {
    streamSettings.grpcSettings = {
      serviceName: profile.serviceName || '',
      multiMode: profile.mode === 'multi',
    };
  } else if (profile.transport === 'httpupgrade') {
    streamSettings.httpupgradeSettings = {
      path: profile.path || '/',
      ...(profile.host ? { host: profile.host } : {}),
    };
  } else if (profile.transport === 'xhttp') {
    streamSettings.xhttpSettings = {
      path: profile.path || '/',
      ...(profile.host ? { host: profile.host } : {}),
      mode: profile.mode || 'auto',
    };
  }

  if (settings.enableFragment) {
    streamSettings.sockopt = {
      dialerProxy: 'fragment',
    };
  }

  const outbounds: Record<string, unknown>[] = [
    {
      tag: 'proxy',
      protocol: 'vless',
      settings: {
        vnext: [
          {
            address: profile.address,
            port: profile.port,
            users: [
              {
                id: profile.uuid,
                encryption: profile.encryption || 'none',
                ...(profile.flow ? { flow: profile.flow } : {}),
              },
            ],
          },
        ],
      },
      streamSettings,
      mux: {
        enabled: settings.enableMux && !profile.flow,
        concurrency: settings.enableMux && !profile.flow ? settings.muxConcurrency : -1,
      },
    },
    {
      tag: 'direct',
      protocol: 'freedom',
      settings: {
        domainStrategy: settings.ipv6Enabled ? 'UseIP' : 'UseIPv4',
      },
    },
    {
      tag: 'block',
      protocol: 'blackhole',
      settings: {
        response: { type: 'http' },
      },
    },
  ];

  if (settings.enableFragment) {
    outbounds.push({
      tag: 'fragment',
      protocol: 'freedom',
      settings: {
        fragment: {
          packets: 'tlshello',
          length: settings.fragmentLength || '100-200',
          interval: settings.fragmentInterval || '10-20',
        },
      },
    });
  }

  const rules: Record<string, unknown>[] = [
    {
      type: 'field',
      inboundTag: ['socks-in', 'http-in'],
      port: '53',
      outboundTag: 'dns-out',
    },
  ];

  outbounds.push({
    tag: 'dns-out',
    protocol: 'dns',
  });

  if (routing.blockAds) {
    rules.push({
      type: 'field',
      domain: ['geosite:category-ads-all'],
      outboundTag: 'block',
    });
  }

  if (routing.mode === 'bypass-lan' || routing.mode === 'custom') {
    rules.push({
      type: 'field',
      ip: ['geoip:private'],
      outboundTag: 'direct',
    });
    rules.push({
      type: 'field',
      domain: ['geosite:private'],
      outboundTag: 'direct',
    });
  }

  if (routing.mode === 'custom') {
    const grouped: Record<'direct' | 'proxy' | 'block', { domains: string[]; ips: string[] }> = {
      direct: { domains: [], ips: [] },
      proxy: { domains: [], ips: [] },
      block: { domains: [], ips: [] },
    };

    for (const rule of routing.customRules) {
      if (!rule.value.trim()) continue;
      if (rule.type === 'domain') {
        grouped[rule.outbound].domains.push(rule.value.trim());
      } else {
        grouped[rule.outbound].ips.push(rule.value.trim());
      }
    }

    (['block', 'direct', 'proxy'] as const).forEach((outboundTag) => {
      if (grouped[outboundTag].domains.length > 0) {
        rules.push({
          type: 'field',
          domain: grouped[outboundTag].domains,
          outboundTag,
        });
      }
      if (grouped[outboundTag].ips.length > 0) {
        rules.push({
          type: 'field',
          ip: grouped[outboundTag].ips,
          outboundTag,
        });
      }
    });
  }

  rules.push({
    type: 'field',
    network: 'tcp,udp',
    outboundTag: 'proxy',
  });

  const dnsServers: unknown[] = [
    routing.remoteDns || 'https+local://1.1.1.1/dns-query',
    {
      address: routing.localDns || '223.5.5.5',
      port: 53,
      domains: ['geosite:private'],
    },
  ];

  if (routing.fakeDns) {
    dnsServers.unshift('fakedns');
  }

  return {
    log: {
      loglevel: settings.logLevel,
    },
    dns: {
      queryStrategy: settings.ipv6Enabled ? 'UseIP' : 'UseIPv4',
      servers: dnsServers,
    },
    inbounds: [
      {
        tag: 'socks-in',
        listen: '127.0.0.1',
        port: settings.socksPort,
        protocol: 'socks',
        settings: {
          auth: 'noauth',
          udp: true,
        },
        sniffing: {
          enabled: settings.sniffingEnabled,
          destOverride: routing.fakeDns ? ['http', 'tls', 'quic', 'fakedns'] : ['http', 'tls', 'quic'],
          routeOnly: true,
        },
      },
      {
        tag: 'http-in',
        listen: '127.0.0.1',
        port: settings.httpPort,
        protocol: 'http',
        settings: {
          allowTransparent: false,
        },
      },
    ],
    outbounds,
    routing: {
      domainStrategy: 'IPIfNonMatch',
      rules,
    },
  };
}

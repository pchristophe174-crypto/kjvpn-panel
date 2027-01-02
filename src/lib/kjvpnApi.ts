import type { KjvpnRole } from '../types/kjvpn';

export interface KjvpnAuthUser {
  id: string | number;
  email: string;
  nom: string;
  role: KjvpnRole;
  rawRole: string;
  isPreview?: boolean;
}

export function isLiveKjvpnDomain(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname.toLowerCase();
  return host === 'kjvpn.kjfbtech.xyz' || host.endsWith('.kjfbtech.xyz');
}

export function getKjvpnApiBase(): string {
  const fromEnv = (import.meta.env.VITE_KJVPN_API_URL as string | undefined)?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host.includes('kjvpn.kjfbtech.xyz')) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }
  return 'https://kjvpn.kjfbtech.xyz:8443';
}

export function normalizeKjvpnRole(rawRole: unknown): KjvpnRole {
  const clean = String(rawRole || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (clean === 'admin' || clean === 'super_admin' || clean === 'superadmin') {
    return 'admin';
  }
  if (clean === 'subadmin' || clean === 'sous_admin' || clean === 'sousadmin') {
    return 'subadmin';
  }
  return 'reseller';
}

function parseUser(raw: unknown): KjvpnAuthUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const email = typeof obj.email === 'string' ? obj.email : '';
  const nom = typeof obj.nom === 'string' && obj.nom.trim() ? obj.nom.trim() : email || 'Utilisateur';
  const rawRole = typeof obj.role === 'string' ? obj.role : 'revendeur';
  if (obj.id === undefined && !email) return null;
  return {
    id: (obj.id as string | number) ?? email,
    email,
    nom,
    role: normalizeKjvpnRole(rawRole),
    rawRole,
  };
}

export async function kjvpnFetchJson<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const url = `${getKjvpnApiBase()}${path.startsWith('/') ? path : `/${path}`}`;
  try {
    const res = await fetch(url, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      const msg =
        (parsed && typeof parsed.erreur === 'string' && parsed.erreur) ||
        (parsed && typeof parsed.error === 'string' && parsed.error) ||
        `Erreur serveur (${res.status})`;
      return { ok: false, status: res.status, data: null, error: msg };
    }
    return { ok: true, status: res.status, data: (parsed as T) ?? null };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Impossible de joindre le serveur KJVPN. Vérifiez votre connexion.',
    };
  }
}

export async function kjvpnAuthMe(): Promise<KjvpnAuthUser | null> {
  const res = await kjvpnFetchJson<{ utilisateur?: unknown; user?: unknown }>('/api/auth/me', {
    method: 'GET',
  });
  if (!res.ok || !res.data) return null;
  return parseUser(res.data.utilisateur ?? res.data.user ?? res.data);
}

export async function kjvpnLogin(
  identifier: string,
  password: string
): Promise<{ user: KjvpnAuthUser | null; error?: string }> {
  const email = identifier.trim().toLowerCase();
  if (!email || !password) {
    return { user: null, error: 'Veuillez saisir votre identifiant et votre mot de passe.' };
  }
  const res = await kjvpnFetchJson<{ succes?: boolean; utilisateur?: unknown; erreur?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({
        email,
        identifiant: email,
        mot_de_passe: password,
      }),
    }
  );
  if (!res.ok || !res.data?.succes) {
    return { user: null, error: res.error || res.data?.erreur || 'Identifiants invalides.' };
  }
  const user = parseUser(res.data.utilisateur);
  if (!user) {
    return { user: null, error: 'Réponse utilisateur invalide du serveur.' };
  }
  return { user };
}

export async function kjvpnLogout(): Promise<void> {
  await kjvpnFetchJson('/api/auth/logout', { method: 'POST' });
}

function extractRows(payload: unknown, keys: string[]): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  for (const key of keys) {
    if (Array.isArray(obj[key])) return obj[key] as Record<string, unknown>[];
  }
  if (Array.isArray(obj.donnees)) return obj.donnees as Record<string, unknown>[];
  return [];
}

function asKind(val: unknown): 'vless' | 'udp' | 'payload' | 'ssh' {
  const s = String(val || '').toLowerCase();
  if (s.includes('udp') || s.includes('zivpn')) return 'udp';
  if (s.includes('payload')) return 'payload';
  if (s.includes('ssh')) return 'ssh';
  return 'vless';
}

function asProtocol(val: unknown): 'tcp' | 'ws' | 'grpc' | 'udp' | 'payload' | 'ssh' {
  const s = String(val || '').toLowerCase();
  if (s === 'ws' || s === 'websocket') return 'ws';
  if (s === 'grpc') return 'grpc';
  if (s.includes('udp') || s.includes('zivpn')) return 'udp';
  if (s.includes('payload')) return 'payload';
  if (s.includes('ssh')) return 'ssh';
  return 'tcp';
}

function asSecurity(val: unknown): 'reality' | 'tls' | 'none' {
  const s = String(val || '').toLowerCase();
  if (s === 'reality') return 'reality';
  if (s === 'tls') return 'tls';
  return 'none';
}

export interface KjvpnLiveSnapshot {
  loadedCount: number;
  failedEndpoints: string[];
  patch: Partial<import('../types/kjvpn').KjvpnState>;
}

export async function fetchLiveKjvpnSnapshot(): Promise<KjvpnLiveSnapshot> {
  const [
    clientsRes,
    subsRes,
    devicesRes,
    serversRes,
    servicesRes,
    vouchersRes,
    historyRes,
    vlessRes,
    bwRes,
  ] = await Promise.all([
    kjvpnFetchJson('/api/clients', { method: 'GET' }),
    kjvpnFetchJson('/api/abonnements', { method: 'GET' }),
    kjvpnFetchJson('/api/appareils', { method: 'GET' }),
    kjvpnFetchJson('/api/serveurs', { method: 'GET' }),
    kjvpnFetchJson('/api/services-vpn', { method: 'GET' }),
    kjvpnFetchJson('/api/vouchers', { method: 'GET' }),
    kjvpnFetchJson('/api/historique', { method: 'GET' }),
    kjvpnFetchJson('/api/vless-accounts', { method: 'GET' }),
    kjvpnFetchJson('/api/stats/bandwidth', { method: 'GET' }),
  ]);

  const failedEndpoints: string[] = [];
  let loadedCount = 0;
  const patch: Partial<import('../types/kjvpn').KjvpnState> = {};

  if (vlessRes.ok) {
    loadedCount++;
    const rows = extractRows(vlessRes.data, ['comptes', 'vlessAccounts', 'rows']);
    patch.vlessAccounts = mapVlessAccountRows(rows);
  }

  if (bwRes.ok) {
    const rows = extractRows(bwRes.data, ['series', 'bandwidth', 'rows']);
    patch.bandwidthSeries = rows.map((r) => ({
      label: String(r.label ?? r.day ?? r.date ?? ''),
      go: Math.max(0, Number(r.go ?? r.used_go ?? r.usedGo ?? 0)),
    }));
  }

  if (clientsRes.ok) {
    loadedCount++;
    const rows = extractRows(clientsRes.data, ['clients', 'rows']);
    patch.clients = rows.map((r) => ({
      id: String(r.id ?? ''),
      nom: String(r.nom ?? 'Client'),
      telephone: String(r.telephone ?? ''),
      statut: String(r.statut ?? 'actif').toLowerCase() === 'actif' ? 'actif' : 'suspendu',
      resellerId: null,
      createdAt: String(r.date_creation ?? ''),
    }));
  } else if (clientsRes.status !== 403) {
    failedEndpoints.push('clients');
  }

  if (subsRes.ok) {
    loadedCount++;
    const rows = extractRows(subsRes.data, ['abonnements', 'subscriptions', 'rows']);
    patch.subscriptions = rows.map((r) => {
      const total = Number(r.quota_total ?? r.quota_total_go ?? 0);
      const rest = Number(r.quota_restant ?? r.quota_restant_go ?? 0);
      return {
        id: String(r.id ?? ''),
        clientId: String(r.client_id ?? ''),
        planId: r.forfait_id ? String(r.forfait_id) : null,
        planNom: String(r.forfait_nom ?? r.nom ?? 'Forfait'),
        quotaInitialGo: Number.isFinite(total) ? total : 0,
        quotaRestantGo: Number.isFinite(rest) ? rest : 0,
        expiration: String(r.expiration ?? ''),
        statut: String(r.statut ?? 'actif').toLowerCase() === 'actif' ? 'actif' : 'suspendu',
        resellerId: null,
      };
    });
  } else if (subsRes.status !== 403) {
    failedEndpoints.push('abonnements');
  }

  if (devicesRes.ok) {
    loadedCount++;
    const rows = extractRows(devicesRes.data, ['appareils', 'devices', 'rows']);
    patch.devices = rows.map((r) => ({
      id: String(r.id ?? ''),
      clientId: String(r.client_id ?? ''),
      nom: String(r.nom ?? 'Appareil'),
      identifiant: String(r.appareil_uid ?? r.id ?? ''),
      statut: String(r.statut ?? 'autorise').toLowerCase() === 'autorise' ? 'autorise' : 'bloque',
      createdAt: String(r.date_creation ?? ''),
    }));
  } else if (devicesRes.status !== 403) {
    failedEndpoints.push('appareils');
  }

  if (serversRes.ok) {
    loadedCount++;
    const rows = extractRows(serversRes.data, ['serveurs', 'servers', 'rows']);
    patch.servers = rows.map((r) => {
      const kind = asKind(r.type_protocole ?? r.protocole);
      const protocole = asProtocol(r.transport ?? r.protocole);
      const securite = asSecurity(r.securite);
      return {
        id: String(r.id ?? ''),
        nom: String(r.nom ?? 'Serveur'),
        domaine: String(r.adresse ?? r.domaine ?? ''),
        port: Number(r.port ?? 443),
        kind,
        protocole,
        securite,
        sni: String(r.sni ?? ''),
        path: r.chemin ? String(r.chemin) : undefined,
        hostHeader: r.host_ws ? String(r.host_ws) : undefined,
        udpPortRange: r.plage_ports_udp ? String(r.plage_ports_udp) : undefined,
        udpObfs: r.obfs_udp ? String(r.obfs_udp) : undefined,
        customPayload: r.payload_perso ? String(r.payload_perso) : undefined,
        sshUsername: r.utilisateur_ssh ? String(r.utilisateur_ssh) : undefined,
        hasPassword: Boolean(r.mot_de_passe_configure ?? r.secret_chiffre),
        chargePct: 0,
        enLigne: String(r.statut ?? 'actif').toLowerCase() !== 'hors_ligne' &&
          String(r.statut ?? 'actif').toLowerCase() !== 'inactif',
        expiration: '',
        typeLabel: String(r.type_protocole ?? r.protocole ?? 'VLESS').toUpperCase(),
      };
    });
  } else if (serversRes.status !== 403) {
    failedEndpoints.push('serveurs');
  }

  if (servicesRes.ok) {
    loadedCount++;
    const rows = extractRows(servicesRes.data, ['services', 'services_vpn', 'rows']);
    patch.services = rows.map((r) => ({
      id: String(r.id ?? ''),
      nom: String(r.nom ?? 'Service'),
      categorie: String(r.reseau_vise ?? r.categorie ?? 'Général'),
      domaine: String(r.domaine ?? r.hote ?? r.adresse ?? ''),
      port: Number(r.port ?? 443) || 443,
      protocole: asProtocol(r.protocole),
      actif: String(r.statut ?? 'actif').toLowerCase() !== 'inactif',
    }));
  } else if (servicesRes.status !== 403) {
    failedEndpoints.push('services-vpn');
  }

  if (vouchersRes.ok) {
    loadedCount++;
    const rows = extractRows(vouchersRes.data, ['vouchers', 'rows']);
    patch.vouchers = rows.map((r) => {
      const rawStatut = String(r.statut ?? 'disponible').toLowerCase();
      const statut: 'disponible' | 'utilise' | 'revoque' =
        rawStatut === 'utilise'
          ? 'utilise'
          : rawStatut === 'revoque'
            ? 'revoque'
            : 'disponible';
      return {
        id: String(r.id ?? ''),
        code: String(r.code ?? ''),
        type: 'standard',
        planNom: `${Number(r.volume_go ?? 0)} Go · ${Number(r.duree_jours ?? 0)} j`,
        volumeGo: Number(r.volume_go ?? 0),
        dureeJours: Number(r.duree_jours ?? 0),
        prixFcfa: 0,
        statut,
        createdAt: String(r.date_creation ?? ''),
      };
    });
  } else if (vouchersRes.status !== 403) {
    failedEndpoints.push('vouchers');
  }

  if (historyRes.ok) {
    loadedCount++;
    const rows = extractRows(historyRes.data, ['historique', 'history', 'rows']);
    patch.history = rows.map((r) => ({
      id: String(r.id ?? ''),
      operation: String(r.operation ?? 'Action'),
      description: String(r.description ?? ''),
      acteur: 'VPS',
      date: String(r.date_creation ?? ''),
      resellerId: null,
    }));
  } else if (historyRes.status !== 403) {
    failedEndpoints.push('historique');
  }

  return { loadedCount, failedEndpoints, patch };
}

export interface VlessAccountSyncLine {
  id: string;
  label: string;
  serverAdresse?: string;
  port?: number;
  sni?: string;
  uuidMasked: string;
  usedGo?: number;
  rawUuid?: string;
}

export interface VlessAccountSyncPayload {
  id: string;
  nom: string;
  clientNom: string;
  portalCode: string;
  portalLogin: string;
  portalPassword?: string;
  portalSalt?: string;
  portalHash?: string;
  quotaGo: number;
  quotaUsedGo?: number;
  expiration: string;
  statut: 'actif' | 'suspendu';
  serverId?: string | null;
  serverNom?: string;
  host?: string;
  transport?: 'ws' | 'tcp' | 'grpc';
  security?: 'tls' | 'reality' | 'none';
  path?: string;
  whatsappUrl?: string;
  lines: VlessAccountSyncLine[];
  replaceUuids?: boolean;
}

export async function syncCreateVlessAccount(
  payload: VlessAccountSyncPayload
): Promise<{ ok: boolean; xraySynced?: boolean; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; xraySynced?: boolean; erreur?: string }>(
    '/api/vless-accounts',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    return { ok: false, error: res.error || 'Synchronisation VPS échouée.' };
  }
  return { ok: true, xraySynced: Boolean(res.data?.xraySynced) };
}

export async function syncUpdateVlessAccount(
  id: string,
  payload: Partial<VlessAccountSyncPayload>
): Promise<{ ok: boolean; xraySynced?: boolean; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; xraySynced?: boolean; erreur?: string }>(
    `/api/vless-accounts/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    return { ok: false, error: res.error || 'Mise à jour VPS échouée.' };
  }
  return { ok: true, xraySynced: Boolean(res.data?.xraySynced) };
}

export async function syncDeleteVlessAccount(
  id: string
): Promise<{ ok: boolean; xraySynced?: boolean; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; xraySynced?: boolean; erreur?: string }>(
    `/api/vless-accounts/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  if (!res.ok) {
    return { ok: false, error: res.error || 'Suppression VPS échouée.' };
  }
  return { ok: true, xraySynced: Boolean(res.data?.xraySynced) };
}

export interface ServerSyncPayload {
  nom: string;
  adresse: string;
  pays?: string;
  protocole: string;
  type_protocole: string;
  port: number;
  transport?: string | null;
  securite?: string | null;
  sni?: string | null;
  host_ws?: string | null;
  chemin?: string | null;
  plage_ports_udp?: string | null;
  obfs_udp?: string | null;
  payload_perso?: string | null;
  utilisateur_ssh?: string | null;
  mot_de_passe?: string | null;
}

export async function syncCreateServer(
  payload: ServerSyncPayload
): Promise<{ ok: boolean; id?: string; error?: string }> {
  const res = await kjvpnFetchJson<{ id?: string; succes?: boolean; erreur?: string }>(
    '/api/serveurs',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    return { ok: false, error: res.error || 'Enregistrement serveur VPS échoué.' };
  }
  return { ok: true, id: res.data?.id ? String(res.data.id) : undefined };
}

export async function syncUpdateServer(
  id: string,
  payload: Partial<ServerSyncPayload>
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; erreur?: string }>(
    `/api/serveurs/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    return { ok: false, status: res.status, error: res.error || 'Mise à jour serveur VPS échouée.' };
  }
  return { ok: true };
}

export async function syncDeleteServer(
  id: string
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; erreur?: string }>(
    `/api/serveurs/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  if (!res.ok) {
    return { ok: false, status: res.status, error: res.error || 'Suppression serveur VPS échouée.' };
  }
  return { ok: true };
}

export interface ServiceSyncPayload {
  nom: string;
  categorie: string;
  domaine: string;
  port: number;
  protocole: string;
  statut: 'actif' | 'inactif';
}

export async function syncCreateService(
  payload: ServiceSyncPayload
): Promise<{ ok: boolean; id?: string; error?: string }> {
  const res = await kjvpnFetchJson<{ id?: string; service?: { id?: string }; succes?: boolean; erreur?: string }>(
    '/api/services-vpn',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    return { ok: false, error: res.error || 'Enregistrement du service VPS échoué.' };
  }
  const returnedId = res.data?.id ?? res.data?.service?.id;
  return { ok: true, id: returnedId ? String(returnedId) : undefined };
}

export async function syncUpdateService(
  id: string,
  payload: Partial<ServiceSyncPayload>
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; erreur?: string }>(
    `/api/services-vpn/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    return { ok: false, status: res.status, error: res.error || 'Mise à jour du service VPS échouée.' };
  }
  return { ok: true };
}

export async function syncDeleteService(
  id: string
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const res = await kjvpnFetchJson<{ succes?: boolean; erreur?: string }>(
    `/api/services-vpn/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  if (!res.ok) {
    return { ok: false, status: res.status, error: res.error || 'Suppression du service VPS échouée.' };
  }
  return { ok: true };
}

function mapVlessAccountRows(
  rows: Record<string, unknown>[]
): import('../types/kjvpn').KjvpnVlessAccount[] {
  return rows.map((r) => {
    const linesRaw = Array.isArray(r.lines) ? (r.lines as Record<string, unknown>[]) : [];
    const lines = linesRaw.map((l, idx) => ({
      id: String(l.id ?? `${String(r.id ?? 'vla')}_l${idx + 1}`),
      label: String(l.label ?? `Opérateur ${idx + 1}`),
      serverAdresse: String(l.serverAdresse ?? ''),
      port: Number(l.port ?? 443),
      sni: String(l.sni ?? ''),
      uuidMasked: String(l.uuidMasked ?? '••••-••••'),
      usedGo: Number(l.usedGo ?? 0),
      online: Boolean(l.online),
      lastSeenAt: typeof l.lastSeenAt === 'string' ? l.lastSeenAt : null,
      speedKbps: Number(l.speedKbps ?? 0),
    }));
    const firstLine = lines[0];
    return {
      id: String(r.id ?? ''),
      nom: String(r.nom ?? 'Compte VLESS'),
      clientId: null,
      clientNom: String(r.clientNom ?? 'Client libre'),
      serverId: r.serverId ? String(r.serverId) : null,
      serverNom: String(r.serverNom ?? ''),
      serverAdresse: firstLine?.serverAdresse ?? '',
      port: firstLine?.port ?? 443,
      transport:
        asProtocol(r.transport) === 'grpc'
          ? 'grpc'
          : asProtocol(r.transport) === 'tcp'
            ? 'tcp'
            : 'ws',
      security: asSecurity(r.security),
      path: r.path ? String(r.path) : undefined,
      host: String(r.host ?? ''),
      sni: firstLine?.sni ?? '',
      uuidMasked: firstLine?.uuidMasked ?? '••••-••••',
      lines: lines.length > 0 ? lines : undefined,
      quotaGo: Number(r.quotaGo ?? 0),
      quotaUsedGo: Number(r.quotaUsedGo ?? 0),
      online: Boolean(r.online) || lines.some((l) => l.online),
      lastSeenAt: typeof r.lastSeenAt === 'string' ? r.lastSeenAt : null,
      speedKbps:
        Number(r.speedKbps ?? 0) ||
        lines.reduce((sum, l) => sum + (Number(l.speedKbps) || 0), 0),
      expiration: String(r.expiration ?? ''),
      statut: String(r.statut ?? 'actif').toLowerCase() === 'suspendu' ? 'suspendu' : 'actif',
      ownerRole:
        r.ownerRole || r.owner_role ? normalizeKjvpnRole(r.ownerRole ?? r.owner_role) : 'admin',
      portalCode: String(r.portalCode ?? ''),
      portalLogin: String(r.portalLogin ?? ''),
      hasPortalPassword: true,
      createdAt: String(r.createdAt ?? ''),
    };
  });
}

export async function fetchLiveVlessAccounts(): Promise<
  import('../types/kjvpn').KjvpnVlessAccount[] | null
> {
  const res = await kjvpnFetchJson('/api/vless-accounts', { method: 'GET' });
  if (!res.ok) return null;
  const rows = extractRows(res.data, ['comptes', 'vlessAccounts', 'rows']);
  return mapVlessAccountRows(rows);
}

export async function fetchLiveBandwidthSeries(): Promise<
  { label: string; go: number }[] | null
> {
  const res = await kjvpnFetchJson('/api/stats/bandwidth', { method: 'GET' });
  if (!res.ok) return null;
  const rows = extractRows(res.data, ['series', 'bandwidth', 'rows']);
  return rows.map((r) => ({
    label: String(r.label ?? r.day ?? r.date ?? ''),
    go: Math.max(0, Number(r.go ?? r.used_go ?? r.usedGo ?? 0)),
  }));
}





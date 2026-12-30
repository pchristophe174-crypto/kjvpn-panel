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
  { key: 'vouchers', label: 'Vouchers', desc: 'Générer ou révoquer des codes de recharge', sensitive: true },
  { key: 'campaigns', label: 'Campagnes', desc: 'Créer ou activer des campagnes promo', sensitive: true },
  { key: 'settings', label: 'Paramètres système', desc: 'Accès aux réglages avancés du panel', sensitive: true },
];

export const SUBADMIN_PRESETS: Record<'80' | '90' | '100', KjvpnSubAdminPermissions> = {
  '80': {
    resellers: true,
    clients: true,
    subscriptions: true,
    devices: true,
    plans: true,
    services: true,
    servers: false,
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
    vouchers: true,
    campaigns: true,
    settings: true,
  },
};

export function computeSubAdminAccessPct(perms: KjvpnSubAdminPermissions): number {
  const keys = SUBADMIN_PERMISSION_KEYS.map((k) => k.key);
  const enabled = keys.filter((k) => Boolean(perms[k])).length;
  return Math.round((enabled / keys.length) * 100);
}

export function getServerKind(proto?: ServerProtocol | ServerKind): ServerKind {
  if (proto === 'udp' || proto === 'payload' || proto === 'ssh') return proto;
  return 'vless';
}

export const KJVPN_STORAGE_KEY = 'kjvpn_panel_state_v1';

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
  return `KJVPN-${part(4)}-${part(4)}-${part(4)}`;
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
    activeResellerId: 'res_1',
    activeSubAdminId: 'sadm_1',
    subAdmins: [
      {
        id: 'sadm_1',
        identifiant: 'coord.nord',
        nom: 'Sous-Admin Nord',
        telephone: '+223 70 11 22 33',
        statut: 'actif',
        expiration: daysFromNow(60),
        permissions: { ...SUBADMIN_PRESETS['80'] },
        createdAt: daysAgo(12),
      },
    ],
    bandwidthSeries: [
      { label: '01', go: 82 },
      { label: '03', go: 118 },
      { label: '05', go: 96 },
      { label: '07', go: 145 },
      { label: '09', go: 129 },
      { label: '11', go: 174 },
      { label: '13', go: 162 },
      { label: '15', go: 214 },
      { label: '17', go: 188 },
      { label: '19', go: 232 },
      { label: '21', go: 205 },
      { label: '23', go: 248 },
      { label: '25', go: 221 },
      { label: '27', go: 264 },
      { label: '29', go: 292 },
    ],
    resellers: [
      {
        id: 'res_1',
        identifiant: 'mali.net',
        nom: 'Boutique Bamako',
        telephone: '+223 76 12 34 56',
        quotaTotalGo: 500,
        quotaUtiliseGo: 214.5,
        statut: 'actif',
        expiration: daysFromNow(28),
        allowedProtocols: ['vless', 'udp'],
        subAdminId: 'sadm_1',
      },
      {
        id: 'res_2',
        identifiant: 'dakar.pro',
        nom: 'Kiosque Plateau',
        telephone: '+221 77 450 21 09',
        quotaTotalGo: 300,
        quotaUtiliseGo: 118.25,
        statut: 'actif',
        expiration: daysFromNow(14),
        allowedProtocols: ['vless'],
      },
      {
        id: 'res_3',
        identifiant: 'abidjan.hub',
        nom: 'Réseau Cocody',
        telephone: '+225 07 88 90 12 34',
        quotaTotalGo: 250,
        quotaUtiliseGo: 242,
        statut: 'actif',
        expiration: daysFromNow(3),
        allowedProtocols: ['vless', 'payload', 'ssh'],
      },
    ],
    clients: [
      {
        id: 'cli_1',
        nom: 'Amadou Diallo',
        telephone: '+223 70 11 22 33',
        statut: 'actif',
        resellerId: 'res_1',
        createdAt: daysAgo(24),
      },
      {
        id: 'cli_2',
        nom: 'Fatou Ndiaye',
        telephone: '+221 78 340 55 12',
        statut: 'actif',
        resellerId: 'res_2',
        createdAt: daysAgo(19),
      },
      {
        id: 'cli_3',
        nom: 'Ibrahim Koné',
        telephone: '+225 05 44 19 82 10',
        statut: 'actif',
        resellerId: 'res_1',
        createdAt: daysAgo(12),
      },
      {
        id: 'cli_4',
        nom: 'Mariama Sow',
        telephone: '+223 65 98 41 20',
        statut: 'actif',
        resellerId: 'res_1',
        createdAt: daysAgo(9),
      },
      {
        id: 'cli_5',
        nom: 'Koffi Mensah',
        telephone: '+228 91 22 33 44',
        statut: 'suspendu',
        resellerId: 'res_3',
        createdAt: daysAgo(45),
      },
    ],
    plans: [
      { id: 'plan_1', nom: 'Pass Découverte', volumeGo: 5, dureeJours: 7, prixFcfa: 1000 },
      { id: 'plan_2', nom: 'Pack Mensuel 30 Go', volumeGo: 30, dureeJours: 30, prixFcfa: 3500 },
      { id: 'plan_3', nom: 'Pack Pro 60 Go', volumeGo: 60, dureeJours: 30, prixFcfa: 6000 },
      { id: 'plan_4', nom: 'Pack Illimité+ 120 Go', volumeGo: 120, dureeJours: 60, prixFcfa: 10500 },
    ],
    subscriptions: [
      {
        id: 'sub_1',
        clientId: 'cli_1',
        planId: 'plan_3',
        planNom: 'Pack Pro 60 Go',
        serviceId: 'svc_2',
        serviceNom: 'Streaming WebSocket TLS',
        protocole: 'vless',
        illimite: false,
        quotaInitialGo: 60,
        quotaRestantGo: 42.75,
        expiration: daysFromNow(18),
        statut: 'actif',
        resellerId: 'res_1',
      },
      {
        id: 'sub_2',
        clientId: 'cli_2',
        planId: 'plan_2',
        planNom: 'Pack Mensuel 30 Go',
        serviceId: 'svc_1',
        serviceNom: 'Navigation Standard EU',
        protocole: 'vless',
        illimite: false,
        quotaInitialGo: 30,
        quotaRestantGo: 1.4,
        expiration: daysFromNow(2),
        statut: 'actif',
        resellerId: 'res_2',
      },
      {
        id: 'sub_3',
        clientId: 'cli_3',
        planId: null,
        planNom: 'ZiVPN Illimité 30j',
        serviceId: 'svc_4',
        serviceNom: 'ZiVPN UDP Illimité',
        protocole: 'udp',
        illimite: true,
        quotaInitialGo: 0,
        quotaRestantGo: 0,
        expiration: daysFromNow(41),
        statut: 'actif',
        resellerId: 'res_1',
      },
      {
        id: 'sub_4',
        clientId: 'cli_4',
        planId: 'plan_1',
        planNom: 'Pass Découverte',
        serviceId: 'svc_5',
        serviceNom: 'MTN Direct (SSH)',
        protocole: 'ssh',
        illimite: false,
        quotaInitialGo: 5,
        quotaRestantGo: 0.85,
        expiration: daysFromNow(1),
        statut: 'actif',
        resellerId: 'res_1',
      },
      {
        id: 'sub_5',
        clientId: 'cli_5',
        planId: 'plan_2',
        planNom: 'Pack Mensuel 30 Go',
        serviceId: 'svc_6',
        serviceNom: 'Orange Custom Payload',
        protocole: 'payload',
        illimite: false,
        quotaInitialGo: 30,
        quotaRestantGo: 11,
        expiration: daysAgo(4),
        statut: 'suspendu',
        resellerId: 'res_3',
      },
    ],
    devices: [
      {
        id: 'dev_1',
        clientId: 'cli_1',
        nom: 'Samsung Galaxy A15',
        identifiant: 'AND-A15-92F1',
        jetonActivation: 'KJVPN-84KF-29MP-Q7LX',
        statut: 'autorise',
        createdAt: daysAgo(20),
      },
      {
        id: 'dev_2',
        clientId: 'cli_2',
        nom: 'Tecno Camon 30',
        identifiant: 'AND-CM30-44B8',
        jetonActivation: 'KJVPN-51ZD-76WR-M2NP',
        statut: 'autorise',
        createdAt: daysAgo(15),
      },
      {
        id: 'dev_3',
        clientId: 'cli_3',
        nom: 'Redmi Note 13',
        identifiant: 'AND-RN13-77E0',
        jetonActivation: 'KJVPN-93HC-14TY-V8JS',
        statut: 'autorise',
        createdAt: daysAgo(10),
      },
      {
        id: 'dev_4',
        clientId: 'cli_5',
        nom: 'Infinix Hot 40',
        identifiant: 'AND-IH40-19C2',
        statut: 'bloque',
        createdAt: daysAgo(35),
      },
    ],
    servers: [
      {
        id: 'srv_1',
        nom: 'EU-Francfort 01',
        domaine: 'eu1.kjfbtech.xyz',
        port: 443,
        protocole: 'tcp',
        securite: 'reality',
        sni: 'www.cloudflare.com',
        chargePct: 34,
        enLigne: true,
        expiration: daysFromNow(82),
        typeLabel: 'VLESS Reality',
      },
      {
        id: 'srv_2',
        nom: 'EU-Paris WS',
        domaine: 'ws1.kjfbtech.xyz',
        port: 443,
        protocole: 'ws',
        securite: 'tls',
        sni: 'ws1.kjfbtech.xyz',
        path: '/kjvpn-ws',
        hostHeader: 'ws1.kjfbtech.xyz',
        chargePct: 22,
        enLigne: true,
        expiration: daysFromNow(56),
        typeLabel: 'VLESS WebSocket',
      },
      {
        id: 'srv_3',
        nom: 'EU-Amsterdam gRPC',
        domaine: 'grpc1.kjfbtech.xyz',
        port: 443,
        protocole: 'grpc',
        securite: 'reality',
        sni: 'www.microsoft.com',
        chargePct: 48,
        enLigne: true,
        expiration: daysFromNow(31),
        typeLabel: 'VLESS gRPC',
      },
      {
        id: 'srv_4',
        nom: 'EU-Londres Secours',
        domaine: 'uk1.kjfbtech.xyz',
        port: 8443,
        protocole: 'ws',
        securite: 'tls',
        sni: 'uk1.kjfbtech.xyz',
        path: '/stream',
        hostHeader: 'uk1.kjfbtech.xyz',
        chargePct: 12,
        enLigne: true,
        expiration: daysFromNow(120),
        typeLabel: 'VLESS WebSocket',
      },
      {
        id: 'srv_5',
        nom: 'EU-UDP ZiVPN 01',
        domaine: 'udp1.kjfbtech.xyz',
        port: 5667,
        kind: 'udp',
        protocole: 'udp',
        securite: 'tls',
        sni: '',
        udpPortRange: '6000-19999',
        udpObfs: 'zivpn',
        hasPassword: true,
        chargePct: 29,
        enLigne: true,
        expiration: daysFromNow(75),
        typeLabel: 'UDP (ZiVPN)',
      },
      {
        id: 'srv_6',
        nom: 'CM-Custom Payload 443',
        domaine: 'pay1.kjfbtech.xyz',
        port: 443,
        kind: 'payload',
        protocole: 'payload',
        securite: 'tls',
        sni: 'cdn.exemple.org',
        customPayload: 'GET / HTTP/1.1[crlf]Host: [host][crlf]Upgrade: websocket[crlf]Connection: Upgrade[crlf][crlf]',
        chargePct: 18,
        enLigne: true,
        expiration: daysFromNow(60),
        typeLabel: 'Custom Payload',
      },
      {
        id: 'srv_7',
        nom: 'EU-Custom SSH 01',
        domaine: 'ssh1.kjfbtech.xyz',
        port: 443,
        kind: 'ssh',
        protocole: 'ssh',
        securite: 'tls',
        sni: 'cdn.exemple.org',
        sshUsername: 'client_kjvpn_01',
        hasPassword: true,
        customPayload: 'GET / HTTP/1.1[crlf]Host: [host][crlf]Connection: Keep-Alive[crlf][crlf]',
        chargePct: 15,
        enLigne: true,
        expiration: daysFromNow(90),
        typeLabel: 'Custom SSH',
      },
    ],
    vouchers: [
      {
        id: 'vch_1',
        code: 'KJ-7P4M-92QX',
        type: 'standard',
        planNom: 'Pack Mensuel 30 Go',
        volumeGo: 30,
        dureeJours: 30,
        prixFcfa: 3500,
        statut: 'disponible',
        createdAt: daysAgo(2),
      },
      {
        id: 'vch_2',
        code: 'KJ-3N8R-41KT',
        type: 'standard',
        planNom: 'Pack Pro 60 Go',
        volumeGo: 60,
        dureeJours: 30,
        prixFcfa: 6000,
        statut: 'disponible',
        createdAt: daysAgo(2),
      },
      {
        id: 'vch_3',
        code: 'TRY-9W2C-65BV',
        type: 'essai',
        planNom: 'Essai 24h',
        volumeGo: 2,
        dureeJours: 1,
        prixFcfa: 0,
        statut: 'disponible',
        createdAt: daysAgo(1),
      },
      {
        id: 'vch_4',
        code: 'KJ-5F6L-88JD',
        type: 'standard',
        planNom: 'Pass Découverte',
        volumeGo: 5,
        dureeJours: 7,
        prixFcfa: 1000,
        statut: 'utilise',
        utilisePar: 'Amadou Diallo',
        createdAt: daysAgo(6),
      },
    ],
    campaigns: [
      {
        id: 'cmp_1',
        nom: 'Lancement Bamako 2 Go',
        volumeGo: 2,
        dureeJours: 2,
        maxUtilisations: 100,
        utilisations: 43,
        actif: true,
        expiration: daysFromNow(15),
      },
      {
        id: 'cmp_2',
        nom: 'Test Réseau Weekend',
        volumeGo: 1,
        dureeJours: 1,
        maxUtilisations: 50,
        utilisations: 50,
        actif: false,
        expiration: daysAgo(2),
      },
    ],
    services: [
      {
        id: 'svc_1',
        nom: 'Navigation Standard EU',
        categorie: 'Général',
        domaine: 'eu1.kjfbtech.xyz',
        port: 443,
        protocole: 'tcp',
        actif: true,
      },
      {
        id: 'svc_2',
        nom: 'Streaming WebSocket TLS',
        categorie: 'Multimédia',
        domaine: 'ws1.kjfbtech.xyz',
        port: 443,
        protocole: 'ws',
        actif: true,
      },
      {
        id: 'svc_4',
        nom: 'ZiVPN UDP Illimité',
        categorie: 'UDP · ZiVPN',
        domaine: 'kjvpn.kjfbtech.xyz',
        port: 5667,
        protocole: 'udp',
        actif: true,
      },
      {
        id: 'svc_5',
        nom: 'MTN Direct (SSH)',
        categorie: 'MTN',
        domaine: 'kjvpn.kjfbtech.xyz',
        port: 8080,
        protocole: 'ssh',
        actif: true,
      },
      {
        id: 'svc_6',
        nom: 'Orange Custom Payload',
        categorie: 'Orange',
        domaine: 'kjvpn.kjfbtech.xyz',
        port: 8080,
        protocole: 'payload',
        actif: true,
      },
    ],
    tickets: [
      {
        id: 'tkt_1',
        sujet: 'Demande de réabonnement 200 Go',
        categorie: 'reabonnement',
        resellerId: 'res_1',
        resellerNom: 'Boutique Bamako',
        statut: 'ouvert',
        nonLuAdmin: true,
        nonLuReseller: false,
        updatedAt: daysAgo(0),
        messages: [
          {
            id: 'msg_1',
            auteur: 'reseller',
            texte: 'Bonjour, je souhaite ajouter 200 Go à mon solde revendeur pour la fin de semaine.',
            date: daysAgo(0),
          },
        ],
      },
      {
        id: 'tkt_2',
        sujet: 'Latence sur le nœud Amsterdam',
        categorie: 'technique',
        resellerId: 'res_2',
        resellerNom: 'Kiosque Plateau',
        statut: 'resolu',
        nonLuAdmin: false,
        nonLuReseller: true,
        updatedAt: daysAgo(1),
        messages: [
          {
            id: 'msg_2',
            auteur: 'reseller',
            texte: 'Quelques déconnexions hier soir sur le profil gRPC.',
            date: daysAgo(2),
          },
          {
            id: 'msg_3',
            auteur: 'admin',
            texte: 'Le service Xray a été redémarré et la charge est redescendue à 48 %.',
            date: daysAgo(1),
          },
        ],
      },
    ],
    history: [
      {
        id: 'hst_1',
        operation: 'Attribution forfait',
        description: 'Pack Pro 60 Go attribué à Amadou Diallo',
        acteur: 'Boutique Bamako',
        date: daysAgo(0),
        resellerId: 'res_1',
      },
      {
        id: 'hst_2',
        operation: 'Création voucher',
        description: 'Lot de 3 vouchers standards générés',
        acteur: 'Super Admin',
        date: daysAgo(1),
      },
      {
        id: 'hst_3',
        operation: 'Appareil bloqué',
        description: 'Infinix Hot 40 bloqué suite à expiration',
        acteur: 'Super Admin',
        date: daysAgo(2),
        resellerId: 'res_3',
      },
    ],
  };
}

export function loadKjvpnState(): KjvpnState {
  try {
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
      resellers: Array.isArray(parsed.resellers)
        ? parsed.resellers.map((r) => ({
            ...r,
            allowedProtocols: Array.isArray(r.allowedProtocols)
              ? r.allowedProtocols
              : ['vless'],
          }))
        : fallback.resellers,
      subAdmins: Array.isArray(parsed.subAdmins) && parsed.subAdmins.length > 0
        ? parsed.subAdmins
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
    const sni = u.searchParams.get('sni') || host;
    const path = u.searchParams.get('path') || undefined;
    const hostHeader = u.searchParams.get('host') || undefined;
    const name = decodeURIComponent(u.hash.replace(/^#/, '')) || host;
    return { host, port, protocol, security, sni, path, hostHeader, name };
  } catch {
    return { error: 'Format de lien vless:// invalide.' };
  }
}

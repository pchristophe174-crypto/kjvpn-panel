export type KjvpnRole = 'admin' | 'subadmin' | 'reseller';

export type KjvpnAdminPage =
  | 'dashboard'
  | 'clients'
  | 'plans'
  | 'subscriptions'
  | 'devices'
  | 'servers'
  | 'vouchers'
  | 'campaigns'
  | 'services'
  | 'resellers'
  | 'subadmins'
  | 'support'
  | 'history'
  | 'appPreview'
  | 'settings';

export type KjvpnResellerPage =
  | 'dashboard'
  | 'clients'
  | 'protocols'
  | 'distribute'
  | 'subscriptions'
  | 'devices'
  | 'services'
  | 'alerts'
  | 'history'
  | 'appPreview'
  | 'support';

export interface KjvpnClient {
  id: string;
  nom: string;
  telephone: string;
  statut: 'actif' | 'suspendu';
  resellerId?: string | null;
  createdAt: string;
}

export interface KjvpnPlan {
  id: string;
  nom: string;
  volumeGo: number;
  dureeJours: number;
  prixFcfa: number;
}

export interface KjvpnSubscription {
  id: string;
  clientId: string;
  planId: string | null;
  planNom: string;
  serviceId?: string | null;
  serviceNom?: string;
  protocole?: ServerKind;
  illimite?: boolean;
  quotaInitialGo: number;
  quotaRestantGo: number;
  expiration: string;
  statut: 'actif' | 'suspendu';
  resellerId?: string | null;
}

export interface KjvpnDevice {
  id: string;
  clientId: string;
  nom: string;
  identifiant: string;
  jetonActivation?: string;
  statut: 'autorise' | 'bloque';
  createdAt: string;
}

export type ServerKind = 'vless' | 'udp' | 'payload' | 'ssh';
export type ServerProtocol = 'tcp' | 'ws' | 'grpc' | 'udp' | 'payload' | 'ssh';
export type ServerSecurity = 'reality' | 'tls' | 'none';

export interface KjvpnServer {
  id: string;
  nom: string;
  domaine: string;
  port: number;
  kind?: ServerKind;
  protocole: ServerProtocol;
  securite: ServerSecurity;
  sni: string;
  path?: string;
  hostHeader?: string;
  // VLESS Proxy WS-to-WS (2e configuration VLESS utilisable au même titre que Xray direct)
  vlessMode?: 'direct' | 'ws-proxy';
  proxyTargetWs?: string;
  proxyTargetHost?: string;
  proxyAllowedPath?: string;
  proxyAllowInsecureTls?: boolean;
  // UDP (modèle ZiVPN)
  udpPortRange?: string;
  udpObfs?: string;
  // Custom Payload & Custom SSH
  customPayload?: string;
  sshUsername?: string;
  hasPassword?: boolean;
  chargePct: number;
  enLigne: boolean;
  expiration: string;
  typeLabel: string;
}

export interface KjvpnSubAdminPermissions {
  resellers: boolean;
  clients: boolean;
  subscriptions: boolean;
  devices: boolean;
  plans: boolean;
  services: boolean;
  servers: boolean;
  vouchers: boolean;
  campaigns: boolean;
  settings: boolean;
}

export interface KjvpnSubAdmin {
  id: string;
  identifiant: string;
  nom: string;
  telephone: string;
  statut: 'actif' | 'suspendu';
  expiration: string;
  permissions: KjvpnSubAdminPermissions;
  createdAt: string;
}

export interface KjvpnReseller {
  id: string;
  identifiant: string;
  nom: string;
  telephone: string;
  quotaTotalGo: number;
  quotaUtiliseGo: number;
  statut: 'actif' | 'suspendu';
  expiration: string;
  allowedProtocols?: ServerKind[];
  subAdminId?: string | null;
}

export interface KjvpnVoucher {
  id: string;
  code: string;
  type: 'standard' | 'essai';
  planNom: string;
  volumeGo: number;
  dureeJours: number;
  prixFcfa: number;
  statut: 'disponible' | 'utilise' | 'revoque';
  createdAt: string;
  utilisePar?: string;
}

export interface KjvpnCampaign {
  id: string;
  nom: string;
  volumeGo: number;
  dureeJours: number;
  maxUtilisations: number;
  utilisations: number;
  actif: boolean;
  expiration: string;
}

export interface KjvpnService {
  id: string;
  nom: string;
  categorie: string;
  domaine: string;
  port: number;
  protocole: ServerProtocol;
  actif: boolean;
}

export interface KjvpnTicketMessage {
  id: string;
  auteur: 'admin' | 'subadmin' | 'reseller';
  texte: string;
  date: string;
}

export interface KjvpnTicket {
  id: string;
  sujet: string;
  categorie: 'reabonnement' | 'technique' | 'facturation' | 'autre';
  resellerId: string;
  resellerNom: string;
  statut: 'ouvert' | 'resolu';
  nonLuReseller: boolean;
  nonLuAdmin: boolean;
  updatedAt: string;
  messages: KjvpnTicketMessage[];
}

export interface KjvpnHistoryEntry {
  id: string;
  operation: string;
  description: string;
  acteur: string;
  date: string;
  resellerId?: string | null;
}

export interface KjvpnState {
  clients: KjvpnClient[];
  plans: KjvpnPlan[];
  subscriptions: KjvpnSubscription[];
  devices: KjvpnDevice[];
  servers: KjvpnServer[];
  resellers: KjvpnReseller[];
  subAdmins: KjvpnSubAdmin[];
  vouchers: KjvpnVoucher[];
  campaigns: KjvpnCampaign[];
  services: KjvpnService[];
  tickets: KjvpnTicket[];
  history: KjvpnHistoryEntry[];
  activeResellerId: string;
  activeSubAdminId: string;
  bandwidthSeries: { label: string; go: number }[];
  authorizedDomains: string[];
  whatsappGroupUrl?: string;
}

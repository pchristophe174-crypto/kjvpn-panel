import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  KeyRound,
  Link2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Trash2,
} from 'lucide-react';
import type {
  KjvpnRole,
  KjvpnServer,
  KjvpnState,
  KjvpnVlessAccount,
  KjvpnVlessLine,
} from '../../types/kjvpn';
import {
  buildClientPortalUrl,
  buildPortalLoginSlug,
  buildVlessUri,
  buildVlessXrayJson,
  daysFromNow,
  downloadJsonFile,
  downloadPlainTextFile,
  formatDataSmart,
  formatDateFr,
  formatGo,
  formatSpeedKbps,
  formatVlessAccountShareText,
  generateAccountPassword,
  generatePortalCode,
  generateVlessUuid,
  getServerKind,
  hashPortalPassword,
  maskUuid,
  uid,
} from '../../lib/kjvpnData';
import {
  fetchLiveVlessAccounts,
  isLiveKjvpnDomain,
  syncCreateVlessAccount,
  syncDeleteVlessAccount,
  syncUpdateVlessAccount,
} from '../../lib/kjvpnApi';
import { KjvpnConfirmModal, KjvpnModal } from '../../components/KjvpnModal';
import { KjvpnClientPortalView } from './KjvpnClientPortalView';

const inputCls =
  'w-full min-h-[42px] px-3.5 rounded-lg bg-[#0D1219] border border-[#1E293B] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981] transition-colors';
const btnPrimary =
  'min-h-[40px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const btnGhost =
  'min-h-[34px] px-2.5 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors';
const btnDanger =
  'min-h-[34px] px-2.5 rounded-lg border border-[#1E293B] hover:border-[#DC2626]/60 text-xs font-medium text-[#FCA5A5] hover:bg-[#DC2626]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors';

interface KjvpnVlessAccountsViewProps {
  state: KjvpnState;
  role: KjvpnRole;
  canUseRelay: boolean;
  onOpenServers?: () => void;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState, log?: { op: string; desc: string }) => void;
  onNotify: (msg: string) => void;
}

interface GeneratedLineResult {
  id: string;
  label: string;
  serverAdresse: string;
  port: number;
  sni: string;
  vlessUri: string;
  xrayJson: string;
  rawUuid: string;
}

interface GeneratedResult {
  account: KjvpnVlessAccount;
  lines: GeneratedLineResult[];
  vlessUri: string;
  xrayJson: string;
  portalUrl: string;
  portalLogin: string;
  portalPassword: string;
  shareText: string;
  rawUuid: string;
}

function toDateInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function deriveServerVlessDefaults(srv: KjvpnServer) {
  const mode: 'direct' | 'ws-proxy' = srv.vlessMode === 'ws-proxy' ? 'ws-proxy' : 'direct';
  const transport: 'ws' | 'tcp' | 'grpc' =
    srv.protocole === 'grpc' || srv.protocole === 'tcp' || srv.protocole === 'ws'
      ? srv.protocole
      : mode === 'ws-proxy'
        ? 'ws'
        : 'tcp';
  const security: 'tls' | 'reality' | 'none' =
    srv.securite === 'reality' || srv.securite === 'none' ? srv.securite : 'tls';
  const defaultHost = (
    srv.hostHeader ||
    (mode === 'ws-proxy' ? srv.proxyTargetHost : '') ||
    ''
  ).trim();
  const defaultSni = (srv.sni || '').trim();
  const rawPath =
    srv.path !== undefined && srv.path !== ''
      ? srv.path
      : mode === 'ws-proxy'
        ? srv.proxyAllowedPath || ''
        : '';
  const path =
    transport === 'ws' && rawPath.trim()
      ? rawPath.trim().startsWith('/')
        ? rawPath.trim()
        : `/${rawPath.trim()}`
      : rawPath.trim();
  const allowInsecure = mode === 'ws-proxy' ? Boolean(srv.proxyAllowInsecureTls) : false;
  const extraParams = srv.vlessExtraParams ? { ...srv.vlessExtraParams } : undefined;
  const paramOrder = srv.vlessParamOrder ? [...srv.vlessParamOrder] : undefined;

  return {
    mode,
    transport,
    security,
    defaultHost,
    defaultSni,
    path,
    port: Number(srv.port) || 443,
    allowInsecure,
    extraParams,
    paramOrder,
  };
}

function createUniqueUuid(existingMasked: Set<string>): string {
  for (let i = 0; i < 8; i++) {
    const candidate = generateVlessUuid();
    if (!existingMasked.has(maskUuid(candidate))) return candidate;
  }
  return generateVlessUuid();
}

function buildCombinedShareText(params: {
  nom: string;
  clientNom: string;
  host: string;
  transport: 'ws' | 'tcp' | 'grpc';
  security: 'tls' | 'reality' | 'none';
  quotaGo: number;
  expirationIso: string;
  lines: GeneratedLineResult[];
  portalUrl: string;
  portalLogin: string;
  portalPassword: string;
  includeServerDetails: boolean;
}): string {
  if (params.lines.length <= 1) {
    const first = params.lines[0];
    if (params.includeServerDetails && first) {
      return formatVlessAccountShareText({
        nom: params.nom,
        clientNom: params.clientNom,
        serverAdresse: first.serverAdresse,
        port: first.port,
        host: params.host,
        sni: first.sni,
        transport: params.transport,
        security: params.security,
        quotaGo: params.quotaGo,
        expirationIso: params.expirationIso,
        vlessUri: first.vlessUri,
        portalUrl: params.portalUrl,
        portalLogin: params.portalLogin,
        portalPassword: params.portalPassword,
      });
    }
    return buildMaskedShareText({
      nom: params.nom,
      clientNom: params.clientNom,
      host: params.host,
      quotaGo: params.quotaGo,
      expirationIso: params.expirationIso,
      vlessUri: first?.vlessUri || '',
      portalUrl: params.portalUrl,
      portalLogin: params.portalLogin,
      portalPassword: params.portalPassword,
    });
  }

  const out = [
    `KJVPN — Compte VLESS Multi-opérateurs (${params.lines.length} lignes)`,
    `Compte : ${params.nom}`,
    `Client : ${params.clientNom}`,
  ];
  if (params.host.trim()) out.push(`Host : ${params.host.trim()}`);
  out.push(`Quota total partagé : ${formatDataSmart(params.quotaGo)}`);
  out.push(`Valide jusqu’au : ${formatDateFr(params.expirationIso)}`);
  out.push('');
  params.lines.forEach((line, idx) => {
    out.push(`--- Ligne ${idx + 1} : ${line.label} ---`);
    if (params.includeServerDetails) {
      out.push(`Serveur : ${line.serverAdresse}:${line.port}`);
      if (line.sni) out.push(`SNI : ${line.sni}`);
    }
    out.push(line.vlessUri);
    out.push('');
  });
  out.push('Suivre votre consommation (par ligne et total) :');
  out.push(`Lien : ${params.portalUrl}`);
  if (params.portalLogin) out.push(`Identifiant : ${params.portalLogin}`);
  if (params.portalPassword) out.push(`Mot de passe : ${params.portalPassword}`);
  return out.join('\n');
}

function buildMaskedShareText(params: {
  nom: string;
  clientNom: string;
  host: string;
  quotaGo: number;
  expirationIso: string;
  vlessUri: string;
  portalUrl: string;
  portalLogin: string;
  portalPassword: string;
}): string {
  const lines = [
    `KJVPN — Compte VLESS (iPhone / compatible)`,
    `Compte : ${params.nom}`,
    `Client : ${params.clientNom}`,
  ];
  if (params.host.trim()) lines.push(`Host : ${params.host.trim()}`);
  lines.push(`Quota : ${formatDataSmart(params.quotaGo)}`);
  lines.push(`Valide jusqu’au : ${formatDateFr(params.expirationIso)}`);
  lines.push('');
  lines.push('Lien VLESS à importer (V2Box, Streisand, Shadowrocket ou v2rayNG) :');
  lines.push(params.vlessUri);
  lines.push('');
  lines.push('Suivre votre consommation :');
  lines.push(`Lien : ${params.portalUrl}`);
  if (params.portalLogin) lines.push(`Identifiant : ${params.portalLogin}`);
  if (params.portalPassword) lines.push(`Mot de passe : ${params.portalPassword}`);
  return lines.join('\n');
}

function getEffectiveLines(acc: KjvpnVlessAccount): KjvpnVlessLine[] {
  if (Array.isArray(acc.lines) && acc.lines.length > 0) return acc.lines;
  return [
    {
      id: `${acc.id}_l1`,
      label: 'Ligne 1',
      serverAdresse: acc.serverAdresse,
      port: acc.port,
      sni: acc.sni,
      uuidMasked: acc.uuidMasked,
      usedGo: acc.quotaUsedGo || 0,
    },
  ];
}

function getTotalUsedGo(acc: KjvpnVlessAccount): number {
  if (Array.isArray(acc.lines) && acc.lines.length > 0) {
    return acc.lines.reduce((sum, l) => sum + (Number(l.usedGo) || 0), 0);
  }
  return Number(acc.quotaUsedGo) || 0;
}

export function KjvpnVlessAccountsView({
  state,
  role,
  canUseRelay,
  onOpenServers,
  onUpdate,
  onNotify,
}: KjvpnVlessAccountsViewProps) {
  const isSuperAdmin = role === 'admin';

  const activeReseller = useMemo(
    () => state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0],
    [state.resellers, state.activeResellerId]
  );

  // Scoped clients & VLESS servers directly linked from Serveurs
  const scopedClients = useMemo(() => {
    if (role === 'reseller') {
      return state.clients.filter((c) => c.resellerId === activeReseller?.id);
    }
    return state.clients;
  }, [state.clients, role, activeReseller]);

  const availableServers = useMemo(() => {
    return state.servers.filter((s) => {
      if (getServerKind(s.kind || s.protocole) !== 'vless') return false;
      if (isSuperAdmin) return true;
      if (s.sourceMode === 'relay' && !canUseRelay) return false;
      return true;
    });
  }, [state.servers, canUseRelay, isSuperAdmin]);

  const scopedAccounts = useMemo(() => {
    const list = state.vlessAccounts || [];
    if (role === 'reseller') {
      return list.filter(
        (a) => a.ownerRole === 'reseller' && a.ownerId === activeReseller?.id
      );
    }
    if (role === 'subadmin') {
      return list.filter(
        (a) => a.ownerRole === 'subadmin' && a.ownerId === state.activeSubAdminId
      );
    }
    return list.filter((a) => a.ownerRole === 'admin' || !a.ownerRole);
  }, [state.vlessAccounts, role, activeReseller, state.activeSubAdminId]);

  const existingMaskedUuids = useMemo(
    () => new Set((state.vlessAccounts || []).map((a) => a.uuidMasked)),
    [state.vlessAccounts]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'actif' | 'suspendu'>('all');

  // Full secrets kept strictly in React memory (never persisted in localStorage)
  const [sessionResults, setSessionResults] = useState<Record<string, GeneratedResult>>({});
  const [resultModal, setResultModal] = useState<GeneratedResult | null>(null);
  const [resultTab, setResultTab] = useState<'uri' | 'json' | 'portal'>('uri');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnVlessAccount | null>(null);
  const [portalPreviewAccount, setPortalPreviewAccount] = useState<KjvpnVlessAccount | null>(null);
  const [refreshingStats, setRefreshingStats] = useState(false);

  const refreshLiveStats = useCallback(
    async (notify = false) => {
      if (!isLiveKjvpnDomain()) {
        if (notify) onNotify('Données en direct actives uniquement sur le panel en ligne.');
        return;
      }
      setRefreshingStats(true);
      const liveRows = await fetchLiveVlessAccounts();
      setRefreshingStats(false);
      if (liveRows) {
        onUpdate((prev) => ({
          ...prev,
          vlessAccounts: liveRows.map((remote) => {
            const existing = (prev.vlessAccounts || []).find((a) => a.id === remote.id);
            if (!existing) return remote;
            return {
              ...existing,
              ...remote,
              serverId: remote.serverId ?? existing.serverId,
              serverNom: remote.serverNom || existing.serverNom,
              portalSalt: existing.portalSalt,
              portalHash: existing.portalHash,
            };
          }),
        }));
        if (notify) onNotify('Statuts en ligne et consommations actualisés.');
      } else if (notify) {
        onNotify('Impossible de récupérer les statistiques Xray pour le moment.');
      }
    },
    [onNotify, onUpdate]
  );

  useEffect(() => {
    if (!isLiveKjvpnDomain()) return;
    const timer = window.setInterval(() => {
      void refreshLiveStats(false);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshLiveStats]);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [host, setHost] = useState('');
  const [sni, setSni] = useState('');
  const [line1Label, setLine1Label] = useState('Opérateur 1');
  const [enableLine2, setEnableLine2] = useState(false);
  const [line2Label, setLine2Label] = useState('Opérateur 2');
  const [line2Address, setLine2Address] = useState('');
  const [line2Sni, setLine2Sni] = useState('');
  const [line2Port, setLine2Port] = useState('');
  const [clientId, setClientId] = useState('');
  const [nom, setNom] = useState('');
  const [uuidValue, setUuidValue] = useState('');
  const [uuidValue2, setUuidValue2] = useState('');
  const [quotaGo, setQuotaGo] = useState('10');
  const [quotaUnit, setQuotaUnit] = useState<'mo' | 'go'>('go');
  const [dureeJours, setDureeJours] = useState('30');
  const [portalLogin, setPortalLogin] = useState('');
  const [portalPassword, setPortalPassword] = useState('');
  const [showPortalPwd, setShowPortalPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Edit modal state
  const [editingAccount, setEditingAccount] = useState<KjvpnVlessAccount | null>(null);
  const [editNom, setEditNom] = useState('');
  const [editHost, setEditHost] = useState('');
  const [editSni, setEditSni] = useState('');
  const [editLine1Label, setEditLine1Label] = useState('Opérateur 1');
  const [editLine1Address, setEditLine1Address] = useState('');
  const [editLine1Port, setEditLine1Port] = useState('443');
  const [editEnableLine2, setEditEnableLine2] = useState(false);
  const [editLine2Label, setEditLine2Label] = useState('Opérateur 2');
  const [editLine2Address, setEditLine2Address] = useState('');
  const [editLine2Sni, setEditLine2Sni] = useState('');
  const [editLine2Port, setEditLine2Port] = useState('443');
  const [editQuotaGo, setEditQuotaGo] = useState('10');
  const [editQuotaUnit, setEditQuotaUnit] = useState<'mo' | 'go'>('go');
  const [editExpiration, setEditExpiration] = useState('');
  const [editPortalLogin, setEditPortalLogin] = useState('');
  const [editPortalPassword, setEditPortalPassword] = useState('');
  const [showEditPwd, setShowEditPwd] = useState(false);
  const [editStatut, setEditStatut] = useState<'actif' | 'suspendu'>('actif');
  const [savingEdit, setSavingEdit] = useState(false);

  const resellerRemainingGo = useMemo(() => {
    if (role !== 'reseller' || !activeReseller) return Infinity;
    return Math.max(
      0,
      Math.round((activeReseller.quotaTotalGo - activeReseller.quotaUtiliseGo) * 1000) / 1000
    );
  }, [role, activeReseller]);

  const selectedServer = useMemo(
    () =>
      availableServers.find((s) => s.id === selectedServerId) ||
      availableServers[0] ||
      null,
    [availableServers, selectedServerId]
  );

  const serverDefaults = useMemo(
    () => (selectedServer ? deriveServerVlessDefaults(selectedServer) : null),
    [selectedServer]
  );

  const applyServerLineDefaults = (srv: KjvpnServer) => {
    const defs = deriveServerVlessDefaults(srv);
    setHost(defs.defaultHost);
    setSni(defs.defaultSni);
    setLine1Label(srv.primaryOperatorLabel || 'Opérateur 1');
    setEnableLine2(Boolean(srv.secondaryEnabled));
    setLine2Label(srv.secondaryLabel || 'Opérateur 2');
    setLine2Address(srv.secondaryAddress || srv.domaine);
    setLine2Sni(srv.secondarySni || '');
    setLine2Port(String(srv.secondaryPort || defs.port));
  };

  const openCreateForServer = (srv?: KjvpnServer) => {
    const target = srv || availableServers[0];
    if (!target) {
      onNotify(
        isSuperAdmin
          ? 'Configurez d’abord un serveur VLESS dans la section Serveurs.'
          : 'Aucun serveur VLESS n’est encore prêt. Contactez le Super Admin.'
      );
      return;
    }
    setSelectedServerId(target.id);
    applyServerLineDefaults(target);
    setClientId('');
    setNom('');
    const u1 = createUniqueUuid(existingMaskedUuids);
    const taken = new Set(existingMaskedUuids);
    taken.add(maskUuid(u1));
    setUuidValue(u1);
    setUuidValue2(createUniqueUuid(taken));
    setQuotaUnit('go');
    setQuotaGo('10');
    setDureeJours('30');
    setPortalLogin('');
    setPortalPassword(generateAccountPassword(10));
    setShowPortalPwd(true);
    setCreateOpen(true);
  };

  const handleSelectServerInModal = (id: string) => {
    setSelectedServerId(id);
    const srv = availableServers.find((s) => s.id === id);
    if (!srv) return;
    applyServerLineDefaults(srv);
  };

  const openEditModal = (acc: KjvpnVlessAccount) => {
    const lines = getEffectiveLines(acc);
    const l1 = lines[0];
    const l2 = lines[1];
    setEditingAccount(acc);
    setEditNom(acc.nom || '');
    setEditHost(acc.host || '');
    setEditSni(l1?.sni || acc.sni || '');
    setEditLine1Label(l1?.label || 'Opérateur 1');
    setEditLine1Address(l1?.serverAdresse || acc.serverAdresse || '');
    setEditLine1Port(String(l1?.port || acc.port || 443));
    setEditEnableLine2(Boolean(l2));
    setEditLine2Label(l2?.label || 'Opérateur 2');
    setEditLine2Address(l2?.serverAdresse || acc.serverAdresse || '');
    setEditLine2Sni(l2?.sni || '');
    setEditLine2Port(String(l2?.port || acc.port || 443));
    const rawQuota = Number(acc.quotaGo ?? 0);
    if (rawQuota > 0 && rawQuota < 1) {
      setEditQuotaUnit('mo');
      setEditQuotaGo(String(Math.round(rawQuota * 1024 * 100) / 100));
    } else {
      setEditQuotaUnit('go');
      setEditQuotaGo(String(rawQuota));
    }
    setEditExpiration(toDateInputValue(acc.expiration));
    setEditPortalLogin(acc.portalLogin || '');
    setEditPortalPassword('');
    setShowEditPwd(false);
    setEditStatut(acc.statut === 'suspendu' ? 'suspendu' : 'actif');
  };

  const adjustEditQuota = (delta: number) => {
    setEditQuotaGo((cur) => {
      const next = Math.max(0, Math.round(((Number(cur) || 0) + delta) * 100) / 100);
      return String(next);
    });
  };

  const switchQuotaUnit = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === quotaUnit) return;
    const cur = Number(quotaGo);
    if (Number.isFinite(cur) && cur > 0) {
      setQuotaGo(
        String(
          nextUnit === 'mo'
            ? Math.round(cur * 1024 * 100) / 100
            : Math.round((cur / 1024) * 10000) / 10000
        )
      );
    }
    setQuotaUnit(nextUnit);
  };

  const switchEditQuotaUnit = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === editQuotaUnit) return;
    const cur = Number(editQuotaGo);
    if (Number.isFinite(cur) && cur > 0) {
      setEditQuotaGo(
        String(
          nextUnit === 'mo'
            ? Math.round(cur * 1024 * 100) / 100
            : Math.round((cur / 1024) * 10000) / 10000
        )
      );
    }
    setEditQuotaUnit(nextUnit);
  };

  const extendEditDays = (days: number) => {
    setEditExpiration((cur) => {
      const currentMs = cur ? new Date(`${cur}T23:59:59.000Z`).getTime() : Date.now();
      const base = Math.max(Date.now(), Number.isNaN(currentMs) ? Date.now() : currentMs);
      return new Date(base + days * 86400000).toISOString().slice(0, 10);
    });
  };

  const previewUris = useMemo(() => {
    if (!isSuperAdmin || !selectedServer || !serverDefaults || !uuidValue) return [];
    const clientNom = scopedClients.find((c) => c.id === clientId)?.nom;
    const baseRemark = nom.trim() || clientNom || selectedServer.nom;
    const list: { label: string; uri: string }[] = [
      {
        label: line1Label.trim() || 'Opérateur 1',
        uri: buildVlessUri({
          uuid: uuidValue,
          serverAdresse: selectedServer.domaine,
          port: serverDefaults.port,
          transport: serverDefaults.transport,
          security: serverDefaults.security,
          host: host.trim(),
          sni: sni.trim(),
          path: serverDefaults.path,
          allowInsecure: serverDefaults.allowInsecure,
          extraParams: serverDefaults.extraParams,
          paramOrder: serverDefaults.paramOrder,
          remark: enableLine2 ? `${baseRemark} - ${line1Label.trim() || 'Opérateur 1'}` : baseRemark,
        }),
      },
    ];
    if (enableLine2) {
      const l2Addr = line2Address.trim() || selectedServer.domaine;
      const l2Port = Number(line2Port) || serverDefaults.port;
      list.push({
        label: line2Label.trim() || 'Opérateur 2',
        uri: buildVlessUri({
          uuid: uuidValue2 || uuidValue,
          serverAdresse: l2Addr,
          port: l2Port,
          transport: serverDefaults.transport,
          security: serverDefaults.security,
          host: host.trim(),
          sni: line2Sni.trim(),
          path: serverDefaults.path,
          allowInsecure: serverDefaults.allowInsecure,
          extraParams: serverDefaults.extraParams,
          paramOrder: serverDefaults.paramOrder,
          remark: `${baseRemark} - ${line2Label.trim() || 'Opérateur 2'}`,
        }),
      });
    }
    return list;
  }, [
    isSuperAdmin,
    selectedServer,
    serverDefaults,
    uuidValue,
    uuidValue2,
    host,
    sni,
    line1Label,
    enableLine2,
    line2Label,
    line2Address,
    line2Sni,
    line2Port,
    nom,
    clientId,
    scopedClients,
  ]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedServer || !serverDefaults) {
      onNotify(
        isSuperAdmin
          ? 'Sélectionnez un serveur VLESS configuré dans Serveurs.'
          : 'Aucun serveur disponible pour le moment.'
      );
      return;
    }
    const rawQuotaVal = Math.max(0, Number(quotaGo) || 0);
    const cleanQuota = quotaUnit === 'mo' ? rawQuotaVal / 1024 : rawQuotaVal;
    const cleanDays = Math.max(1, Number(dureeJours) || 30);

    if (role === 'reseller' && cleanQuota > resellerRemainingGo) {
      onNotify(
        `Quota insuffisant (${formatDataSmart(resellerRemainingGo)} disponibles sur votre compte).`
      );
      return;
    }

    const cleanPwd = portalPassword.trim();
    if (cleanPwd.length < 4) {
      onNotify('Choisissez un mot de passe client d’au moins 4 caractères.');
      return;
    }

    setSubmitting(true);
    try {
      const clientObj = scopedClients.find((c) => c.id === clientId) || null;
      const finalNom =
        nom.trim() ||
        (clientObj
          ? isSuperAdmin
            ? `${selectedServer.nom} · ${clientObj.nom}`
            : `VLESS · ${clientObj.nom}`
          : 'Compte VLESS');
      const finalLogin = buildPortalLoginSlug(
        portalLogin.trim() || clientObj?.nom || finalNom
      );
      const portalCode = generatePortalCode();
      const portalUrl = buildClientPortalUrl(portalCode);
      const { salt, hash } = await hashPortalPassword(cleanPwd);

      const finalUuid1 = uuidValue.trim() || createUniqueUuid(existingMaskedUuids);
      const takenSet = new Set(existingMaskedUuids);
      takenSet.add(maskUuid(finalUuid1));
      const finalUuid2 = uuidValue2.trim() && uuidValue2.trim() !== finalUuid1
        ? uuidValue2.trim()
        : createUniqueUuid(takenSet);

      const expirationIso = daysFromNow(cleanDays);
      const cleanHost = host.trim();
      // Sub-admin / Reseller ALWAYS inherit the server's configured SNI & addresses silently
      const cleanSni1 = isSuperAdmin ? sni.trim() : serverDefaults.defaultSni;
      const shouldEnableLine2 = isSuperAdmin ? enableLine2 : Boolean(selectedServer.secondaryEnabled);
      const l1Label = (isSuperAdmin ? line1Label : selectedServer.primaryOperatorLabel || 'Opérateur 1').trim() || 'Opérateur 1';
      const l2Label = (isSuperAdmin ? line2Label : selectedServer.secondaryLabel || 'Opérateur 2').trim() || 'Opérateur 2';
      const l2Addr = (isSuperAdmin ? line2Address : selectedServer.secondaryAddress || selectedServer.domaine).trim() || selectedServer.domaine;
      const l2Sni = isSuperAdmin ? line2Sni.trim() : (selectedServer.secondarySni || '').trim();
      const l2Port = isSuperAdmin
        ? Math.max(1, Math.min(65535, Number(line2Port) || serverDefaults.port))
        : Number(selectedServer.secondaryPort) || serverDefaults.port;

      const buildLineResult = (
        id: string,
        label: string,
        addr: string,
        p: number,
        lineSni: string,
        rawUuid: string,
        multi: boolean
      ): GeneratedLineResult => {
        const remark = multi ? `${finalNom} - ${label}` : finalNom;
        return {
          id,
          label,
          serverAdresse: addr,
          port: p,
          sni: lineSni,
          rawUuid,
          vlessUri: buildVlessUri({
            uuid: rawUuid,
            serverAdresse: addr,
            port: p,
            transport: serverDefaults.transport,
            security: serverDefaults.security,
            host: cleanHost,
            sni: lineSni,
            path: serverDefaults.path,
            allowInsecure: serverDefaults.allowInsecure,
            extraParams: serverDefaults.extraParams,
            paramOrder: serverDefaults.paramOrder,
            remark,
          }),
          xrayJson: buildVlessXrayJson({
            uuid: rawUuid,
            serverAdresse: addr,
            port: p,
            transport: serverDefaults.transport,
            security: serverDefaults.security,
            host: cleanHost,
            sni: lineSni,
            path: serverDefaults.path,
            allowInsecure: serverDefaults.allowInsecure,
            extraParams: serverDefaults.extraParams,
            remark,
          }),
        };
      };

      const accountId = uid('vla');
      const generatedLines: GeneratedLineResult[] = [
        buildLineResult(
          `${accountId}_l1`,
          l1Label,
          selectedServer.domaine,
          serverDefaults.port,
          cleanSni1,
          finalUuid1,
          shouldEnableLine2
        ),
      ];
      if (shouldEnableLine2) {
        generatedLines.push(
          buildLineResult(`${accountId}_l2`, l2Label, l2Addr, l2Port, l2Sni, finalUuid2, true)
        );
      }

      const persistedLines: KjvpnVlessLine[] = generatedLines.map((gl) => ({
        id: gl.id,
        label: gl.label,
        serverAdresse: gl.serverAdresse,
        port: gl.port,
        sni: gl.sni,
        uuidMasked: maskUuid(gl.rawUuid),
        usedGo: 0,
      }));

      const newAccount: KjvpnVlessAccount = {
        id: accountId,
        nom: finalNom,
        clientId: clientObj?.id || null,
        clientNom: clientObj?.nom || 'Client libre (iPhone)',
        serverId: selectedServer.id,
        serverNom: selectedServer.nom,
        serverAdresse: selectedServer.domaine,
        port: serverDefaults.port,
        vlessMode: serverDefaults.mode,
        allowInsecure: serverDefaults.allowInsecure,
        transport: serverDefaults.transport,
        security: serverDefaults.security,
        path: serverDefaults.path,
        host: cleanHost,
        sni: cleanSni1,
        vlessExtraParams: serverDefaults.extraParams,
        vlessParamOrder: serverDefaults.paramOrder,
        uuidMasked: maskUuid(finalUuid1),
        lines: persistedLines,
        quotaGo: cleanQuota,
        quotaUsedGo: 0,
        expiration: expirationIso,
        statut: 'actif',
        ownerRole: role,
        ownerId:
          role === 'reseller'
            ? activeReseller?.id || null
            : role === 'subadmin'
              ? state.activeSubAdminId || null
              : null,
        resellerId:
          role === 'reseller'
            ? activeReseller?.id || null
            : clientObj?.resellerId || null,
        portalCode,
        portalLogin: finalLogin,
        hasPortalPassword: true,
        portalSalt: salt,
        portalHash: hash,
        createdAt: new Date().toISOString(),
      };

      onUpdate(
        (prev) => ({
          ...prev,
          vlessAccounts: [newAccount, ...(prev.vlessAccounts || [])],
          resellers:
            role === 'reseller' && activeReseller && cleanQuota > 0
              ? prev.resellers.map((r) =>
                  r.id === activeReseller.id
                    ? {
                        ...r,
                        quotaUtiliseGo:
                          Math.round((r.quotaUtiliseGo + cleanQuota) * 1000) / 1000,
                      }
                    : r
                )
              : prev.resellers,
        }),
        {
          op: 'Compte VLESS créé',
          desc: isSuperAdmin
            ? `${newAccount.nom} (${selectedServer.nom} · ${generatedLines.length} ligne${generatedLines.length > 1 ? 's' : ''} · ${formatDataSmart(cleanQuota)} · ${cleanDays} j)`
            : `${newAccount.nom} (${generatedLines.length} ligne${generatedLines.length > 1 ? 's' : ''} · ${formatDataSmart(cleanQuota)} · ${cleanDays} j)`,
        }
      );

      const shareText = buildCombinedShareText({
        nom: newAccount.nom,
        clientNom: newAccount.clientNom,
        host: newAccount.host,
        transport: newAccount.transport,
        security: newAccount.security,
        quotaGo: newAccount.quotaGo,
        expirationIso: newAccount.expiration,
        lines: generatedLines,
        portalUrl,
        portalLogin: finalLogin,
        portalPassword: cleanPwd,
        includeServerDetails: isSuperAdmin,
      });

      const result: GeneratedResult = {
        account: newAccount,
        lines: generatedLines,
        vlessUri: generatedLines[0].vlessUri,
        xrayJson: generatedLines[0].xrayJson,
        portalUrl,
        portalLogin: finalLogin,
        portalPassword: cleanPwd,
        shareText,
        rawUuid: finalUuid1,
      };

      setSessionResults((prev) => ({ ...prev, [newAccount.id]: result }));
      setResultModal(result);
      setResultTab(isSuperAdmin ? 'uri' : 'portal');
      setCopiedKey(null);
      setCreateOpen(false);

      if (isLiveKjvpnDomain()) {
        const synced = await syncCreateVlessAccount({
          id: newAccount.id,
          nom: newAccount.nom,
          clientNom: newAccount.clientNom,
          portalCode: newAccount.portalCode || portalCode,
          portalLogin: newAccount.portalLogin || finalLogin,
          portalPassword: cleanPwd,
          quotaGo: newAccount.quotaGo,
          quotaUsedGo: 0,
          expiration: newAccount.expiration,
          statut: newAccount.statut,
          serverId: newAccount.serverId,
          serverNom: newAccount.serverNom,
          host: newAccount.host,
          transport: newAccount.transport,
          security: newAccount.security,
          path: newAccount.path,
          whatsappUrl: state.whatsappGroupUrl,
          lines: generatedLines.map((gl) => ({
            id: gl.id,
            label: gl.label,
            serverAdresse: gl.serverAdresse,
            port: gl.port,
            sni: gl.sni,
            uuidMasked: maskUuid(gl.rawUuid),
            usedGo: 0,
            rawUuid: gl.rawUuid,
          })),
        });
        if (synced.ok) {
          onNotify(
            synced.xraySynced
              ? `Compte « ${newAccount.nom} » créé et synchronisé avec Xray + suivi client.`
              : `Compte « ${newAccount.nom} » enregistré (suivi client actif).`
          );
        } else {
          onNotify(
            `Compte créé localement, mais la synchro VPS a échoué : ${synced.error || 'erreur serveur'}`
          );
        }
      } else {
        onNotify(
          generatedLines.length > 1
            ? `Compte « ${newAccount.nom} » généré avec ${generatedLines.length} liens VLESS + ${generatedLines.length} JSON.`
            : `Compte VLESS « ${newAccount.nom} » généré.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;

    const rawEditQuota = Math.max(0, Number(editQuotaGo) || 0);
    const nextQuota = editQuotaUnit === 'mo' ? rawEditQuota / 1024 : rawEditQuota;
    const deltaQuota = Math.round((nextQuota - (editingAccount.quotaGo || 0)) * 100000) / 100000;

    if (role === 'reseller' && deltaQuota > resellerRemainingGo) {
      onNotify(
        `Quota insuffisant pour ajouter ${formatDataSmart(deltaQuota)} (${formatDataSmart(resellerRemainingGo)} disponibles).`
      );
      return;
    }

    const nextPwd = editPortalPassword.trim();
    if (nextPwd && nextPwd.length < 4) {
      onNotify('Le nouveau mot de passe doit contenir au moins 4 caractères.');
      return;
    }

    setSavingEdit(true);
    try {
      let nextSalt = editingAccount.portalSalt;
      let nextHash = editingAccount.portalHash;
      if (nextPwd) {
        const hashed = await hashPortalPassword(nextPwd);
        nextSalt = hashed.salt;
        nextHash = hashed.hash;
      }

      const existingLines = getEffectiveLines(editingAccount);
      const nextNom = editNom.trim() || editingAccount.nom;
      const nextHost = editHost.trim();
      const nextLogin = buildPortalLoginSlug(editPortalLogin.trim() || editingAccount.portalLogin || nextNom);
      const nextExpIso = editExpiration
        ? new Date(`${editExpiration}T23:59:59.000Z`).toISOString()
        : editingAccount.expiration;

      let nextLines: KjvpnVlessLine[] = existingLines;
      let newUuidForL2: string | null = null;
      if (isSuperAdmin) {
        const l1Prev = existingLines[0];
        const l1: KjvpnVlessLine = {
          id: l1Prev?.id || `${editingAccount.id}_l1`,
          label: editLine1Label.trim() || l1Prev?.label || 'Opérateur 1',
          serverAdresse: editLine1Address.trim() || l1Prev?.serverAdresse || editingAccount.serverAdresse,
          port: Math.max(1, Math.min(65535, Number(editLine1Port) || l1Prev?.port || editingAccount.port)),
          sni: editSni.trim(),
          uuidMasked: l1Prev?.uuidMasked || editingAccount.uuidMasked,
          usedGo: l1Prev?.usedGo || 0,
        };
        nextLines = [l1];
        if (editEnableLine2) {
          const l2Prev = existingLines[1];
          let l2Masked = l2Prev?.uuidMasked || '';
          if (!l2Masked) {
            const taken = new Set(existingMaskedUuids);
            taken.add(l1.uuidMasked);
            newUuidForL2 = createUniqueUuid(taken);
            l2Masked = maskUuid(newUuidForL2);
          }
          nextLines.push({
            id: l2Prev?.id || `${editingAccount.id}_l2`,
            label: editLine2Label.trim() || 'Opérateur 2',
            serverAdresse: editLine2Address.trim() || l1.serverAdresse,
            port: Math.max(1, Math.min(65535, Number(editLine2Port) || l1.port)),
            sni: editLine2Sni.trim(),
            uuidMasked: l2Masked,
            usedGo: l2Prev?.usedGo || 0,
          });
        }
      }

      const primaryLine = nextLines[0];
      const totalUsed = Math.round(nextLines.reduce((sum, l) => sum + (Number(l.usedGo) || 0), 0) * 100) / 100;

      const updatedAcc: KjvpnVlessAccount = {
        ...editingAccount,
        nom: nextNom,
        host: nextHost,
        serverAdresse: primaryLine.serverAdresse,
        port: primaryLine.port,
        sni: primaryLine.sni,
        lines: nextLines,
        quotaGo: nextQuota,
        quotaUsedGo: totalUsed,
        expiration: nextExpIso,
        statut: editStatut,
        portalLogin: nextLogin,
        hasPortalPassword: Boolean(nextHash),
        portalSalt: nextSalt,
        portalHash: nextHash,
      };

      onUpdate(
        (prev) => ({
          ...prev,
          vlessAccounts: (prev.vlessAccounts || []).map((item) =>
            item.id === editingAccount.id ? updatedAcc : item
          ),
          resellers:
            role === 'reseller' && activeReseller && deltaQuota !== 0
              ? prev.resellers.map((r) =>
                  r.id === activeReseller.id
                    ? {
                        ...r,
                        quotaUtiliseGo: Math.max(
                          0,
                          Math.round((r.quotaUtiliseGo + deltaQuota) * 1000) / 1000
                        ),
                      }
                    : r
                )
              : prev.resellers,
        }),
        {
          op: 'Compte VLESS modifié',
          desc: `${updatedAcc.nom} (${nextLines.length} ligne${nextLines.length > 1 ? 's' : ''} · ${formatDataSmart(updatedAcc.quotaGo)}${nextPwd ? ' · mot de passe modifié' : ''})`,
        }
      );

      // Rebuild in-memory session links & JSONs automatically if present
      const existingSession = sessionResults[editingAccount.id];
      if (existingSession) {
        const rebuiltLines: GeneratedLineResult[] = nextLines.map((line, idx) => {
          const prevLine = existingSession.lines?.[idx];
          const rawUuid =
            prevLine?.rawUuid ||
            (idx === 0 ? existingSession.rawUuid : newUuidForL2 || createUniqueUuid(existingMaskedUuids));
          const remark = nextLines.length > 1 ? `${updatedAcc.nom} - ${line.label}` : updatedAcc.nom;
          return {
            id: line.id,
            label: line.label,
            serverAdresse: line.serverAdresse,
            port: line.port,
            sni: line.sni,
            rawUuid,
            vlessUri: buildVlessUri({
              uuid: rawUuid,
              serverAdresse: line.serverAdresse,
              port: line.port,
              transport: updatedAcc.transport,
              security: updatedAcc.security,
              host: updatedAcc.host,
              sni: line.sni,
              path: updatedAcc.path,
              allowInsecure: updatedAcc.allowInsecure,
              extraParams: updatedAcc.vlessExtraParams,
              paramOrder: updatedAcc.vlessParamOrder,
              remark,
            }),
            xrayJson: buildVlessXrayJson({
              uuid: rawUuid,
              serverAdresse: line.serverAdresse,
              port: line.port,
              transport: updatedAcc.transport,
              security: updatedAcc.security,
              host: updatedAcc.host,
              sni: line.sni,
              path: updatedAcc.path,
              allowInsecure: updatedAcc.allowInsecure,
              extraParams: updatedAcc.vlessExtraParams,
              remark,
            }),
          };
        });
        const effectivePwd = nextPwd || existingSession.portalPassword;
        const shareText = buildCombinedShareText({
          nom: updatedAcc.nom,
          clientNom: updatedAcc.clientNom,
          host: updatedAcc.host,
          transport: updatedAcc.transport,
          security: updatedAcc.security,
          quotaGo: updatedAcc.quotaGo,
          expirationIso: updatedAcc.expiration,
          lines: rebuiltLines,
          portalUrl: existingSession.portalUrl,
          portalLogin: nextLogin,
          portalPassword: effectivePwd,
          includeServerDetails: isSuperAdmin,
        });
        const updatedResult: GeneratedResult = {
          account: updatedAcc,
          lines: rebuiltLines,
          vlessUri: rebuiltLines[0].vlessUri,
          xrayJson: rebuiltLines[0].xrayJson,
          portalUrl: existingSession.portalUrl,
          portalLogin: nextLogin,
          portalPassword: effectivePwd,
          shareText,
          rawUuid: rebuiltLines[0].rawUuid,
        };
        setSessionResults((prev) => ({ ...prev, [updatedAcc.id]: updatedResult }));
      }

      setEditingAccount(null);
      if (isLiveKjvpnDomain()) {
        const synced = await syncUpdateVlessAccount(updatedAcc.id, {
          nom: updatedAcc.nom,
          clientNom: updatedAcc.clientNom,
          portalLogin: updatedAcc.portalLogin,
          portalPassword: nextPwd || undefined,
          quotaGo: updatedAcc.quotaGo,
          quotaUsedGo: updatedAcc.quotaUsedGo,
          expiration: updatedAcc.expiration,
          statut: updatedAcc.statut,
          host: updatedAcc.host,
          lines: updatedAcc.lines?.map((l, idx) => ({
            id: l.id,
            label: l.label,
            serverAdresse: l.serverAdresse,
            port: l.port,
            sni: l.sni,
            uuidMasked: l.uuidMasked,
            usedGo: l.usedGo,
            rawUuid: idx === 1 && newUuidForL2 ? newUuidForL2 : undefined,
          })),
        });
        if (!synced.ok) {
          onNotify(`Modifié localement, mais erreur VPS : ${synced.error || 'échec synchro'}`);
          return;
        }
      }
      onNotify(`Compte « ${updatedAcc.nom} » mis à jour.`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRegenerateAll = async (acc: KjvpnVlessAccount) => {
    const freshPwd = generateAccountPassword(10);
    const { salt, hash } = await hashPortalPassword(freshPwd);
    const portalCode = acc.portalCode || generatePortalCode();
    const portalLoginVal = acc.portalLogin || buildPortalLoginSlug(acc.clientNom || acc.nom);
    const portalUrl = buildClientPortalUrl(portalCode);

    const linkedServer = acc.serverId
      ? state.servers.find((s) => s.id === acc.serverId)
      : undefined;
    const defs = linkedServer ? deriveServerVlessDefaults(linkedServer) : null;

    const effectiveTransport = defs?.transport || acc.transport;
    const effectiveSecurity = defs?.security || acc.security;
    const effectivePath = defs ? defs.path : acc.path || '';
    const effectiveMode = defs?.mode || acc.vlessMode || 'direct';
    const effectiveInsecure = defs ? defs.allowInsecure : Boolean(acc.allowInsecure);
    const effectiveHost = acc.host;
    const effectiveExtra = defs?.extraParams || acc.vlessExtraParams;
    const effectiveOrder = defs?.paramOrder || acc.vlessParamOrder;

    const sourceLines = getEffectiveLines(acc);
    const taken = new Set(existingMaskedUuids);
    const generatedLines: GeneratedLineResult[] = sourceLines.map((line, idx) => {
      const freshUuid = createUniqueUuid(taken);
      taken.add(maskUuid(freshUuid));
      const addr = idx === 0 ? linkedServer?.domaine || line.serverAdresse : line.serverAdresse;
      const p = idx === 0 ? defs?.port || line.port : line.port;
      const remark = sourceLines.length > 1 ? `${acc.nom} - ${line.label}` : acc.nom;
      return {
        id: line.id,
        label: line.label,
        serverAdresse: addr,
        port: p,
        sni: line.sni,
        rawUuid: freshUuid,
        vlessUri: buildVlessUri({
          uuid: freshUuid,
          serverAdresse: addr,
          port: p,
          transport: effectiveTransport,
          security: effectiveSecurity,
          host: effectiveHost,
          sni: line.sni,
          path: effectivePath,
          allowInsecure: effectiveInsecure,
          extraParams: effectiveExtra,
          paramOrder: effectiveOrder,
          remark,
        }),
        xrayJson: buildVlessXrayJson({
          uuid: freshUuid,
          serverAdresse: addr,
          port: p,
          transport: effectiveTransport,
          security: effectiveSecurity,
          host: effectiveHost,
          sni: line.sni,
          path: effectivePath,
          allowInsecure: effectiveInsecure,
          extraParams: effectiveExtra,
          remark,
        }),
      };
    });

    const updatedLines: KjvpnVlessLine[] = generatedLines.map((gl, idx) => ({
      id: gl.id,
      label: gl.label,
      serverAdresse: gl.serverAdresse,
      port: gl.port,
      sni: gl.sni,
      uuidMasked: maskUuid(gl.rawUuid),
      usedGo: sourceLines[idx]?.usedGo || 0,
    }));

    const primary = updatedLines[0];
    const updatedAcc: KjvpnVlessAccount = {
      ...acc,
      serverAdresse: primary.serverAdresse,
      port: primary.port,
      transport: effectiveTransport,
      security: effectiveSecurity,
      path: effectivePath,
      vlessMode: effectiveMode,
      allowInsecure: effectiveInsecure,
      vlessExtraParams: effectiveExtra,
      vlessParamOrder: effectiveOrder,
      host: effectiveHost,
      sni: primary.sni,
      uuidMasked: primary.uuidMasked,
      lines: updatedLines,
      portalCode,
      portalLogin: portalLoginVal,
      hasPortalPassword: true,
      portalSalt: salt,
      portalHash: hash,
    };

    onUpdate(
      (prev) => ({
        ...prev,
        vlessAccounts: (prev.vlessAccounts || []).map((item) =>
          item.id === acc.id ? updatedAcc : item
        ),
      }),
      {
        op: 'Accès VLESS régénéré',
        desc: `${acc.nom} (${updatedLines.length} ligne${updatedLines.length > 1 ? 's' : ''})`,
      }
    );

    const shareText = buildCombinedShareText({
      nom: updatedAcc.nom,
      clientNom: updatedAcc.clientNom,
      host: updatedAcc.host,
      transport: updatedAcc.transport,
      security: updatedAcc.security,
      quotaGo: updatedAcc.quotaGo,
      expirationIso: updatedAcc.expiration,
      lines: generatedLines,
      portalUrl,
      portalLogin: portalLoginVal,
      portalPassword: freshPwd,
      includeServerDetails: isSuperAdmin,
    });

    const result: GeneratedResult = {
      account: updatedAcc,
      lines: generatedLines,
      vlessUri: generatedLines[0].vlessUri,
      xrayJson: generatedLines[0].xrayJson,
      portalUrl,
      portalLogin: portalLoginVal,
      portalPassword: freshPwd,
      shareText,
      rawUuid: generatedLines[0].rawUuid,
    };

    setSessionResults((prev) => ({ ...prev, [acc.id]: result }));
    setResultModal(result);
    setResultTab(isSuperAdmin ? 'uri' : 'portal');
    setCopiedKey(null);
    if (isLiveKjvpnDomain()) {
      const synced = await syncUpdateVlessAccount(acc.id, {
        nom: updatedAcc.nom,
        portalLogin: portalLoginVal,
        portalPassword: freshPwd,
        lines: generatedLines.map((gl, idx) => ({
          id: gl.id,
          label: gl.label,
          serverAdresse: gl.serverAdresse,
          port: gl.port,
          sni: gl.sni,
          uuidMasked: maskUuid(gl.rawUuid),
          usedGo: sourceLines[idx]?.usedGo || 0,
          rawUuid: gl.rawUuid,
        })),
        replaceUuids: true,
      });
      if (!synced.ok) {
        onNotify(`Régénéré localement, mais erreur VPS : ${synced.error || 'échec synchro'}`);
        return;
      }
    }
    onNotify(
      generatedLines.length > 1
        ? `${generatedLines.length} liens, ${generatedLines.length} JSON et mot de passe régénérés pour « ${acc.nom} ».`
        : `Lien, JSON et mot de passe régénérés pour « ${acc.nom} ».`
    );
  };

  const handleToggleStatus = (acc: KjvpnVlessAccount) => {
    const nextStatus = acc.statut === 'actif' ? 'suspendu' : 'actif';
    onUpdate(
      (prev) => ({
        ...prev,
        vlessAccounts: (prev.vlessAccounts || []).map((item) =>
          item.id === acc.id ? { ...item, statut: nextStatus } : item
        ),
      }),
      {
        op: nextStatus === 'actif' ? 'Compte VLESS réactivé' : 'Compte VLESS suspendu',
        desc: acc.nom,
      }
    );
    if (isLiveKjvpnDomain()) {
      void syncUpdateVlessAccount(acc.id, { statut: nextStatus }).then((res) => {
        if (!res.ok) {
          onNotify(`Statut modifié localement, mais erreur VPS : ${res.error || 'échec synchro'}`);
        }
      });
    }
    onNotify(
      `Compte « ${acc.nom} » ${nextStatus === 'actif' ? 'réactivé' : 'suspendu'}.`
    );
  };

  const handleDelete = (acc: KjvpnVlessAccount) => {
    onUpdate(
      (prev) => ({
        ...prev,
        vlessAccounts: (prev.vlessAccounts || []).filter((item) => item.id !== acc.id),
      }),
      { op: 'Compte VLESS supprimé', desc: acc.nom }
    );
    setSessionResults((prev) => {
      const copy = { ...prev };
      delete copy[acc.id];
      return copy;
    });
    setConfirmDel(null);
    if (isLiveKjvpnDomain()) {
      void syncDeleteVlessAccount(acc.id).then((res) => {
        if (!res.ok) {
          onNotify(`Supprimé localement, mais erreur VPS : ${res.error || 'échec synchro'}`);
        }
      });
    }
    onNotify(`Compte « ${acc.nom} » supprimé.`);
  };

  const copyText = (text: string, key: string, msg: string) => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopiedKey(key);
        onNotify(msg);
        window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
      },
      () => onNotify('Copie impossible sur cet appareil.')
    );
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedAccounts.filter((a) => {
      if (statusFilter !== 'all' && a.statut !== statusFilter) return false;
      if (!q) return true;
      return (
        a.nom.toLowerCase().includes(q) ||
        a.clientNom.toLowerCase().includes(q) ||
        (a.host || '').toLowerCase().includes(q) ||
        (a.portalLogin || '').toLowerCase().includes(q) ||
        (isSuperAdmin &&
          (a.serverNom.toLowerCase().includes(q) ||
            a.serverAdresse.toLowerCase().includes(q) ||
            (a.sni || '').toLowerCase().includes(q)))
      );
    });
  }, [scopedAccounts, search, statusFilter, isSuperAdmin]);

  const stats = useMemo(() => {
    const total = scopedAccounts.length;
    const actifs = scopedAccounts.filter((a) => a.statut === 'actif').length;
    const suspendus = total - actifs;
    const enLigne = scopedAccounts.filter((a) => Boolean(a.online)).length;
    const speedTotalKbps = scopedAccounts.reduce(
      (sum, a) => sum + (a.online ? Number(a.speedKbps) || 0 : 0),
      0
    );
    const usedTotalGo = scopedAccounts.reduce((sum, a) => sum + getTotalUsedGo(a), 0);
    const volumeGo = scopedAccounts.reduce((acc, a) => acc + (a.quotaGo || 0), 0);
    return { total, actifs, suspendus, enLigne, speedTotalKbps, usedTotalGo, volumeGo };
  }, [scopedAccounts]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#F1F5F9]">Comptes VLESS</h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            {isSuperAdmin ? (
              <>
                Générez, suivez en direct les utilisateurs <span className="text-[#10B981]">en ligne</span> et partagez le lien de suivi client.
              </>
            ) : (
              <>
                Générez et suivez en direct les comptes VLESS de vos clients (consommation, statut en ligne et lien de suivi).
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isLiveKjvpnDomain() && (
            <button
              type="button"
              onClick={() => void refreshLiveStats(true)}
              className={btnGhost}
              title="Actualiser les utilisateurs en ligne et la consommation"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#10B981] ${refreshingStats ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          )}
          <button
            type="button"
            disabled={availableServers.length === 0}
            onClick={() => openCreateForServer()}
            className={btnPrimary}
          >
            <Plus className="w-4 h-4" />
            Générer un compte VLESS
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">En ligne maintenant</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tabular-nums text-[#10B981]">
              {stats.enLigne}
            </span>
            <span className="text-[11px] text-[#64748B]">/ {stats.actifs} actif(s)</span>
          </div>
          {stats.speedTotalKbps > 0 && (
            <div className="text-[11px] font-mono text-[#38BDF8]">
              {formatSpeedKbps(stats.speedTotalKbps)}
            </div>
          )}
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Comptes créés</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#F1F5F9]">{stats.total}</div>
          {stats.suspendus > 0 && (
            <div className="text-[11px] text-[#FCD34D]">{stats.suspendus} suspendu(s)</div>
          )}
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Données consommées</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#38BDF8]">
            {formatDataSmart(stats.usedTotalGo)}
          </div>
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">
            {role === 'reseller' ? 'Mon quota disponible' : 'Volume total alloué'}
          </div>
          <div className="text-2xl font-extrabold tabular-nums text-[#F1F5F9]">
            {role === 'reseller' ? formatDataSmart(resellerRemainingGo) : formatDataSmart(stats.volumeGo)}
          </div>
        </div>
      </div>

      {/* Linked VLESS Servers Strip — SUPER ADMIN ONLY */}
      {isSuperAdmin && (
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-[#10B981]/15 text-[#10B981] flex items-center justify-center shrink-0">
                <Server className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#F1F5F9]">
                  Serveurs VLESS configurés (source : section Serveurs)
                </h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Choisissez un serveur : tous ses réglages techniques et son Host par défaut sont chargés automatiquement (masqués pour les sous-admins et revendeurs).
                </p>
              </div>
            </div>
            {onOpenServers && (
              <button type="button" onClick={onOpenServers} className={btnGhost}>
                <Server className="w-3.5 h-3.5" />
                Configurer dans Serveurs
              </button>
            )}
          </div>

          {availableServers.length === 0 ? (
            <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/30 p-4 text-xs text-[#FCD34D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                Aucun serveur VLESS disponible. Configurez d’abord un serveur <strong>Standard Xray</strong> ou <strong>Proxy WS-to-WS</strong> dans <strong>Serveurs</strong>.
              </span>
              {onOpenServers && (
                <button type="button" onClick={onOpenServers} className={btnGhost}>
                  Ouvrir Serveurs
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {availableServers.map((srv) => {
                const defs = deriveServerVlessDefaults(srv);
                return (
                  <div
                    key={srv.id}
                    className="rounded-xl bg-[#0D1219] border border-[#1E293B] hover:border-[#334155] p-3.5 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#F1F5F9] truncate">{srv.nom}</div>
                          <div className="text-[11px] font-mono text-[#94A3B8] truncate">
                            {srv.domaine}:{defs.port}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                            defs.mode === 'ws-proxy'
                              ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                              : 'bg-[#10B981]/15 text-[#10B981]'
                          }`}
                        >
                          {defs.mode === 'ws-proxy' ? 'Proxy WS-to-WS' : 'Standard Xray'}
                        </span>
                      </div>
                      <div className="space-y-0.5 text-[11px] font-mono text-[#94A3B8]">
                        <div className="truncate">
                          Host : <span className="text-[#CBD5E1]">{defs.defaultHost || '—'}</span>
                        </div>
                        <div className="truncate">
                          SNI : <span className="text-[#38BDF8]">{defs.defaultSni || '—'}</span>
                        </div>
                        <div className="text-[10px] uppercase text-[#64748B]">
                          {defs.transport} · {defs.security}
                          {defs.transport === 'ws' && defs.path ? ` · ${defs.path}` : ''}
                          {srv.sourceMode === 'relay' ? ' · Relais' : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateForServer(srv)}
                      className={`${btnGhost} w-full justify-center`}
                    >
                      <Plus className="w-3.5 h-3.5 text-[#10B981]" />
                      Générer pour un client
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Friendly info banner if no server ready for Sub-Admin/Reseller */}
      {!isSuperAdmin && availableServers.length === 0 && (
        <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/30 p-4 text-xs text-[#FCD34D]">
          Aucun serveur VLESS n’est encore prêt. Contactez le Super Admin pour activer le service.
        </div>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isSuperAdmin
                ? 'Rechercher compte, client, serveur, Host ou SNI…'
                : 'Rechercher compte, client ou Host…'
            }
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="inline-flex rounded-lg border border-[#1E293B] bg-[#0D1219] p-1 gap-1 self-start">
          {(
            [
              { id: 'all', label: 'Tous' },
              { id: 'actif', label: 'Actifs' },
              { id: 'suspendu', label: 'Suspendus' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-[#10B981]/15 text-[#10B981]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-[11px] uppercase tracking-wider text-[#64748B]">
                <th className="py-3 px-4 font-semibold">Compte & UUID unique</th>
                <th className="py-3 px-4 font-semibold">Client / Suivi</th>
                {isSuperAdmin && <th className="py-3 px-4 font-semibold">Serveur lié</th>}
                <th className="py-3 px-4 font-semibold">
                  {isSuperAdmin ? 'Host / SNI' : 'Host'}
                </th>
                <th className="py-3 px-4 font-semibold">Quota & Exp.</th>
                <th className="py-3 px-4 font-semibold">Statut</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-xs">
              {filtered.map((acc) => {
                const sessionRes = sessionResults[acc.id];
                const isExpired = new Date(acc.expiration).getTime() <= Date.now();
                const accLines = getEffectiveLines(acc);
                const totalUsed = getTotalUsedGo(acc);
                return (
                  <tr key={acc.id} className="hover:bg-[#151D28]/60 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-[#F1F5F9]">{acc.nom}</div>
                      <div className="text-[11px] font-mono text-[#64748B]">{acc.uuidMasked}</div>
                      {accLines.length > 1 && (
                        <div className="text-[10px] font-medium text-[#38BDF8] mt-0.5">
                          {accLines.length} lignes · {accLines.map((l) => l.label).join(' / ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-[#CBD5E1]">{acc.clientNom}</div>
                      {acc.portalLogin && (
                        <div className="text-[10px] font-mono text-[#38BDF8]">
                          Suivi : {acc.portalLogin}
                        </div>
                      )}
                    </td>
                    {isSuperAdmin && (
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-[#CBD5E1] font-medium">{acc.serverNom}</div>
                        <div className="text-[10px] font-mono text-[#64748B]">
                          {accLines[0]?.serverAdresse || acc.serverAdresse}:{accLines[0]?.port || acc.port} ·{' '}
                          {acc.vlessMode === 'ws-proxy' ? 'Proxy WS' : 'Standard'}
                        </div>
                        {accLines[1] && (
                          <div className="text-[10px] font-mono text-[#38BDF8]">
                            + {accLines[1].serverAdresse}:{accLines[1].port}
                          </div>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-[11px] font-mono text-[#CBD5E1]">
                        {isSuperAdmin ? `H : ${acc.host || '—'}` : acc.host || '—'}
                      </div>
                      {isSuperAdmin && (
                        <div className="text-[11px] font-mono text-[#38BDF8]">
                          S1 : {accLines[0]?.sni || acc.sni || '—'}
                        </div>
                      )}
                      {isSuperAdmin && accLines[1] && (
                        <div className="text-[11px] font-mono text-[#10B981]">
                          S2 : {accLines[1].sni || '—'}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-[#CBD5E1]">
                        {acc.quotaGo > 0 ? formatDataSmart(acc.quotaGo) : 'Illimité'}
                      </div>
                      <div className="text-[10px] font-mono text-[#10B981]">
                        {formatDataSmart(totalUsed)} utilisés
                      </div>
                      {acc.quotaGo > 0 ? (
                        <div
                          className={`text-[10px] font-mono ${
                            totalUsed >= acc.quotaGo ? 'text-[#FCA5A5]' : 'text-[#38BDF8]'
                          }`}
                        >
                          {totalUsed >= acc.quotaGo
                            ? 'Reste : 0 Mo (épuisé)'
                            : `Reste : ${formatDataSmart(Math.max(0, acc.quotaGo - totalUsed))}`}
                        </div>
                      ) : (
                        <div className="text-[10px] font-mono text-[#64748B]">Reste : Illimité</div>
                      )}
                      {accLines.length > 1 && (
                        <div className="text-[10px] font-mono text-[#64748B]">
                          {accLines
                            .map((l, idx) => `L${idx + 1}: ${formatDataSmart(Number(l.usedGo) || 0)}`)
                            .join(' · ')}
                        </div>
                      )}
                      <div
                        className={`text-[10px] ${
                          isExpired ? 'text-[#FCA5A5]' : 'text-[#64748B]'
                        }`}
                      >
                        {formatDateFr(acc.expiration)}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            acc.statut === 'actif' && !isExpired
                              ? 'bg-[#10B981]/15 text-[#10B981]'
                              : acc.statut === 'suspendu'
                                ? 'bg-[#D97706]/15 text-[#FCD34D]'
                                : 'bg-[#DC2626]/15 text-[#FCA5A5]'
                          }`}
                        >
                          {acc.statut === 'suspendu'
                            ? 'Suspendu'
                            : isExpired
                              ? 'Expiré'
                              : 'Actif'}
                        </span>
                        {acc.statut === 'actif' && !isExpired && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                              acc.online ? 'text-[#10B981]' : 'text-[#64748B]'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                acc.online ? 'bg-[#10B981] animate-pulse' : 'bg-[#475569]'
                              }`}
                            />
                            {acc.online
                              ? `En ligne${acc.speedKbps ? ` · ${formatSpeedKbps(acc.speedKbps)}` : ''}`
                              : 'Hors ligne'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(acc)}
                          className={btnGhost}
                          title="Modifier le compte (Host, quota, durée, mot de passe…)"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#10B981]" />
                          Modifier
                        </button>
                        {sessionRes && (
                          <button
                            type="button"
                            onClick={() => {
                              setResultModal(sessionRes);
                              setResultTab(isSuperAdmin ? 'uri' : 'portal');
                            }}
                            className={btnGhost}
                            title="Ouvrir la fiche (lien, JSON, suivi)"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                            Fiche
                          </button>
                        )}
                        {acc.portalCode && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                copyText(
                                  buildClientPortalUrl(acc.portalCode || ''),
                                  `suivi_${acc.id}`,
                                  'Lien de suivi client copié !'
                                )
                              }
                              className={btnGhost}
                              title="Copier le vrai lien public à envoyer au client"
                            >
                              {copiedKey === `suivi_${acc.id}` ? (
                                <Check className="w-3.5 h-3.5 text-[#10B981]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 text-[#38BDF8]" />
                              )}
                              Lien suivi
                            </button>
                            <a
                              href={buildClientPortalUrl(acc.portalCode)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={btnGhost}
                              title="Ouvrir le vrai portail client dans un nouvel onglet"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8]" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setPortalPreviewAccount(acc)}
                              className={btnGhost}
                              title="Aperçu intégré de la page de suivi"
                            >
                              <Activity className="w-3.5 h-3.5 text-[#94A3B8]" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRegenerateAll(acc)}
                          className={btnGhost}
                          title="Régénérer UUID unique, JSON et mot de passe client"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(acc)}
                          className={btnGhost}
                          title={acc.statut === 'actif' ? 'Suspendre' : 'Réactiver'}
                        >
                          {acc.statut === 'actif' ? (
                            <PauseCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDel(acc)}
                          className={btnDanger}
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={isSuperAdmin ? 7 : 6}
                    className="py-10 px-4 text-center text-xs text-[#64748B]"
                  >
                    Aucun compte VLESS généré pour le moment. Cliquez sur « Générer un compte VLESS ».
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Note */}
      <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/30 px-4 py-3 flex items-start gap-2.5 text-xs text-[#FCD34D]">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Par sécurité, les liens complets, scripts JSON et mots de passe clients ne sont pas stockés en clair dans le navigateur. La consommation réelle (Ko / Mo / Go) et le statut en ligne sont actualisés automatiquement depuis Xray toutes les 15 secondes.
        </p>
      </div>

      {/* CREATE VLESS ACCOUNT MODAL */}
      <KjvpnModal
        open={createOpen}
        title="Générer un compte VLESS pour un client"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {/* Server selector & inherited info — SUPER ADMIN ONLY */}
          {isSuperAdmin && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  Serveur VLESS (configuré dans Serveurs)
                </label>
                <select
                  value={selectedServerId}
                  onChange={(e) => handleSelectServerInModal(e.target.value)}
                  className={inputCls}
                >
                  {availableServers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nom} — {s.vlessMode === 'ws-proxy' ? 'Proxy WS-to-WS' : 'Standard Xray'} ({s.domaine}:{s.port})
                    </option>
                  ))}
                </select>
              </div>

              {selectedServer && serverDefaults && (
                <div className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8] font-medium">Paramètres hérités du serveur</span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        serverDefaults.mode === 'ws-proxy'
                          ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                          : 'bg-[#10B981]/15 text-[#10B981]'
                      }`}
                    >
                      {serverDefaults.mode === 'ws-proxy' ? 'VLESS Proxy WS-to-WS' : 'Standard Xray'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[#CBD5E1]">
                    <div>
                      <span className="text-[#64748B]">Adresse : </span>
                      {selectedServer.domaine}:{serverDefaults.port}
                    </div>
                    <div>
                      <span className="text-[#64748B]">Type : </span>
                      {serverDefaults.transport.toUpperCase()} / {serverDefaults.security.toUpperCase()}
                    </div>
                    {serverDefaults.transport === 'ws' && serverDefaults.path && (
                      <div className="truncate">
                        <span className="text-[#64748B]">Path : </span>
                        {serverDefaults.path}
                      </div>
                    )}
                  </div>
                  {serverDefaults.extraParams && Object.keys(serverDefaults.extraParams).length > 0 && (
                    <div className="pt-1.5 border-t border-[#1E293B] text-[10px] text-[#94A3B8] font-mono break-all">
                      <span className="text-[#10B981]">Options conservées : </span>
                      {Object.keys(serverDefaults.extraParams).join(', ')}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Host field (ALL roles) + 2 operator lines (SNI & addresses SUPER ADMIN ONLY) */}
          {serverDefaults && (
            <div className="rounded-xl bg-[#0B0F14] border border-[#10B981]/35 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#10B981]">
                  {isSuperAdmin
                    ? 'Host partagé & profils opérateurs'
                    : 'Host du client (modifiable)'}
                </span>
                {(host !== serverDefaults.defaultHost ||
                  (isSuperAdmin && sni !== serverDefaults.defaultSni)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setHost(serverDefaults.defaultHost);
                      if (isSuperAdmin) setSni(serverDefaults.defaultSni);
                    }}
                    className="text-[11px] font-medium text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Rétablir défaut
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  Host partagé (modifiable)
                </label>
                <input
                  type="text"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="host.operateur.cm"
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>

              {!isSuperAdmin && selectedServer?.secondaryEnabled && (
                <div className="rounded-lg bg-[#121821] border border-[#38BDF8]/30 px-3 py-2 text-[11px] text-[#CBD5E1]">
                  <span className="font-semibold text-[#38BDF8]">2 lignes opérateurs actives :</span>{' '}
                  {selectedServer.primaryOperatorLabel || 'Opérateur 1'} &amp;{' '}
                  {selectedServer.secondaryLabel || 'Opérateur 2'} (adresses et SNI gérés par le Super Admin). Deux liens VLESS et deux JSON seront générés automatiquement.
                </div>
              )}

              {isSuperAdmin && (
                <>
                  {/* Line 1 */}
                  <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-[#10B981]">
                      Ligne 1 · {selectedServer?.domaine}:{serverDefaults.port}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] text-[#94A3B8]">Nom opérateur 1</label>
                        <input
                          type="text"
                          value={line1Label}
                          onChange={(e) => setLine1Label(e.target.value)}
                          placeholder="Ex : MTN"
                          className={`${inputCls} text-xs`}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] text-[#94A3B8]">SNI ligne 1</label>
                        <input
                          type="text"
                          value={sni}
                          onChange={(e) => setSni(e.target.value)}
                          placeholder="sni-operateur1.cm"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Line 2 toggle + fields */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(enableLine2)}
                      onChange={(e) => setEnableLine2(e.target.checked)}
                      className="accent-[#10B981] w-4 h-4"
                    />
                    <span className="text-xs font-semibold text-[#38BDF8]">
                      Générer aussi une 2ᵉ ligne opérateur (2 liens + 2 JSON pour ce client)
                    </span>
                  </label>

                  {enableLine2 && (
                    <div className="rounded-lg bg-[#121821] border border-[#38BDF8]/30 p-3 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-[#94A3B8]">Nom opérateur 2</label>
                          <input
                            type="text"
                            value={line2Label}
                            onChange={(e) => setLine2Label(e.target.value)}
                            placeholder="Ex : Orange"
                            className={`${inputCls} text-xs`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-[#94A3B8]">Port ligne 2</label>
                          <input
                            type="number"
                            min={1}
                            max={65535}
                            value={line2Port}
                            onChange={(e) => setLine2Port(e.target.value)}
                            className={`${inputCls} font-mono text-xs`}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-[#94A3B8]">Adresse ligne 2</label>
                          <input
                            type="text"
                            value={line2Address}
                            onChange={(e) => setLine2Address(e.target.value)}
                            placeholder="adresse-operateur2.com"
                            className={`${inputCls} font-mono text-xs`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-[#94A3B8]">SNI ligne 2</label>
                          <input
                            type="text"
                            value={line2Sni}
                            onChange={(e) => setLine2Sni(e.target.value)}
                            placeholder="sni-operateur2.cm"
                            className={`${inputCls} font-mono text-xs`}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Client</label>
              <select
                value={clientId}
                onChange={(e) => {
                  const id = e.target.value;
                  setClientId(id);
                  const found = scopedClients.find((c) => c.id === id);
                  if (found) {
                    setNom(
                      isSuperAdmin && selectedServer
                        ? `${selectedServer.nom} · ${found.nom}`
                        : `VLESS · ${found.nom}`
                    );
                    setPortalLogin(buildPortalLoginSlug(found.nom));
                  }
                }}
                className={inputCls}
              >
                <option value="">Client libre (iPhone)</option>
                {scopedClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom} ({c.telephone})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Nom du compte (remarque)</label>
              <input
                type="text"
                value={nom}
                onChange={(e) => {
                  const val = e.target.value;
                  setNom(val);
                  if (!portalLogin.trim() || portalLogin === buildPortalLoginSlug(nom)) {
                    setPortalLogin(val ? buildPortalLoginSlug(val) : '');
                  }
                }}
                placeholder="Ex : iPhone Paul 10Go"
                className={inputCls}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">
              Identifiant unique client (UUID généré automatiquement)
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                readOnly
                value={uuidValue}
                className={`${inputCls} font-mono text-[11px] opacity-90`}
              />
              <button
                type="button"
                onClick={() => {
                  const u1 = createUniqueUuid(existingMaskedUuids);
                  const taken = new Set(existingMaskedUuids);
                  taken.add(maskUuid(u1));
                  setUuidValue(u1);
                  setUuidValue2(createUniqueUuid(taken));
                }}
                className={btnGhost}
                title="Générer un autre UUID unique"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Nouveau
              </button>
            </div>
          </div>

          {/* Client consumption portal credentials */}
          <div className="rounded-xl bg-[#0B0F14] border border-[#38BDF8]/35 p-3.5 space-y-3">
            <div className="text-xs font-semibold text-[#38BDF8] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Accès client — suivi de consommation (hors panel admin)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Identifiant client</label>
                <input
                  type="text"
                  value={portalLogin}
                  onChange={(e) => setPortalLogin(e.target.value)}
                  placeholder="Ex : paul.iphone"
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Mot de passe client</label>
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type={showPortalPwd ? 'text' : 'password'}
                      required
                      value={portalPassword}
                      onChange={(e) => setPortalPassword(e.target.value)}
                      placeholder="Mot de passe"
                      className={`${inputCls} font-mono text-xs pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPortalPwd((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                      aria-label="Afficher ou masquer"
                    >
                      {showPortalPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPortalPassword(generateAccountPassword(10));
                      setShowPortalPwd(true);
                    }}
                    className={btnGhost}
                    title="Générer un mot de passe aléatoire"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  Quota ({quotaUnit === 'mo' ? 'Mo' : 'Go'})
                  {role === 'reseller' ? ` · dispo ${formatDataSmart(resellerRemainingGo)}` : ''}
                </label>
                <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F14] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => switchQuotaUnit('mo')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      quotaUnit === 'mo'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Mo
                  </button>
                  <button
                    type="button"
                    onClick={() => switchQuotaUnit('go')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      quotaUnit === 'go'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Go
                  </button>
                </div>
              </div>
              <input
                type="number"
                min={0}
                step="any"
                value={quotaGo}
                onChange={(e) => setQuotaGo(e.target.value)}
                placeholder={quotaUnit === 'mo' ? 'Ex : 500 (0 = illimité)' : 'Ex : 10 (0 = illimité)'}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Durée (jours)</label>
              <input
                type="number"
                min={1}
                value={dureeJours}
                onChange={(e) => setDureeJours(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          {/* Live complete URI previews — SUPER ADMIN ONLY */}
          {isSuperAdmin && previewUris.length > 0 && (
            <div className="space-y-2">
              {previewUris.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-3 space-y-1.5"
                >
                  <div className="text-[11px] font-medium text-[#94A3B8] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#10B981]" />
                    Aperçu lien {previewUris.length > 1 ? `${idx + 1} (${item.label})` : 'VLESS complet'}
                  </div>
                  <div className="font-mono text-[11px] text-[#CBD5E1] break-all select-all">
                    {item.uri}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" disabled={submitting} className={btnPrimary}>
              {submitting
                ? 'Génération…'
                : (isSuperAdmin ? enableLine2 : Boolean(selectedServer?.secondaryEnabled))
                  ? 'Générer 2 liens + 2 JSON + suivi'
                  : 'Générer lien + JSON + accès client'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      {/* EDIT EXISTING VLESS ACCOUNT MODAL (Host, SNI for Admin only, Quota +/-, Expiry, Password, Status) */}
      <KjvpnModal
        open={Boolean(editingAccount)}
        title={`Modifier le compte — ${editingAccount?.nom || ''}`}
        onClose={() => setEditingAccount(null)}
      >
        {editingAccount && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Nom du compte</label>
                <input
                  type="text"
                  required
                  value={editNom}
                  onChange={(e) => setEditNom(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Statut</label>
                <select
                  value={editStatut}
                  onChange={(e) => setEditStatut(e.target.value as 'actif' | 'suspendu')}
                  className={inputCls}
                >
                  <option value="actif">Actif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>
            </div>

            {/* Host (ALL roles) + 2 operator lines (SUPER ADMIN ONLY) */}
            <div className="rounded-xl bg-[#0B0F14] border border-[#10B981]/35 p-3.5 space-y-3">
              <div className="text-xs font-semibold text-[#10B981]">
                {isSuperAdmin
                  ? 'Modifier le Host et les profils opérateurs'
                  : 'Modifier le Host du client'}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#CBD5E1]">Host partagé</label>
                <input
                  type="text"
                  value={editHost}
                  onChange={(e) => setEditHost(e.target.value)}
                  placeholder="host.operateur.cm"
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>

              {isSuperAdmin && (
                <>
                  <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-[#10B981]">Ligne 1</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={editLine1Label}
                        onChange={(e) => setEditLine1Label(e.target.value)}
                        placeholder="Nom opérateur 1"
                        className={`${inputCls} text-xs`}
                      />
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={editLine1Port}
                        onChange={(e) => setEditLine1Port(e.target.value)}
                        placeholder="Port"
                        className={`${inputCls} font-mono text-xs`}
                      />
                      <input
                        type="text"
                        value={editLine1Address}
                        onChange={(e) => setEditLine1Address(e.target.value)}
                        placeholder="Adresse ligne 1"
                        className={`${inputCls} font-mono text-xs`}
                      />
                      <input
                        type="text"
                        value={editSni}
                        onChange={(e) => setEditSni(e.target.value)}
                        placeholder="SNI ligne 1"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editEnableLine2)}
                      onChange={(e) => setEditEnableLine2(e.target.checked)}
                      className="accent-[#10B981] w-4 h-4"
                    />
                    <span className="text-xs font-semibold text-[#38BDF8]">
                      Activer la 2ᵉ ligne opérateur
                    </span>
                  </label>

                  {editEnableLine2 && (
                    <div className="rounded-lg bg-[#121821] border border-[#38BDF8]/30 p-3 space-y-2">
                      <div className="text-[11px] font-semibold text-[#38BDF8]">Ligne 2</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={editLine2Label}
                          onChange={(e) => setEditLine2Label(e.target.value)}
                          placeholder="Nom opérateur 2"
                          className={`${inputCls} text-xs`}
                        />
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={editLine2Port}
                          onChange={(e) => setEditLine2Port(e.target.value)}
                          placeholder="Port"
                          className={`${inputCls} font-mono text-xs`}
                        />
                        <input
                          type="text"
                          value={editLine2Address}
                          onChange={(e) => setEditLine2Address(e.target.value)}
                          placeholder="Adresse ligne 2"
                          className={`${inputCls} font-mono text-xs`}
                        />
                        <input
                          type="text"
                          value={editLine2Sni}
                          onChange={(e) => setEditLine2Sni(e.target.value)}
                          placeholder="SNI ligne 2"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Quota adjustment with quick +/- buttons */}
            <div className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#CBD5E1]">
                  Quota total ({editQuotaUnit === 'mo' ? 'Mo' : 'Go'})
                </label>
                <div className="flex items-center gap-2">
                  {role === 'reseller' && (
                    <span className="text-[11px] text-[#94A3B8]">
                      Dispo : {formatDataSmart(resellerRemainingGo)}
                    </span>
                  )}
                  <div className="inline-flex rounded-md border border-[#1E293B] bg-[#121821] p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => switchEditQuotaUnit('mo')}
                      className={`px-2 py-0.5 rounded transition-colors ${
                        editQuotaUnit === 'mo'
                          ? 'bg-[#10B981] text-[#04130E]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Mo
                    </button>
                    <button
                      type="button"
                      onClick={() => switchEditQuotaUnit('go')}
                      className={`px-2 py-0.5 rounded transition-colors ${
                        editQuotaUnit === 'go'
                          ? 'bg-[#10B981] text-[#04130E]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Go
                    </button>
                  </div>
                </div>
              </div>
              <input
                type="number"
                min={0}
                step="any"
                value={editQuotaGo}
                onChange={(e) => setEditQuotaGo(e.target.value)}
                className={`${inputCls} font-mono`}
              />
              <div className="flex flex-wrap gap-1.5">
                {(editQuotaUnit === 'mo' ? [-100, -50, 50, 100, 500] : [-5, -1, 1, 5, 10]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => adjustEditQuota(d)}
                    className="px-2.5 py-1 rounded-md border border-[#1E293B] hover:border-[#10B981]/50 bg-[#121821] text-[11px] font-mono font-semibold text-[#CBD5E1] hover:text-[#10B981] transition-colors"
                  >
                    {d > 0 ? `+${d}` : d} {editQuotaUnit === 'mo' ? 'Mo' : 'Go'}
                  </button>
                ))}
              </div>
            </div>

            {/* Expiration adjustment */}
            <div className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-3.5 space-y-2.5">
              <label className="text-xs font-semibold text-[#CBD5E1]">
                Date d’expiration
              </label>
              <input
                type="date"
                value={editExpiration}
                onChange={(e) => setEditExpiration(e.target.value)}
                className={inputCls}
              />
              <div className="flex flex-wrap gap-1.5">
                {[7, 15, 30].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => extendEditDays(days)}
                    className="px-2.5 py-1 rounded-md border border-[#1E293B] hover:border-[#38BDF8]/50 bg-[#121821] text-[11px] font-semibold text-[#CBD5E1] hover:text-[#38BDF8] transition-colors"
                  >
                    +{days} jours
                  </button>
                ))}
              </div>
            </div>

            {/* Client portal login / new password */}
            <div className="rounded-xl bg-[#0B0F14] border border-[#38BDF8]/35 p-3.5 space-y-3">
              <div className="text-xs font-semibold text-[#38BDF8]">
                Accès suivi client (laisser le mot de passe vide pour le conserver)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#CBD5E1]">Identifiant client</label>
                  <input
                    type="text"
                    value={editPortalLogin}
                    onChange={(e) => setEditPortalLogin(e.target.value)}
                    className={`${inputCls} font-mono text-xs`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#CBD5E1]">Nouveau mot de passe</label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type={showEditPwd ? 'text' : 'password'}
                        value={editPortalPassword}
                        onChange={(e) => setEditPortalPassword(e.target.value)}
                        placeholder="Inchangé si vide"
                        className={`${inputCls} font-mono text-xs pr-9`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditPwd((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                        aria-label="Afficher ou masquer"
                      >
                        {showEditPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditPortalPassword(generateAccountPassword(10));
                        setShowEditPwd(true);
                      }}
                      className={btnGhost}
                      title="Générer un nouveau mot de passe"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className={btnGhost}
              >
                Annuler
              </button>
              <button type="submit" disabled={savingEdit} className={btnPrimary}>
                {savingEdit ? 'Enregistrement…' : 'Enregistrer les modifications'}
              </button>
            </div>
          </form>
        )}
      </KjvpnModal>

      {/* GENERATED RESULT SHEET MODAL (3 tabs) */}
      <KjvpnModal
        open={Boolean(resultModal)}
        title={`Compte VLESS prêt — ${resultModal?.account.nom || ''}`}
        onClose={() => setResultModal(null)}
      >
        {resultModal && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0D1219] border border-[#1E293B] p-1">
              {(
                [
                  { id: 'uri', label: 'Lien VLESS', icon: KeyRound },
                  { id: 'json', label: 'Script JSON', icon: FileCode2 },
                  { id: 'portal', label: 'Suivi client', icon: Link2 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = resultTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setResultTab(tab.id)}
                    className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#10B981]/15 text-[#10B981]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {resultTab === 'uri' && (
              <div className="space-y-3">
                {resultModal.lines.map((line, idx) => (
                  <div
                    key={line.id}
                    className="rounded-xl bg-[#0B0F14] border border-[#10B981]/35 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-[#10B981]">
                        {resultModal.lines.length > 1
                          ? `Lien ${idx + 1} · ${line.label}`
                          : isSuperAdmin
                            ? `Lien VLESS complet (${resultModal.account.vlessMode === 'ws-proxy' ? 'Proxy WS-to-WS' : 'Standard Xray'})`
                            : 'Lien VLESS prêt à envoyer au client'}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            line.vlessUri,
                            `uri-${idx}`,
                            `Lien ${resultModal.lines.length > 1 ? `${idx + 1} (${line.label})` : 'VLESS'} copié !`
                          )
                        }
                        className={btnPrimary}
                      >
                        {copiedKey === `uri-${idx}` ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copier
                      </button>
                    </div>

                    {isSuperAdmin ? (
                      <>
                        <div className="font-mono text-[11px] text-[#F1F5F9] break-all select-all bg-[#121821] p-2.5 rounded-lg border border-[#1E293B]">
                          {line.vlessUri}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                          <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-2">
                            <div className="text-[10px] text-[#64748B]">Adresse</div>
                            <div className="font-mono text-[#CBD5E1] break-all">
                              {line.serverAdresse}:{line.port}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-2">
                            <div className="text-[10px] text-[#64748B]">Host</div>
                            <div className="font-mono text-[#CBD5E1] break-all">
                              {resultModal.account.host || '—'}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-2">
                            <div className="text-[10px] text-[#64748B]">SNI</div>
                            <div className="font-mono text-[#38BDF8] break-all">
                              {line.sni || '—'}
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-3 text-xs text-[#94A3B8] space-y-1">
                        <div>
                          Host appliqué :{' '}
                          <span className="font-mono text-[#F1F5F9]">
                            {resultModal.account.host || '—'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          Adresse et SNI masqués (gérés par le Super Admin).
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {resultTab === 'json' && (
              <div className="space-y-3">
                {resultModal.lines.map((line, idx) => (
                  <div
                    key={line.id}
                    className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-[#10B981]">
                        {resultModal.lines.length > 1
                          ? `JSON ${idx + 1} · ${line.label}`
                          : 'Configuration JSON Xray / V2Ray'}
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              line.xrayJson,
                              `json-${idx}`,
                              `JSON ${resultModal.lines.length > 1 ? `${idx + 1} (${line.label})` : ''} copié !`
                            )
                          }
                          className={btnGhost}
                        >
                          {copiedKey === `json-${idx}` ? (
                            <Check className="w-3.5 h-3.5 text-[#10B981]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Copier JSON
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadJsonFile(
                              resultModal.lines.length > 1
                                ? `vless-${resultModal.account.nom}-${line.label}`
                                : `vless-${resultModal.account.nom}`,
                              line.xrayJson
                            )
                          }
                          className={btnPrimary}
                        >
                          <Download className="w-3.5 h-3.5" />
                          .json
                        </button>
                      </div>
                    </div>
                    {isSuperAdmin ? (
                      <pre className="font-mono text-[10px] leading-relaxed text-[#CBD5E1] bg-[#121821] p-2.5 rounded-lg border border-[#1E293B] max-h-48 overflow-auto select-all">
                        {line.xrayJson}
                      </pre>
                    ) : (
                      <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-3 text-xs text-[#94A3B8]">
                        Script JSON prêt (adresse et SNI confidentiels). Utilisez « Copier JSON » ou « .json ».
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {resultTab === 'portal' && (
              <div className="rounded-xl bg-[#0B0F14] border border-[#38BDF8]/35 p-3.5 space-y-3">
                <div className="text-[11px] font-semibold text-[#38BDF8]">
                  Lien personnel de suivi (aucun accès au panel admin)
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] text-[#64748B]">URL à envoyer au client</div>
                  <div className="flex gap-1.5 items-center">
                    <div className="flex-1 font-mono text-[11px] text-[#F1F5F9] break-all bg-[#121821] px-2.5 py-2 rounded-lg border border-[#1E293B] select-all">
                      {resultModal.portalUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(resultModal.portalUrl, 'url', 'Lien de suivi copié !')
                      }
                      className={btnGhost}
                    >
                      {copiedKey === 'url' ? (
                        <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-2.5">
                    <div className="text-[10px] text-[#64748B]">Identifiant client</div>
                    <div className="font-mono font-semibold text-[#F1F5F9] break-all">
                      {resultModal.portalLogin}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#121821] border border-[#1E293B] p-2.5">
                    <div className="text-[10px] text-[#64748B]">Mot de passe client</div>
                    <div className="font-mono font-semibold text-[#10B981] break-all">
                      {resultModal.portalPassword}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPortalPreviewAccount(resultModal.account)}
                  className={`${btnGhost} w-full justify-center`}
                >
                  <Activity className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Tester la page de suivi client
                </button>
              </div>
            )}

            <div className="rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 px-3 py-2 text-[11px] text-[#FCD34D]">
              Copiez ou téléchargez tout maintenant : par sécurité, le lien complet, le JSON et le mot de passe ne sont pas enregistrés en clair dans le navigateur.
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadPlainTextFile(
                    `vless-${resultModal.account.nom}`,
                    resultModal.shareText
                  )
                }
                className={btnGhost}
              >
                <Download className="w-3.5 h-3.5" />
                Fiche .txt
              </button>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    resultModal.shareText,
                    'sheet',
                    'Fiche complète copiée (prête pour WhatsApp).'
                  )
                }
                className={btnPrimary}
              >
                {copiedKey === 'sheet' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copier fiche WhatsApp
              </button>
            </div>
          </div>
        )}
      </KjvpnModal>

      {/* Inline Client Consumption Portal Preview Modal */}
      <KjvpnModal
        open={Boolean(portalPreviewAccount)}
        title="Aperçu — Page de suivi client"
        onClose={() => setPortalPreviewAccount(null)}
      >
        {portalPreviewAccount && (
          <KjvpnClientPortalView
            portalCode={portalPreviewAccount.portalCode || ''}
            accountOverride={portalPreviewAccount}
            embeddedPreview
            onClosePreview={() => setPortalPreviewAccount(null)}
          />
        )}
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce compte VLESS ?"
        message={`Le compte « ${confirmDel?.nom || ''} » sera retiré de votre liste.`}
        confirmLabel="Supprimer"
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => confirmDel && handleDelete(confirmDel)}
      />
    </div>
  );
}

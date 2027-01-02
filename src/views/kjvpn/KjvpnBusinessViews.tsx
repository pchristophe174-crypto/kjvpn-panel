import { useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Pencil, Plus, Search, Send, Trash2 } from 'lucide-react';
import type {
  KjvpnCampaign,
  KjvpnReseller,
  KjvpnRole,
  KjvpnService,
  KjvpnState,
  KjvpnTicket,
  KjvpnVoucher,
  ServerKind,
  ServerProtocol,
} from '../../types/kjvpn';
import {
  DEFAULT_PHONE_PREFIX,
  PANEL_LOGIN_URL,
  daysFromNow,
  formatAccountShareText,
  formatDataSmart,
  formatDateFr,
  formatFcfa,
  formatGo,
  formatKjvpnEmail,
  generateAccountPassword,
  generateCode,
  normalizeCameroonPhone,
  uid,
} from '../../lib/kjvpnData';
import { KjvpnConfirmModal, KjvpnModal } from '../../components/KjvpnModal';
import {
  isLiveKjvpnDomain,
  syncCreateService,
  syncDeleteService,
  syncUpdateService,
} from '../../lib/kjvpnApi';

const inputCls =
  'w-full min-h-[42px] px-3.5 rounded-lg bg-[#0D1219] border border-[#1E293B] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981] transition-colors';
const btnPrimary =
  'min-h-[40px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors';
const btnGhost =
  'min-h-[34px] px-2.5 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors';
const btnDanger =
  'min-h-[34px] px-2.5 rounded-lg border border-[#1E293B] hover:border-[#DC2626]/60 text-xs font-medium text-[#FCA5A5] hover:bg-[#DC2626]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors';

interface SharedProps {
  state: KjvpnState;
  role: KjvpnRole;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState, log?: { op: string; desc: string }) => void;
  onNotify: (msg: string) => void;
}

/* =========================== RESELLERS =========================== */

const RESELLER_PROTOCOL_OPTIONS: { kind: ServerKind; label: string; hint: string }[] = [
  { kind: 'vless', label: 'VLESS / V2Ray', hint: 'WS / TCP / gRPC' },
  { kind: 'ssh', label: 'SSH Tunnel', hint: 'SSH / HTTP Payload' },
  { kind: 'payload', label: 'Custom Payload', hint: 'Relais HTTP / WS' },
  { kind: 'udp', label: 'UDP / ZiVPN', hint: 'UDP 5667 · plage dédiée' },
];

function toDateInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function daysUntil(iso: string): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.ceil((t - Date.now()) / 86400000);
}

export function KjvpnResellersView({ state, role, onUpdate, onNotify }: SharedProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'actif' | 'suspendu' | 'expiring'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KjvpnReseller | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnReseller | null>(null);
  const [creditTarget, setCreditTarget] = useState<KjvpnReseller | null>(null);
  const [protoTarget, setProtoTarget] = useState<KjvpnReseller | null>(null);
  const [creditGo, setCreditGo] = useState('100');
  const [creditUnit, setCreditUnit] = useState<'mo' | 'go'>('go');
  const [creditDays, setCreditDays] = useState('30');

  const [nom, setNom] = useState('');
  const [identifiant, setIdentifiant] = useState('');
  const [telephone, setTelephone] = useState(DEFAULT_PHONE_PREFIX);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [quotaGo, setQuotaGo] = useState('200');
  const [quotaUnit, setQuotaUnit] = useState<'mo' | 'go'>('go');
  const [validDays, setValidDays] = useState('30');
  const [expDate, setExpDate] = useState(() => toDateInputValue(daysFromNow(30)));
  const [statut, setStatut] = useState<'actif' | 'suspendu'>('actif');
  const [assignedSubAdminId, setAssignedSubAdminId] = useState<string>('');
  const [newAllowed, setNewAllowed] = useState<ServerKind[]>(['vless']);
  const [allowRelay, setAllowRelay] = useState(false);
  const [allowVlessAccounts, setAllowVlessAccounts] = useState(false);
  const [createdCreds, setCreatedCreds] = useState<{
    nom: string;
    email: string;
    password: string;
    isUpdate?: boolean;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const toggleNewProto = (kind: ServerKind) => {
    setNewAllowed((prev) =>
      prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]
    );
  };

  const toggleResellerProto = (resellerId: string, kind: ServerKind) => {
    onUpdate(
      (prev) => ({
        ...prev,
        resellers: prev.resellers.map((r) => {
          if (r.id !== resellerId) return r;
          const current = new Set<ServerKind>(r.allowedProtocols || ['vless']);
          if (current.has(kind)) current.delete(kind);
          else current.add(kind);
          return { ...r, allowedProtocols: Array.from(current) };
        }),
      }),
      { op: 'Autorisations protocoles', desc: `Mise à jour ${kind.toUpperCase()} (${resellerId})` }
    );
    setProtoTarget((prev) => {
      if (!prev || prev.id !== resellerId) return prev;
      const current = new Set<ServerKind>(prev.allowedProtocols || ['vless']);
      if (current.has(kind)) current.delete(kind);
      else current.add(kind);
      return { ...prev, allowedProtocols: Array.from(current) };
    });
  };

  const toggleResellerRelay = (resellerId: string) => {
    if (role !== 'admin') return;
    onUpdate(
      (prev) => ({
        ...prev,
        resellers: prev.resellers.map((r) =>
          r.id === resellerId ? { ...r, allowRelayServers: !r.allowRelayServers } : r
        ),
      }),
      { op: 'Autorisation relais', desc: `Bascule serveur relais (${resellerId})` }
    );
    setProtoTarget((prev) =>
      prev && prev.id === resellerId
        ? { ...prev, allowRelayServers: !prev.allowRelayServers }
        : prev
    );
  };

  const toggleResellerVlessAccounts = (resellerId: string) => {
    if (role !== 'admin') return;
    onUpdate(
      (prev) => ({
        ...prev,
        resellers: prev.resellers.map((r) =>
          r.id === resellerId ? { ...r, allowVlessAccounts: !r.allowVlessAccounts } : r
        ),
      }),
      { op: 'Autorisation Comptes VLESS', desc: `Bascule Comptes VLESS (${resellerId})` }
    );
    setProtoTarget((prev) =>
      prev && prev.id === resellerId
        ? { ...prev, allowVlessAccounts: !prev.allowVlessAccounts }
        : prev
    );
  };

  const computedEmail = formatKjvpnEmail(identifiant.trim() || nom.trim());

  const stats = useMemo(() => {
    const total = state.resellers.length;
    const active = state.resellers.filter((r) => r.statut === 'actif').length;
    const suspended = total - active;
    const totalQuota = state.resellers.reduce((acc, r) => acc + (r.quotaTotalGo || 0), 0);
    const usedQuota = state.resellers.reduce((acc, r) => acc + (r.quotaUtiliseGo || 0), 0);
    const resellerIds = new Set(state.resellers.map((r) => r.id));
    const totalClients = state.clients.filter(
      (c) => c.resellerId && resellerIds.has(c.resellerId)
    ).length;
    const expiringSoon = state.resellers.filter((r) => {
      const d = daysUntil(r.expiration);
      return d <= 7;
    }).length;
    return { total, active, suspended, totalQuota, usedQuota, totalClients, expiringSoon };
  }, [state.resellers, state.clients]);

  const filteredResellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.resellers.filter((r) => {
      if (statusFilter === 'actif' && r.statut !== 'actif') return false;
      if (statusFilter === 'suspendu' && r.statut !== 'suspendu') return false;
      if (statusFilter === 'expiring' && daysUntil(r.expiration) > 7) return false;
      if (!q) return true;
      const email = (r.email || formatKjvpnEmail(r.identifiant || r.nom)).toLowerCase();
      return (
        r.nom.toLowerCase().includes(q) ||
        email.includes(q) ||
        (r.telephone || '').toLowerCase().includes(q)
      );
    });
  }, [state.resellers, search, statusFilter]);

  const openCreateModal = () => {
    setEditing(null);
    setNom('');
    setIdentifiant('');
    setTelephone(DEFAULT_PHONE_PREFIX);
    setPassword('');
    setShowPassword(false);
    setQuotaUnit('go');
    setQuotaGo('200');
    setValidDays('30');
    setExpDate(toDateInputValue(daysFromNow(30)));
    setStatut('actif');
    setAssignedSubAdminId(role === 'subadmin' ? state.activeSubAdminId : '');
    setNewAllowed(['vless']);
    setAllowRelay(false);
    setAllowVlessAccounts(false);
    setModalOpen(true);
  };

  const openEditModal = (r: KjvpnReseller) => {
    setEditing(r);
    setNom(r.nom);
    const baseEmail = r.email || formatKjvpnEmail(r.identifiant || r.nom);
    setIdentifiant(baseEmail.split('@')[0]);
    setTelephone(r.telephone || DEFAULT_PHONE_PREFIX);
    setPassword('');
    setShowPassword(false);
    if (r.quotaTotalGo > 0 && r.quotaTotalGo < 1) {
      setQuotaUnit('mo');
      setQuotaGo(String(Math.round(r.quotaTotalGo * 1024 * 100) / 100));
    } else {
      setQuotaUnit('go');
      setQuotaGo(String(r.quotaTotalGo));
    }
    setExpDate(toDateInputValue(r.expiration));
    setStatut(r.statut);
    setAssignedSubAdminId(r.subAdminId || '');
    setNewAllowed(r.allowedProtocols && r.allowedProtocols.length > 0 ? r.allowedProtocols : ['vless']);
    setAllowRelay(Boolean(r.allowRelayServers));
    setAllowVlessAccounts(Boolean(r.allowVlessAccounts));
    setModalOpen(true);
  };

  const handleQuotaUnitSwitch = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === quotaUnit) return;
    const current = Number(quotaGo);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextUnit === 'mo'
          ? Math.round(current * 1024 * 100) / 100
          : Math.round((current / 1024) * 10000) / 10000;
      setQuotaGo(String(converted));
    }
    setQuotaUnit(nextUnit);
  };

  const handleCreditUnitSwitch = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === creditUnit) return;
    const current = Number(creditGo);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextUnit === 'mo'
          ? Math.round(current * 1024 * 100) / 100
          : Math.round((current / 1024) * 10000) / 10000;
      setCreditGo(String(converted));
    }
    setCreditUnit(nextUnit);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim()) return;
    const cleanEmail = formatKjvpnEmail(identifiant.trim() || nom.trim());
    const cleanId = cleanEmail.split('@')[0];
    const cleanPwd = password.trim();
    const rawQuota = Math.max(0, Number(quotaGo) || 0);
    const parsedQuota = Math.round((quotaUnit === 'mo' ? rawQuota / 1024 : rawQuota) * 100000) / 100000;
    const allowedProtos = newAllowed.length > 0 ? newAllowed : (['vless'] as ServerKind[]);

    if (editing) {
      if (cleanPwd && cleanPwd.length < 6) {
        onNotify('Le nouveau mot de passe doit contenir au moins 6 caractères.');
        return;
      }
      const nextExpIso = expDate
        ? new Date(`${expDate}T23:59:59.000Z`).toISOString()
        : editing.expiration;
      const nextSubAdminId =
        role === 'subadmin'
          ? state.activeSubAdminId
          : assignedSubAdminId || null;

      onUpdate(
        (prev) => ({
          ...prev,
          resellers: prev.resellers.map((r) =>
            r.id === editing.id
              ? {
                  ...r,
                  nom: nom.trim(),
                  identifiant: cleanId,
                  email: cleanEmail,
                  telephone: normalizeCameroonPhone(telephone),
                  quotaTotalGo: parsedQuota,
                  expiration: nextExpIso,
                  statut,
                  allowedProtocols: allowedProtos,
                  allowRelayServers:
                    role === 'admin' ? allowRelay : Boolean(r.allowRelayServers),
                  allowVlessAccounts:
                    role === 'admin' ? allowVlessAccounts : Boolean(r.allowVlessAccounts),
                  subAdminId: nextSubAdminId,
                }
              : r
          ),
        }),
        {
          op: 'Revendeur modifié',
          desc: `${nom.trim()} (${cleanEmail} · ${formatDataSmart(parsedQuota)}${cleanPwd ? ' · mot de passe mis à jour' : ''})`,
        }
      );
      onNotify(`Revendeur « ${nom.trim()} » mis à jour.`);
      if (cleanPwd) {
        setCopiedCreds(false);
        setCreatedCreds({ nom: nom.trim(), email: cleanEmail, password: cleanPwd, isUpdate: true });
      }
      setModalOpen(false);
      setEditing(null);
      setPassword('');
      return;
    }

    if (cleanPwd.length < 6) {
      onNotify('Choisissez un mot de passe d’au moins 6 caractères.');
      return;
    }
    const ownerSubAdminId =
      role === 'subadmin'
        ? state.activeSubAdminId
        : assignedSubAdminId || null;
    const days = Math.max(1, Number(validDays) || 30);
    const res: KjvpnReseller = {
      id: uid('res'),
      nom: nom.trim(),
      identifiant: cleanId,
      email: cleanEmail,
      telephone: normalizeCameroonPhone(telephone),
      quotaTotalGo: parsedQuota || 100,
      quotaUtiliseGo: 0,
      statut,
      expiration: daysFromNow(days),
      allowedProtocols: allowedProtos,
      allowRelayServers: role === 'admin' ? allowRelay : false,
      allowVlessAccounts: role === 'admin' ? allowVlessAccounts : false,
      subAdminId: ownerSubAdminId,
    };
    onUpdate(
      (prev) => ({ ...prev, resellers: [res, ...prev.resellers] }),
      {
        op: 'Revendeur créé',
        desc: `${res.nom} (${cleanEmail} · ${formatDataSmart(res.quotaTotalGo)}${ownerSubAdminId ? ' · rattaché au sous-admin' : ''})`,
      }
    );
    onNotify(`Revendeur « ${res.nom} » créé (${cleanEmail}).`);
    setCopiedCreds(false);
    setCreatedCreds({ nom: res.nom, email: cleanEmail, password: cleanPwd });
    setModalOpen(false);
    setNom('');
    setIdentifiant('');
    setTelephone('');
    setPassword('');
    setShowPassword(false);
    setNewAllowed(['vless']);
  };

  const handleCredit = (e: FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    const rawG = Number(creditGo) || 0;
    const g = Math.round((creditUnit === 'mo' ? rawG / 1024 : rawG) * 100000) / 100000;
    const d = Number(creditDays) || 0;
    onUpdate(
      (prev) => ({
        ...prev,
        resellers: prev.resellers.map((r) => {
          if (r.id !== creditTarget.id) return r;
          const baseExp = Math.max(Date.now(), new Date(r.expiration).getTime());
          return {
            ...r,
            quotaTotalGo: Math.round((r.quotaTotalGo + g) * 100000) / 100000,
            expiration: d > 0 ? new Date(baseExp + d * 86400000).toISOString() : r.expiration,
          };
        }),
      }),
      { op: 'Recharge revendeur', desc: `${creditTarget.nom} (+${formatDataSmart(g)} · +${d} j)` }
    );
    onNotify(`Solde de « ${creditTarget.nom} » rechargé (+${formatDataSmart(g)}).`);
    setCreditTarget(null);
  };

  const activeSubAdminOwner =
    role === 'subadmin'
      ? state.subAdmins.find((s) => s.id === state.activeSubAdminId) || null
      : null;

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">
            {role === 'subadmin' ? 'Mes revendeurs' : 'Revendeurs'}
          </div>
          <div className="text-2xl font-extrabold tabular-nums text-[#F1F5F9]">{stats.total}</div>
          <div className="text-[11px] text-[#94A3B8]">
            <span className="text-[#10B981] font-medium">{stats.active} actif(s)</span>
            {stats.suspended > 0 ? ` · ${stats.suspended} suspendu(s)` : ''}
          </div>
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Quota alloué</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#F1F5F9]">
            {formatDataSmart(stats.totalQuota)}
          </div>
          <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
            {formatDataSmart(stats.usedQuota)} utilisés · {formatDataSmart(Math.max(0, stats.totalQuota - stats.usedQuota))} libres
          </div>
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Clients rattachés</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#10B981]">
            {stats.totalClients}
          </div>
          <div className="text-[11px] text-[#94A3B8]">
            {role === 'subadmin'
              ? `Sous-admin : ${activeSubAdminOwner?.nom || 'actif'}`
              : 'Cumul de tous les revendeurs'}
          </div>
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">À renouveler (≤ 7 j)</div>
          <div
            className={`text-2xl font-extrabold tabular-nums ${
              stats.expiringSoon > 0 ? 'text-[#F59E0B]' : 'text-[#F1F5F9]'
            }`}
          >
            {stats.expiringSoon}
          </div>
          <div className="text-[11px] text-[#94A3B8]">
            {stats.expiringSoon > 0 ? 'Action conseillée' : 'Tous les comptes sont à jour'}
          </div>
        </div>
      </div>

      {/* Search, Filters & Create Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom, email ou téléphone…"
            className={`${inputCls} pl-9`}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121821] border border-[#1E293B]">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'actif', label: 'Actifs' },
                { id: 'suspendu', label: 'Suspendus' },
                { id: 'expiring', label: '≤ 7 j' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#1E293B] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button type="button" onClick={openCreateModal} className={btnPrimary}>
            <Plus className="w-3.5 h-3.5" />
            Nouveau revendeur
          </button>
        </div>
      </div>

      {/* Table */}
      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Revendeur</th>
                <th className="py-3 px-4">Email de connexion</th>
                {role === 'admin' && <th className="py-3 px-4">Rattaché à</th>}
                <th className="py-3 px-4 text-right">Quota (utilisé / total)</th>
                <th className="py-3 px-4 text-right">Clients</th>
                <th className="py-3 px-4">Expiration</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {filteredResellers.map((r) => {
                const count = state.clients.filter((c) => c.resellerId === r.id).length;
                const pct =
                  r.quotaTotalGo > 0
                    ? Math.min(100, Math.round((r.quotaUtiliseGo / r.quotaTotalGo) * 100))
                    : 0;
                const restantGo = Math.max(0, r.quotaTotalGo - r.quotaUtiliseGo);
                const dLeft = daysUntil(r.expiration);
                const ownerSa = r.subAdminId
                  ? state.subAdmins.find((s) => s.id === r.subAdminId)
                  : null;
                return (
                  <tr key={r.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <div className="font-medium text-[#F1F5F9]">{r.nom}</div>
                      <div className="text-[11px] font-mono text-[#64748B]">
                        {r.telephone || 'Aucun téléphone'}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-xs text-[#CBD5E1]">
                        {r.email || formatKjvpnEmail(r.identifiant || r.nom)}
                      </div>
                      <div className="text-[11px] text-[#64748B] uppercase flex items-center gap-1.5">
                        <span>{(r.allowedProtocols || ['vless']).join(' · ')}</span>
                        {r.allowRelayServers && (
                          <span className="px-1.5 py-0.5 rounded bg-[#D97706]/15 border border-[#D97706]/35 text-[9px] font-semibold text-[#FCD34D]">
                            Relais
                          </span>
                        )}
                        {r.allowVlessAccounts && (
                          <span className="px-1.5 py-0.5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[9px] font-semibold text-[#38BDF8]">
                            VLESS iOS
                          </span>
                        )}
                      </div>
                    </td>
                    {role === 'admin' && (
                      <td className="py-3 px-4 text-xs text-[#CBD5E1] whitespace-nowrap">
                        {ownerSa ? (
                          <span className="text-[#38BDF8] font-medium">{ownerSa.nom}</span>
                        ) : (
                          <span className="text-[#64748B]">Super Admin</span>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums text-xs text-[#CBD5E1]">
                        {formatDataSmart(r.quotaUtiliseGo)} / {formatDataSmart(r.quotaTotalGo)} ({pct} %)
                      </div>
                      <div className="text-[10px] font-mono text-[#64748B]">
                        Reste {formatDataSmart(restantGo)}
                      </div>
                      <div className="w-28 ml-auto mt-1 h-1 rounded-full bg-[#1E293B] overflow-hidden">
                        <div
                          className={`h-full ${pct >= 90 ? 'bg-[#D97706]' : 'bg-[#10B981]'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {count}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="tabular-nums text-xs text-[#CBD5E1]">
                        {formatDateFr(r.expiration)}
                      </div>
                      <div
                        className={`text-[10px] font-mono ${
                          dLeft < 0
                            ? 'text-[#FCA5A5]'
                            : dLeft <= 7
                              ? 'text-[#F59E0B]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {dLeft < 0 ? 'Expiré' : `J-${dLeft}`}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          r.statut === 'actif' ? 'text-[#10B981]' : 'text-[#D97706]'
                        }`}
                      >
                        {r.statut === 'actif' ? 'Actif' : 'Suspendu'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className={btnGhost}
                        >
                          <Pencil className="w-3 h-3" />
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => setProtoTarget(r)}
                          className={btnGhost}
                        >
                          Protocoles ({(r.allowedProtocols || ['vless']).length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreditTarget(r);
                            setCreditUnit('go');
                            setCreditGo('100');
                            setCreditDays('30');
                          }}
                          className={btnGhost}
                        >
                          Recharger
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdate(
                              (prev) => ({
                                ...prev,
                                resellers: prev.resellers.map((x) =>
                                  x.id === r.id
                                    ? { ...x, statut: x.statut === 'actif' ? 'suspendu' : 'actif' }
                                    : x
                                ),
                              }),
                              {
                                op: r.statut === 'actif' ? 'Revendeur suspendu' : 'Revendeur réactivé',
                                desc: r.nom,
                              }
                            )
                          }
                          className={btnGhost}
                        >
                          {r.statut === 'actif' ? 'Suspendre' : 'Activer'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDel(r)}
                          className={btnDanger}
                          aria-label={`Supprimer ${r.nom}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredResellers.length === 0 && (
                <tr>
                  <td
                    colSpan={role === 'admin' ? 8 : 7}
                    className="py-10 px-6 text-center text-sm text-[#94A3B8]"
                  >
                    {state.resellers.length === 0
                      ? role === 'subadmin'
                        ? 'Aucun revendeur rattaché à votre compte pour le moment. Cliquez sur « Nouveau revendeur » pour en créer un.'
                        : 'Aucun revendeur créé pour le moment.'
                      : 'Aucun revendeur ne correspond à votre recherche.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create / Edit Modal */}
      <KjvpnModal
        open={modalOpen}
        title={editing ? `Modifier ${editing.nom}` : 'Nouveau compte revendeur'}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Nom / Boutique</label>
              <input
                required
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Ex : John"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Téléphone (Cameroun)</label>
              <input
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="237 6XX XX XX XX"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">
                Identifiant (avant @kjfbtech.xyz)
              </label>
              <input
                value={identifiant}
                onChange={(e) => setIdentifiant(e.target.value)}
                placeholder="auto selon le nom"
                className={`${inputCls} font-mono`}
              />
              <div className="text-[11px] text-[#10B981] font-mono">
                Email : {computedEmail}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  {editing ? 'Quota total' : 'Quota initial'} ({quotaUnit === 'mo' ? 'Mo' : 'Go'})
                </label>
                <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F14] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handleQuotaUnitSwitch('mo')}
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
                    onClick={() => handleQuotaUnitSwitch('go')}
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
                min="0"
                step="any"
                value={quotaGo}
                onChange={(e) => setQuotaGo(e.target.value)}
                placeholder={quotaUnit === 'mo' ? 'Ex : 500' : 'Ex : 200'}
                className={inputCls}
              />
              {Number(quotaGo) > 0 && (
                <div className="text-[11px] text-[#64748B] font-mono">
                  ={' '}
                  {quotaUnit === 'mo'
                    ? formatGo(Number(quotaGo) / 1024)
                    : `${Math.round(Number(quotaGo) * 1024).toLocaleString('fr-FR')} Mo`}
                </div>
              )}
              {editing && (
                <div className="text-[11px] text-[#94A3B8] font-mono">
                  Déjà utilisé : {formatDataSmart(editing.quotaUtiliseGo)}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">
              {editing
                ? 'Nouveau mot de passe (optionnel — vide = inchangé)'
                : 'Mot de passe choisi (min. 6 caractères)'}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!editing}
                  minLength={editing ? undefined : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editing ? 'Laisser vide pour garder l’actuel' : 'Mot de passe du revendeur'}
                  className={`${inputCls} font-mono pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label="Afficher ou masquer"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#CBD5E1]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPassword(generateAccountPassword(12));
                  setShowPassword(true);
                }}
                className={btnGhost}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Générer
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {editing ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Date d’expiration</label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className={inputCls}
                />
                <div className="flex gap-1.5 pt-0.5">
                  {[7, 30, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        const base = expDate ? new Date(`${expDate}T12:00:00Z`).getTime() : Date.now();
                        setExpDate(new Date(Math.max(base, Date.now()) + d * 86400000).toISOString().slice(0, 10));
                      }}
                      className="px-2 py-0.5 rounded bg-[#0D1219] border border-[#1E293B] hover:border-[#10B981]/50 text-[10px] font-mono text-[#CBD5E1]"
                    >
                      +{d} j
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Validité initiale (jours)</label>
                <input
                  type="number"
                  min="1"
                  value={validDays}
                  onChange={(e) => setValidDays(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Statut du compte</label>
              <select
                value={statut}
                onChange={(e) => setStatut(e.target.value as 'actif' | 'suspendu')}
                className={inputCls}
              >
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </div>
          </div>

          {role === 'admin' && state.subAdmins.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Rattaché à</label>
              <select
                value={assignedSubAdminId}
                onChange={(e) => setAssignedSubAdminId(e.target.value)}
                className={inputCls}
              >
                <option value="">Super Admin (direct)</option>
                {state.subAdmins.map((sa) => (
                  <option key={sa.id} value={sa.id}>
                    Sous-Admin : {sa.nom}
                  </option>
                ))}
              </select>
            </div>
          )}

          {role === 'subadmin' && activeSubAdminOwner && (
            <div className="text-xs text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/25 rounded-lg px-3 py-2">
              Ce revendeur sera automatiquement rattaché à votre compte sous-admin ({activeSubAdminOwner.nom}).
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs font-medium text-[#CBD5E1]">Protocoles autorisés</label>
            <div className="grid grid-cols-2 gap-2">
              {RESELLER_PROTOCOL_OPTIONS.map((opt) => {
                const checked = newAllowed.includes(opt.kind);
                return (
                  <button
                    key={opt.kind}
                    type="button"
                    onClick={() => toggleNewProto(opt.kind)}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      checked
                        ? 'bg-[#10B981]/12 border-[#10B981]/40 text-[#F1F5F9]'
                        : 'bg-[#0D1219] border-[#1E293B] text-[#94A3B8]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[10px] opacity-75">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>
          {role === 'admin' && (
            <div className="space-y-2">
              <label
                className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                  allowRelay
                    ? 'bg-[#D97706]/12 border-[#D97706]/45'
                    : 'bg-[#0D1219] border-[#1E293B]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={allowRelay}
                  onChange={() => setAllowRelay((v) => !v)}
                  className="mt-0.5 accent-[#D97706] w-4 h-4 shrink-0"
                />
                <div>
                  <div className="text-xs font-semibold text-[#F1F5F9]">
                    Autoriser les serveurs relais externes
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Réservé au Super Admin : permet à ce revendeur d’utiliser un serveur existant (relais) dans Distribuer des Go.
                  </div>
                </div>
              </label>
              <label
                className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                  allowVlessAccounts
                    ? 'bg-[#38BDF8]/12 border-[#38BDF8]/45'
                    : 'bg-[#0D1219] border-[#1E293B]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={allowVlessAccounts}
                  onChange={() => setAllowVlessAccounts((v) => !v)}
                  className="mt-0.5 accent-[#38BDF8] w-4 h-4 shrink-0"
                />
                <div>
                  <div className="text-xs font-semibold text-[#F1F5F9]">
                    Autoriser les comptes VLESS (iPhone / externe)
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Réservé au Super Admin : active la section Comptes VLESS (Host / SNI) pour générer des liens vless:// compatibles iOS.
                  </div>
                </div>
              </label>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
              className={btnGhost}
            >
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Enregistrer les modifications' : 'Créer le revendeur'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(createdCreds)}
        title={
          createdCreds?.isUpdate
            ? 'Nouveau mot de passe revendeur'
            : 'Identifiants Revendeur générés'
        }
        onClose={() => setCreatedCreds(null)}
      >
        {createdCreds && (
          <div className="space-y-4">
            <p className="text-xs text-[#94A3B8]">
              Transmettez ces accès à <span className="text-[#F1F5F9] font-medium">{createdCreds.nom}</span>. Le mot de passe n’est pas conservé dans le navigateur.
            </p>
            <div className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-4 space-y-2 text-xs font-mono">
              <div className="break-all">
                <span className="text-[#64748B]">Lien du panel : </span>
                <span className="text-[#38BDF8] font-semibold select-all">{PANEL_LOGIN_URL}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Email : </span>
                <span className="text-[#10B981] font-semibold select-all">{createdCreds.email}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Mot de passe : </span>
                <span className="text-[#F1F5F9] font-semibold select-all">{createdCreds.password}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = formatAccountShareText({
                    roleLabel: 'Revendeur',
                    nom: createdCreds.nom,
                    email: createdCreds.email,
                    password: createdCreds.password,
                  });
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedCreds(true);
                    onNotify('Identifiants et lien copiés.');
                  } catch {
                    onNotify('Copie impossible.');
                  }
                }}
                className={btnPrimary}
              >
                {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCreds ? 'Copié' : 'Copier les identifiants'}
              </button>
              <button type="button" onClick={() => setCreatedCreds(null)} className={btnGhost}>
                Fermer
              </button>
            </div>
          </div>
        )}
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(protoTarget)}
        title={`Protocoles autorisés · ${protoTarget?.nom || ''}`}
        onClose={() => setProtoTarget(null)}
      >
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8]">
            Choisissez les protocoles affichés comme « Autorisé pour vos comptes » dans l’espace
            de ce revendeur.
          </p>
          <div className="space-y-2">
            {RESELLER_PROTOCOL_OPTIONS.map((opt) => {
              const allowed = (protoTarget?.allowedProtocols || ['vless']).includes(opt.kind);
              return (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => protoTarget && toggleResellerProto(protoTarget.id, opt.kind)}
                  className={`w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                    allowed
                      ? 'bg-[#10B981]/10 border-[#10B981]/35'
                      : 'bg-[#0D1219] border-[#1E293B] hover:border-[#334155]'
                  }`}
                >
                  <div className="text-left">
                    <div className="text-sm font-semibold text-[#F1F5F9]">{opt.label}</div>
                    <div className="text-xs text-[#94A3B8]">{opt.hint}</div>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      allowed ? 'text-[#10B981]' : 'text-[#64748B]'
                    }`}
                  >
                    {allowed ? 'Autorisé' : 'Refusé'}
                  </span>
                </button>
              );
            })}
          </div>
          {role === 'admin' && protoTarget && (
            <div className="pt-2 border-t border-[#1E293B] space-y-2">
              <button
                type="button"
                onClick={() => toggleResellerRelay(protoTarget.id)}
                className={`w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                  protoTarget.allowRelayServers
                    ? 'bg-[#D97706]/12 border-[#D97706]/45'
                    : 'bg-[#0D1219] border-[#1E293B] hover:border-[#334155]'
                }`}
              >
                <div className="text-left">
                  <div className="text-sm font-semibold text-[#F1F5F9]">Serveur existant (relais)</div>
                  <div className="text-xs text-[#94A3B8]">
                    Autorisation exclusive du Super Admin
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    protoTarget.allowRelayServers ? 'text-[#FCD34D]' : 'text-[#64748B]'
                  }`}
                >
                  {protoTarget.allowRelayServers ? 'Autorisé' : 'Refusé'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleResellerVlessAccounts(protoTarget.id)}
                className={`w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                  protoTarget.allowVlessAccounts
                    ? 'bg-[#38BDF8]/12 border-[#38BDF8]/45'
                    : 'bg-[#0D1219] border-[#1E293B] hover:border-[#334155]'
                }`}
              >
                <div className="text-left">
                  <div className="text-sm font-semibold text-[#F1F5F9]">Comptes VLESS (iPhone)</div>
                  <div className="text-xs text-[#94A3B8]">
                    Autorisation exclusive du Super Admin
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    protoTarget.allowVlessAccounts ? 'text-[#38BDF8]' : 'text-[#64748B]'
                  }`}
                >
                  {protoTarget.allowVlessAccounts ? 'Autorisé' : 'Refusé'}
                </span>
              </button>
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button type="button" onClick={() => setProtoTarget(null)} className={btnPrimary}>
              Terminé
            </button>
          </div>
        </div>
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(creditTarget)}
        title={`Recharger ${creditTarget?.nom || ''}`}
        onClose={() => setCreditTarget(null)}
      >
        <form onSubmit={handleCredit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  {creditUnit === 'mo' ? 'Mo' : 'Go'} à ajouter
                </label>
                <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F14] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handleCreditUnitSwitch('mo')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      creditUnit === 'mo'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Mo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreditUnitSwitch('go')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      creditUnit === 'go'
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
                min="0"
                step="any"
                value={creditGo}
                onChange={(e) => setCreditGo(e.target.value)}
                className={inputCls}
              />
              {Number(creditGo) > 0 && (
                <div className="text-[11px] text-[#64748B] font-mono">
                  ={' '}
                  {creditUnit === 'mo'
                    ? formatGo(Number(creditGo) / 1024)
                    : `${Math.round(Number(creditGo) * 1024).toLocaleString('fr-FR')} Mo`}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Jours à ajouter</label>
              <input
                type="number"
                min="0"
                value={creditDays}
                onChange={(e) => setCreditDays(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreditTarget(null)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Confirmer la recharge
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce revendeur ?"
        message={`Le compte « ${confirmDel?.nom || ''} » sera retiré de la liste. Ses clients existants ne seront pas supprimés.`}
        confirmLabel="Supprimer"
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({
              ...prev,
              resellers: prev.resellers.filter((r) => r.id !== confirmDel.id),
            }),
            { op: 'Revendeur supprimé', desc: `Suppression de ${confirmDel.nom}` }
          );
          onNotify(`Revendeur « ${confirmDel.nom} » supprimé.`);
          setConfirmDel(null);
        }}
      />
    </div>
  );
}

/* =========================== VOUCHERS =========================== */

export function KjvpnVouchersView({ state, onUpdate, onNotify }: SharedProps) {
  const [filterType, setFilterType] = useState<'all' | 'standard' | 'essai'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<KjvpnVoucher | null>(null);

  const [vType, setVType] = useState<'standard' | 'essai'>('standard');
  const [planId, setPlanId] = useState(state.plans[1]?.id || state.plans[0]?.id || '');
  const [qty, setQty] = useState('3');

  const filtered = useMemo(
    () => state.vouchers.filter((v) => filterType === 'all' || v.type === filterType),
    [state.vouchers, filterType]
  );

  const handleGenerate = (e: FormEvent) => {
    e.preventDefault();
    const count = Math.min(25, Math.max(1, Number(qty) || 1));
    const plan = state.plans.find((p) => p.id === planId);
    const created: KjvpnVoucher[] = Array.from({ length: count }, () => ({
      id: uid('vch'),
      code: generateCode(vType === 'essai' ? 'TRY' : 'KJ'),
      type: vType,
      planNom: vType === 'essai' ? 'Essai 24h' : plan?.nom || 'Forfait Standard',
      volumeGo: vType === 'essai' ? 2 : plan?.volumeGo || 30,
      dureeJours: vType === 'essai' ? 1 : plan?.dureeJours || 30,
      prixFcfa: vType === 'essai' ? 0 : plan?.prixFcfa || 3500,
      statut: 'disponible',
      createdAt: new Date().toISOString(),
    }));
    onUpdate(
      (prev) => ({ ...prev, vouchers: [...created, ...prev.vouchers] }),
      { op: 'Génération vouchers', desc: `${count} voucher(s) ${vType}` }
    );
    onNotify(`${count} voucher(s) généré(s).`);
    setModalOpen(false);
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`Code ${code} copié.`);
    } catch {
      onNotify(`Code : ${code}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121821] border border-[#1E293B]">
          {(['all', 'standard', 'essai'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                filterType === t
                  ? 'bg-[#1E293B] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {t === 'all' ? 'Tous' : t === 'standard' ? 'Standards' : 'Essais'}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Générer des vouchers
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Code</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Forfait</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Prix</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-mono text-xs font-semibold text-[#F1F5F9] whitespace-nowrap">
                    {v.code}
                  </td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">
                    {v.type === 'essai' ? 'Essai' : 'Standard'}
                  </td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{v.planNom}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatDataSmart(v.volumeGo)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                    {v.prixFcfa === 0 ? 'Gratuit' : formatFcfa(v.prixFcfa)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`text-xs font-medium ${
                        v.statut === 'disponible'
                          ? 'text-[#10B981]'
                          : v.statut === 'utilise'
                          ? 'text-[#94A3B8]'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {v.statut === 'disponible'
                        ? 'Disponible'
                        : v.statut === 'utilise'
                        ? 'Utilisé'
                        : 'Révoqué'}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => copyCode(v.code)} className={btnGhost}>
                        <Copy className="w-3 h-3" />
                        Copier
                      </button>
                      <button type="button" onClick={() => setConfirmDel(v)} className={btnDanger}>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Générer un lot de vouchers" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Type</label>
              <select
                value={vType}
                onChange={(e) => setVType(e.target.value as 'standard' | 'essai')}
                className={inputCls}
              >
                <option value="standard">Standard</option>
                <option value="essai">Essai (2 Go · 24h)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Quantité</label>
              <input
                type="number"
                min="1"
                max="25"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          {vType === 'standard' && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Forfait associé</label>
              <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls}>
                {state.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom} — {formatDataSmart(p.volumeGo)} · {formatFcfa(p.prixFcfa)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Générer
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce voucher ?"
        message={`Le code ${confirmDel?.code || ''} sera définitivement supprimé.`}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({ ...prev, vouchers: prev.vouchers.filter((v) => v.id !== confirmDel.id) }),
            { op: 'Voucher supprimé', desc: confirmDel.code }
          );
          onNotify('Voucher supprimé.');
        }}
      />
    </div>
  );
}

/* =========================== CAMPAIGNS =========================== */

export function KjvpnCampaignsView({ state, onUpdate, onNotify }: SharedProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [nom, setNom] = useState('');
  const [volumeGo, setVolumeGo] = useState('2');
  const [volumeUnit, setVolumeUnit] = useState<'mo' | 'go'>('go');
  const [dureeJours, setDureeJours] = useState('2');
  const [maxUses, setMaxUses] = useState('100');

  const handleVolumeUnitSwitch = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === volumeUnit) return;
    const current = Number(volumeGo);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextUnit === 'mo'
          ? Math.round(current * 1024 * 100) / 100
          : Math.round((current / 1024) * 10000) / 10000;
      setVolumeGo(String(converted));
    }
    setVolumeUnit(nextUnit);
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim()) return;
    const rawVol = Number(volumeGo) || 2;
    const volGo = Math.round((volumeUnit === 'mo' ? rawVol / 1024 : rawVol) * 100000) / 100000;
    const cmp: KjvpnCampaign = {
      id: uid('cmp'),
      nom: nom.trim(),
      volumeGo: volGo,
      dureeJours: Number(dureeJours) || 1,
      maxUtilisations: Number(maxUses) || 50,
      utilisations: 0,
      actif: true,
      expiration: daysFromNow(14),
    };
    onUpdate(
      (prev) => ({ ...prev, campaigns: [cmp, ...prev.campaigns] }),
      { op: 'Campagne créée', desc: `${cmp.nom} (${formatDataSmart(cmp.volumeGo)})` }
    );
    onNotify(`Campagne « ${cmp.nom} » lancée.`);
    setModalOpen(false);
    setNom('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          Campagnes publiques d’activation d’essai reliées à <span className="font-mono text-[#CBD5E1]">/api/public/essai/activer</span>.
        </p>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Nouvelle campagne
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Campagne</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Durée</th>
                <th className="py-3 px-4 text-right">Activations</th>
                <th className="py-3 px-4">Fin</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {state.campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{c.nom}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatDataSmart(c.volumeGo)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {c.dureeJours} j
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {c.utilisations} / {c.maxUtilisations}
                  </td>
                  <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                    {formatDateFr(c.expiration)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className={`text-xs font-medium ${c.actif ? 'text-[#10B981]' : 'text-[#94A3B8]'}`}>
                      {c.actif ? 'Active' : 'Terminée'}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            campaigns: prev.campaigns.map((x) =>
                              x.id === c.id ? { ...x, actif: !x.actif } : x
                            ),
                          }),
                          { op: c.actif ? 'Campagne mise en pause' : 'Campagne réactivée', desc: c.nom }
                        )
                      }
                      className={btnGhost}
                    >
                      {c.actif ? 'Pause' : 'Activer'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Nouvelle campagne d’essai" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom</label>
            <input required value={nom} onChange={(e) => setNom(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  Volume ({volumeUnit === 'mo' ? 'Mo' : 'Go'})
                </label>
                <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F14] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handleVolumeUnitSwitch('mo')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      volumeUnit === 'mo'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Mo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVolumeUnitSwitch('go')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      volumeUnit === 'go'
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
                min={volumeUnit === 'mo' ? '1' : '0.01'}
                step="any"
                value={volumeGo}
                onChange={(e) => setVolumeGo(e.target.value)}
                placeholder={volumeUnit === 'mo' ? 'Ex : 500' : 'Ex : 2'}
                className={inputCls}
              />
              {Number(volumeGo) > 0 && (
                <div className="text-[11px] text-[#64748B] font-mono">
                  ={' '}
                  {volumeUnit === 'mo'
                    ? formatGo(Number(volumeGo) / 1024)
                    : `${Math.round(Number(volumeGo) * 1024).toLocaleString('fr-FR')} Mo`}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Durée (j)</label>
              <input
                type="number"
                min="1"
                value={dureeJours}
                onChange={(e) => setDureeJours(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Limite</label>
              <input
                type="number"
                min="1"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Lancer la campagne
            </button>
          </div>
        </form>
      </KjvpnModal>
    </div>
  );
}

/* =========================== VPN SERVICES =========================== */

export function KjvpnServicesView({ state, role, onUpdate, onNotify }: SharedProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<KjvpnService | null>(null);
  const [saving, setSaving] = useState(false);
  const [nom, setNom] = useState('');
  const [categorie, setCategorie] = useState('VLESS');
  const [domaine, setDomaine] = useState('');
  const [port, setPort] = useState('443');
  const [protocole, setProtocole] = useState<ServerProtocol>('ws');

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim() || !domaine.trim()) return;
    setSaving(true);
    const cleanPort = Number(port) || 443;
    const cleanCat = categorie.trim() || 'Général';
    const cleanDom = domaine.trim();
    let finalId = uid('svc');

    if (isLiveKjvpnDomain()) {
      const res = await syncCreateService({
        nom: nom.trim(),
        categorie: cleanCat,
        domaine: cleanDom,
        port: cleanPort,
        protocole,
        statut: 'actif',
      });
      if (!res.ok) {
        setSaving(false);
        onNotify(res.error || 'Impossible d’enregistrer le service sur le VPS.');
        return;
      }
      if (res.id) finalId = res.id;
    }

    const svc: KjvpnService = {
      id: finalId,
      nom: nom.trim(),
      categorie: cleanCat,
      domaine: cleanDom,
      port: cleanPort,
      protocole,
      actif: true,
    };
    onUpdate(
      (prev) => ({ ...prev, services: [svc, ...prev.services] }),
      { op: 'Service VPN créé', desc: svc.nom }
    );
    setSaving(false);
    onNotify(`Service « ${svc.nom} » ajouté et sauvegardé.`);
    setModalOpen(false);
    setNom('');
    setDomaine('');
  };

  const handleToggle = async (s: KjvpnService) => {
    const nextActif = !s.actif;
    if (isLiveKjvpnDomain()) {
      const res = await syncUpdateService(s.id, {
        nom: s.nom,
        categorie: s.categorie,
        domaine: s.domaine,
        port: s.port,
        protocole: s.protocole,
        statut: nextActif ? 'actif' : 'inactif',
      });
      if (!res.ok && res.status !== 404) {
        onNotify(res.error || 'Impossible de mettre à jour le statut du service.');
        return;
      }
    }
    onUpdate((prev) => ({
      ...prev,
      services: prev.services.map((x) =>
        x.id === s.id ? { ...x, actif: nextActif } : x
      ),
    }));
  };

  const handleDelete = async (s: KjvpnService) => {
    if (isLiveKjvpnDomain()) {
      const res = await syncDeleteService(s.id);
      if (!res.ok && res.status !== 404) {
        onNotify(res.error || 'Impossible de supprimer le service sur le VPS.');
        return;
      }
    }
    onUpdate(
      (prev) => ({ ...prev, services: prev.services.filter((x) => x.id !== s.id) }),
      { op: 'Service VPN supprimé', desc: s.nom }
    );
    onNotify(`Service « ${s.nom} » supprimé.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          Profils de services VPN exposés aux revendeurs et à l’application Android.
        </p>
        {role === 'admin' && (
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
            <Plus className="w-3.5 h-3.5" />
            Ajouter un service
          </button>
        )}
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Service</th>
                <th className="py-3 px-4">Catégorie</th>
                <th className="py-3 px-4">Hôte</th>
                <th className="py-3 px-4 text-right">Port</th>
                <th className="py-3 px-4">Transport</th>
                <th className="py-3 px-5 text-right">Statut</th>
                {role === 'admin' && <th className="py-3 px-5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {state.services.map((s) => (
                <tr key={s.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{s.nom}</td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{s.categorie}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                    {s.domaine || '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                    {s.port}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] uppercase whitespace-nowrap">
                    {s.protocole}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    {role === 'admin' ? (
                      <button
                        type="button"
                        onClick={() => void handleToggle(s)}
                        className={`text-xs font-medium ${
                          s.actif ? 'text-[#10B981]' : 'text-[#94A3B8]'
                        }`}
                      >
                        {s.actif ? 'Actif' : 'Inactif'}
                      </button>
                    ) : (
                      <span
                        className={`text-xs font-medium ${
                          s.actif ? 'text-[#10B981]' : 'text-[#94A3B8]'
                        }`}
                      >
                        {s.actif ? 'Disponible' : 'Indisponible'}
                      </span>
                    )}
                  </td>
                  {role === 'admin' && (
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setConfirmDel(s)}
                        className={btnDanger}
                      >
                        <Trash2 className="w-3 h-3" />
                        Supprimer
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {state.services.length === 0 && (
                <tr>
                  <td
                    colSpan={role === 'admin' ? 7 : 6}
                    className="py-10 px-5 text-center text-sm text-[#64748B]"
                  >
                    Aucun service VPN enregistré pour le moment.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Nouveau service VPN" onClose={() => setModalOpen(false)}>
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom du service</label>
            <input
              required
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder="Ex : VLESS PROXY"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Catégorie</label>
              <input
                value={categorie}
                onChange={(e) => setCategorie(e.target.value)}
                placeholder="Ex : VLESS"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Transport</label>
              <select
                value={protocole}
                onChange={(e) => setProtocole(e.target.value as ServerProtocol)}
                className={inputCls}
              >
                <option value="ws">VLESS WebSocket</option>
                <option value="tcp">VLESS TCP</option>
                <option value="grpc">VLESS gRPC</option>
                <option value="udp">UDP (ZiVPN)</option>
                <option value="payload">Custom Payload</option>
                <option value="ssh">Custom SSH</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Domaine</label>
              <input
                required
                value={domaine}
                onChange={(e) => setDomaine(e.target.value)}
                placeholder="firebaseremoteconfig.googleapis.com"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
              <input type="number" value={port} onChange={(e) => setPort(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" disabled={saving} className={`${btnPrimary} disabled:opacity-60`}>
              {saving ? 'Enregistrement…' : 'Ajouter'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce service ?"
        message={`Le service « ${confirmDel?.nom || ''} » sera retiré du panel.`}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          void handleDelete(confirmDel);
          setConfirmDel(null);
        }}
      />
    </div>
  );
}

/* =========================== SUPPORT =========================== */

export function KjvpnSupportView({ state, role, onUpdate, onNotify }: SharedProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [sujet, setSujet] = useState('');
  const [cat, setCat] = useState<KjvpnTicket['categorie']>('reabonnement');
  const [msgInit, setMsgInit] = useState('');

  const scopedTickets = useMemo(
    () =>
      role === 'reseller'
        ? state.tickets.filter((t) => t.resellerId === state.activeResellerId)
        : state.tickets,
    [state.tickets, state.activeResellerId, role]
  );

  const activeTicket = scopedTickets.find((t) => t.id === selectedId) || scopedTickets[0] || null;

  const activeResellerOwner =
    role === 'reseller'
      ? state.resellers.find((r) => r.id === state.activeResellerId) || null
      : null;
  const activeResellerSubAdmin =
    activeResellerOwner?.subAdminId
      ? state.subAdmins.find((s) => s.id === activeResellerOwner.subAdminId) || null
      : null;

  const isUnreadForRole = (t: KjvpnTicket): boolean => {
    if (role === 'admin') return t.nonLuAdmin;
    if (role === 'subadmin') return Boolean(t.nonLuSubAdmin);
    return t.nonLuReseller;
  };

  const handleSendReply = (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !reply.trim()) return;
    onUpdate((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === activeTicket.id
          ? {
              ...t,
              updatedAt: new Date().toISOString(),
              nonLuAdmin:
                role === 'admin'
                  ? false
                  : role === 'subadmin'
                    ? Boolean(t.escalatedToAdmin)
                    : !t.subAdminId || Boolean(t.escalatedToAdmin),
              nonLuSubAdmin:
                role === 'subadmin'
                  ? false
                  : Boolean(t.subAdminId),
              nonLuReseller: role !== 'reseller',
              messages: [
                ...t.messages,
                {
                  id: uid('msg'),
                  auteur: role,
                  texte: reply.trim(),
                  date: new Date().toISOString(),
                },
              ],
            }
          : t
      ),
    }));
    setReply('');
    onNotify('Réponse envoyée.');
  };

  const handleEscalate = (ticket: KjvpnTicket) => {
    const sa = state.subAdmins.find((s) => s.id === state.activeSubAdminId);
    const label = sa?.nom || 'Sous-Admin';
    onUpdate(
      (prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                escalatedToAdmin: true,
                escalatedAt: new Date().toISOString(),
                nonLuAdmin: true,
                updatedAt: new Date().toISOString(),
                messages: [
                  ...t.messages,
                  {
                    id: uid('msg'),
                    auteur: 'subadmin',
                    texte: `[Transféré au Super Admin par ${label}]`,
                    date: new Date().toISOString(),
                  },
                ],
              }
            : t
        ),
      }),
      { op: 'Ticket transféré', desc: `${ticket.sujet} → Super Admin (${label})` }
    );
    onNotify('Ticket transféré au Super Admin.');
  };

  const handleNewTicket = (e: FormEvent) => {
    e.preventDefault();
    if (!sujet.trim() || !msgInit.trim()) return;
    const reseller =
      state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0];
    const ownerSubAdminId = reseller?.subAdminId || null;
    const routedToSubAdmin = Boolean(ownerSubAdminId);
    const tkt: KjvpnTicket = {
      id: uid('tkt'),
      sujet: sujet.trim(),
      categorie: cat,
      resellerId: reseller?.id || 'res_1',
      resellerNom: reseller?.nom || 'Revendeur',
      subAdminId: ownerSubAdminId,
      escalatedToAdmin: !routedToSubAdmin,
      statut: 'ouvert',
      nonLuAdmin: !routedToSubAdmin,
      nonLuSubAdmin: routedToSubAdmin,
      nonLuReseller: false,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: uid('msg'),
          auteur: 'reseller',
          texte: msgInit.trim(),
          date: new Date().toISOString(),
        },
      ],
    };
    onUpdate(
      (prev) => ({ ...prev, tickets: [tkt, ...prev.tickets] }),
      {
        op: 'Ticket support',
        desc: `${tkt.sujet} → ${routedToSubAdmin ? 'Sous-Admin' : 'Super Admin'}`,
      }
    );
    setSelectedId(tkt.id);
    setNewOpen(false);
    setSujet('');
    setMsgInit('');
    onNotify(
      routedToSubAdmin
        ? `Demande envoyée à votre sous-administrateur${activeResellerSubAdmin ? ` (${activeResellerSubAdmin.nom})` : ''}.`
        : 'Demande envoyée au Super Admin.'
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0D1219] border border-[#1E293B] px-4 py-2.5 text-xs text-[#94A3B8]">
        {role === 'reseller' && (
          <>
            Destinataire de vos demandes :{' '}
            <span className="text-[#F1F5F9] font-medium">
              {activeResellerSubAdmin
                ? `Votre sous-admin (${activeResellerSubAdmin.nom})`
                : 'Super Admin'}
            </span>
            . Il pourra escalader votre demande si besoin.
          </>
        )}
        {role === 'subadmin' && (
          <>
            Vous recevez uniquement les demandes de{' '}
            <span className="text-[#F1F5F9] font-medium">vos propres revendeurs</span>. Si un
            problème vous dépasse, utilisez <strong className="text-[#CBD5E1]">Transférer au Super Admin</strong>.
          </>
        )}
        {role === 'admin' && (
          <>
            Messagerie allégée : affiche uniquement les demandes de vos{' '}
            <span className="text-[#F1F5F9] font-medium">revendeurs directs</span> et les tickets{' '}
            <span className="text-[#38BDF8] font-medium">transférés par un sous-admin</span>.
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#1E293B] flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Tickets ({scopedTickets.length})
            </h2>
            {role === 'reseller' && (
              <button type="button" onClick={() => setNewOpen(true)} className={btnPrimary}>
                <Plus className="w-3.5 h-3.5" />
                Ouvrir
              </button>
            )}
          </div>

          <div className="divide-y divide-[#1E293B]">
            {scopedTickets.map((t) => {
              const selected = activeTicket?.id === t.id;
              const unread = isUnreadForRole(t);
              const saOwner = t.subAdminId
                ? state.subAdmins.find((s) => s.id === t.subAdminId)
                : null;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    if (unread) {
                      onUpdate((prev) => ({
                        ...prev,
                        tickets: prev.tickets.map((x) =>
                          x.id === t.id
                            ? {
                                ...x,
                                nonLuAdmin: role === 'admin' ? false : x.nonLuAdmin,
                                nonLuSubAdmin: role === 'subadmin' ? false : x.nonLuSubAdmin,
                                nonLuReseller: role === 'reseller' ? false : x.nonLuReseller,
                              }
                            : x
                        ),
                      }));
                    }
                  }}
                  className={`w-full text-left px-5 py-4 transition-colors ${
                    selected ? 'bg-[#171F2B]' : 'hover:bg-[#151C26]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-medium text-[#F1F5F9] truncate">{t.sujet}</span>
                    {unread && (
                      <span className="text-[11px] font-semibold text-[#10B981] shrink-0">
                        Nouveau
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
                    <span>{t.resellerNom}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{t.categorie}</span>
                    <span aria-hidden="true">·</span>
                    <span className={t.statut === 'ouvert' ? 'text-[#D97706]' : 'text-[#10B981]'}>
                      {t.statut === 'ouvert' ? 'Ouvert' : 'Résolu'}
                    </span>
                    {role === 'admin' && t.escalatedToAdmin && t.subAdminId && (
                      <span className="text-[10px] font-medium text-[#38BDF8]">
                        · Transféré{saOwner ? ` (${saOwner.nom})` : ''}
                      </span>
                    )}
                    {role === 'subadmin' && t.escalatedToAdmin && (
                      <span className="text-[10px] font-medium text-[#38BDF8]">
                        · Transféré au Super Admin
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
            {scopedTickets.length === 0 && (
              <p className="p-6 text-sm text-[#94A3B8] text-center">Aucun ticket pour le moment.</p>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl bg-[#121821] border border-[#1E293B] flex flex-col min-h-[380px]">
          {activeTicket ? (
            <>
              <div className="px-5 py-4 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">
                    {activeTicket.sujet}
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    {activeTicket.resellerNom} · mis à jour le {formatDateFr(activeTicket.updatedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {role === 'subadmin' && !activeTicket.escalatedToAdmin && (
                    <button
                      type="button"
                      onClick={() => handleEscalate(activeTicket)}
                      className={btnGhost}
                    >
                      Transférer au Super Admin
                    </button>
                  )}
                  {(role === 'admin' || role === 'subadmin') && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          tickets: prev.tickets.map((t) =>
                            t.id === activeTicket.id
                              ? { ...t, statut: t.statut === 'ouvert' ? 'resolu' : 'ouvert' }
                              : t
                          ),
                        }))
                      }
                      className={btnGhost}
                    >
                      {activeTicket.statut === 'ouvert' ? 'Marquer résolu' : 'Rouvrir'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto">
                {activeTicket.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl border text-sm max-w-[85%] ${
                      m.auteur === role
                        ? 'ml-auto bg-[#10B981]/10 border-[#10B981]/30 text-[#F1F5F9]'
                        : 'bg-[#0D1219] border-[#1E293B] text-[#CBD5E1]'
                    }`}
                  >
                    <div className="text-[11px] text-[#94A3B8] mb-1">
                      {m.auteur === 'admin'
                        ? 'Super Admin'
                        : m.auteur === 'subadmin'
                          ? 'Sous-Admin'
                          : activeTicket.resellerNom}{' '}
                      · {formatDateFr(m.date)}
                    </div>
                    <p className="leading-relaxed">{m.texte}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendReply} className="p-4 border-t border-[#1E293B] flex gap-2">
                <input
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Écrire une réponse…"
                  className={inputCls}
                />
                <button type="submit" className={btnPrimary}>
                  <Send className="w-3.5 h-3.5" />
                  Envoyer
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-sm text-[#94A3B8]">
              Sélectionnez un ticket pour consulter l’échange.
            </div>
          )}
        </section>
      </div>

      <KjvpnModal open={newOpen} title="Contacter le support" onClose={() => setNewOpen(false)}>
        <form onSubmit={handleNewTicket} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Sujet</label>
            <input
              required
              value={sujet}
              onChange={(e) => setSujet(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Catégorie</label>
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value as KjvpnTicket['categorie'])}
              className={inputCls}
            >
              <option value="reabonnement">Réabonnement</option>
              <option value="technique">Technique</option>
              <option value="facturation">Facturation</option>
              <option value="autre">Autre</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Message</label>
            <textarea
              required
              rows={4}
              value={msgInit}
              onChange={(e) => setMsgInit(e.target.value)}
              className={`${inputCls} py-2.5`}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Envoyer
            </button>
          </div>
        </form>
      </KjvpnModal>
    </div>
  );
}

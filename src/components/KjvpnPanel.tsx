import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ChevronRight,
  Clock,
  CreditCard,
  Globe,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  Layers,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Send,
  Server,
  Settings,
  Shield,
  Smartphone,
  Ticket,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type {
  KjvpnAdminPage,
  KjvpnResellerPage,
  KjvpnRole,
  KjvpnState,
} from '../types/kjvpn';
import {
  computeSubAdminAccessPct,
  createInitialKjvpnState,
  daysFromNow,
  formatDateFr,
  formatDataSmart,
  formatGo,
  loadKjvpnState,
  saveKjvpnState,
  uid,
} from '../lib/kjvpnData';
import type { AppSettings, RoutingConfig, VlessProfile } from '../types/vpn';
import { DEFAULT_ROUTING, DEFAULT_SETTINGS, DEMO_PROFILES } from '../lib/defaults';
import { AndroidAppPreview, type KjvpnPreviewMeta } from './AndroidAppPreview';
import { KjvpnLoginScreen } from './KjvpnLoginScreen';
import {
  fetchLiveBandwidthSeries,
  fetchLiveKjvpnSnapshot,
  fetchLiveVlessAccounts,
  isLiveKjvpnDomain,
  kjvpnAuthMe,
  kjvpnLogout,
  type KjvpnAuthUser,
} from '../lib/kjvpnApi';
import { KjvpnDashboardView } from '../views/kjvpn/KjvpnDashboardView';
import {
  KjvpnClientsView,
  KjvpnDevicesView,
  KjvpnPlansView,
  KjvpnServersView,
  KjvpnSubscriptionsView,
} from '../views/kjvpn/KjvpnAdminViews';
import {
  KjvpnCampaignsView,
  KjvpnResellersView,
  KjvpnServicesView,
  KjvpnSupportView,
  KjvpnVouchersView,
} from '../views/kjvpn/KjvpnBusinessViews';
import {
  KjvpnAlertsView,
  KjvpnDistributeView,
  KjvpnHistoryView,
  KjvpnResellerProtocolsView,
  KjvpnSettingsView,
} from '../views/kjvpn/KjvpnResellerViews';
import { KjvpnSubAdminsView } from '../views/kjvpn/KjvpnSubAdminsView';
import { KjvpnVlessAccountsView } from '../views/kjvpn/KjvpnVlessAccountsView';
import { KjvpnAnimatedBackdrop } from './KjvpnAnimatedBackdrop';

interface KjvpnPanelProps {
  onOpenVeltro: () => void;
  onOpenKotlinCode?: () => void;
  onNotify: (msg: string) => void;
  profiles?: VlessProfile[];
  activeProfile?: VlessProfile | null;
  routing?: RoutingConfig;
  settings?: AppSettings;
  onSelectProfile?: (id: string) => void;
  onDeleteProfile?: (id: string) => void;
  onSaveProfile?: (profile: VlessProfile) => void;
  onChangeRouting?: (next: RoutingConfig) => void;
}

const ADMIN_NAV: { id: KjvpnAdminPage; label: string; icon: typeof Shield }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'servers', label: 'Serveurs', icon: Server },
  { id: 'vlessAccounts', label: 'Comptes VLESS', icon: KeyRound },
  { id: 'subadmins', label: 'Sous-Admins', icon: UserCog },
  { id: 'resellers', label: 'Revendeurs', icon: UserCheck },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'distribute', label: 'Distribuer (Mo / Go)', icon: Send },
  { id: 'vouchers', label: 'Vouchers', icon: Ticket },
  { id: 'plans', label: 'Forfaits', icon: Package },
  { id: 'subscriptions', label: 'Abonnements', icon: CreditCard },
  { id: 'devices', label: 'Appareils', icon: Smartphone },
  { id: 'campaigns', label: 'Campagnes', icon: Megaphone },
  { id: 'services', label: 'Services VPN', icon: Shield },
  { id: 'appPreview', label: 'Aperçu App Android', icon: Smartphone },
  { id: 'support', label: 'Support', icon: HelpCircle },
  { id: 'history', label: 'Historique', icon: Clock },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

const RESELLER_NAV: { id: KjvpnResellerPage; label: string; icon: typeof Shield }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'clients', label: 'Mes clients', icon: Users },
  { id: 'plans', label: 'Mes forfaits', icon: Package },
  { id: 'protocols', label: 'Protocoles', icon: Globe },
  { id: 'distribute', label: 'Distribuer (Mo / Go)', icon: Send },
  { id: 'vlessAccounts', label: 'Comptes VLESS', icon: KeyRound },
  { id: 'subscriptions', label: 'Mes abonnements', icon: CreditCard },
  { id: 'devices', label: 'Appareils', icon: Smartphone },
  { id: 'services', label: 'Services VPN', icon: Shield },
  { id: 'alerts', label: 'Alertes', icon: Bell },
  { id: 'history', label: 'Historique', icon: Clock },
  { id: 'support', label: 'Support', icon: HelpCircle },
];

export function KjvpnPanel({
  onOpenVeltro,
  onOpenKotlinCode,
  onNotify,
  profiles,
  activeProfile,
  routing,
  settings,
  onSelectProfile,
  onDeleteProfile,
  onSaveProfile,
  onChangeRouting,
}: KjvpnPanelProps) {
  const [state, setState] = useState<KjvpnState>(() => loadKjvpnState());
  const [authUser, setAuthUser] = useState<KjvpnAuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [syncingLive, setSyncingLive] = useState(false);
  const [previewSubAdmin, setPreviewSubAdmin] = useState(false);
  const [previewRole, setPreviewRole] = useState<KjvpnRole>('admin');
  const isPreviewSession = Boolean(authUser?.isPreview) && !isLiveKjvpnDomain();
  const role: KjvpnRole =
    !authUser
      ? 'reseller'
      : isPreviewSession
        ? previewRole
        : authUser.role === 'admin' && previewSubAdmin
          ? 'subadmin'
          : authUser.role;
  const [adminPage, setAdminPage] = useState<KjvpnAdminPage>('dashboard');
  const [resellerPage, setResellerPage] = useState<KjvpnResellerPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [localProfiles, setLocalProfiles] = useState<VlessProfile[]>(DEMO_PROFILES);
  const [localActiveId, setLocalActiveId] = useState<string | null>(DEMO_PROFILES[0]?.id || null);
  const [localRouting, setLocalRouting] = useState<RoutingConfig>(DEFAULT_ROUTING);
  const [activatedDeviceId, setActivatedDeviceId] = useState<string | null>(null);

  const syncFromVps = async (showToast = false) => {
    setSyncingLive(true);
    const snap = await fetchLiveKjvpnSnapshot();
    setSyncingLive(false);
    if (snap.loadedCount > 0) {
      setState((prev) => {
        const nextPatch = { ...snap.patch };
        if (Array.isArray(snap.patch.servers)) {
          nextPatch.servers = snap.patch.servers.map((remote) => {
            const match = prev.servers.find(
              (local) =>
                local.id === remote.id ||
                (local.nom === remote.nom && local.domaine === remote.domaine)
            );
            if (!match) return remote;
            return {
              ...remote,
              sourceMode: match.sourceMode ?? remote.sourceMode,
              vlessMode: match.vlessMode ?? remote.vlessMode,
              proxyTargetWs: match.proxyTargetWs ?? remote.proxyTargetWs,
              proxyTargetHost: match.proxyTargetHost ?? remote.proxyTargetHost,
              proxyAllowedPath: match.proxyAllowedPath ?? remote.proxyAllowedPath,
              proxyAllowInsecureTls:
                match.proxyAllowInsecureTls ?? remote.proxyAllowInsecureTls,
              vlessExtraParams: match.vlessExtraParams ?? remote.vlessExtraParams,
              vlessParamOrder: match.vlessParamOrder ?? remote.vlessParamOrder,
              primaryOperatorLabel:
                match.primaryOperatorLabel ?? remote.primaryOperatorLabel,
              secondaryEnabled: match.secondaryEnabled ?? remote.secondaryEnabled,
              secondaryLabel: match.secondaryLabel ?? remote.secondaryLabel,
              secondaryAddress: match.secondaryAddress ?? remote.secondaryAddress,
              secondarySni: match.secondarySni ?? remote.secondarySni,
              secondaryPort: match.secondaryPort ?? remote.secondaryPort,
            };
          });
        }
        if (Array.isArray(snap.patch.services)) {
          nextPatch.services = snap.patch.services.map((remote) => {
            const match = prev.services.find(
              (local) => local.id === remote.id || local.nom === remote.nom
            );
            if (!match) return remote;
            return {
              ...remote,
              domaine: remote.domaine || match.domaine,
              port: remote.port || match.port,
              categorie: remote.categorie || match.categorie,
            };
          });
        }
        return {
          ...prev,
          ...nextPatch,
        };
      });
      if (showToast) {
        onNotify(
          snap.failedEndpoints.length > 0
            ? `Synchronisé (partiel : ${snap.failedEndpoints.join(', ')}).`
            : 'Données synchronisées depuis le VPS.'
        );
      }
    } else if (showToast) {
      onNotify('Impossible de charger les données du VPS.');
    }
  };

  useEffect(() => {
    if (!isLiveKjvpnDomain()) {
      setAuthChecking(false);
      return;
    }
    let active = true;
    kjvpnAuthMe().then((user) => {
      if (!active) return;
      setAuthUser(user);
      setAuthChecking(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authUser || authUser.isPreview) return;
    void syncFromVps(false);
  }, [authUser?.id, authUser?.isPreview]);

  // Keep Super Admin dashboard consumption, online counters & daily bandwidth chart live every 15s
  useEffect(() => {
    if (!authUser || authUser.isPreview || !isLiveKjvpnDomain()) return;
    if (role !== 'admin' || adminPage !== 'dashboard') return;
    const timer = window.setInterval(() => {
      void fetchLiveVlessAccounts().then((rows) => {
        if (!rows) return;
        setState((prev) => ({ ...prev, vlessAccounts: rows }));
      });
      void fetchLiveBandwidthSeries().then((series) => {
        if (!series) return;
        setState((prev) => ({ ...prev, bandwidthSeries: series }));
      });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [authUser?.id, authUser?.isPreview, role, adminPage]);

  useEffect(() => {
    saveKjvpnState(state);
  }, [state]);

  const handleLogout = async () => {
    if (!authUser?.isPreview) {
      await kjvpnLogout();
    }
    setAuthUser(null);
    setPreviewSubAdmin(false);
    setPreviewRole('admin');
    setAdminPage('dashboard');
    setResellerPage('dashboard');
    onNotify(authUser?.isPreview ? 'Mode aperçu fermé.' : 'Déconnecté.');
  };

  const activeReseller = useMemo(
    () => state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0],
    [state.resellers, state.activeResellerId]
  );

  const activeSubAdmin = useMemo(
    () => state.subAdmins.find((s) => s.id === state.activeSubAdminId) || state.subAdmins[0],
    [state.subAdmins, state.activeSubAdminId]
  );

  const subAdminAccessPct = activeSubAdmin
    ? computeSubAdminAccessPct(activeSubAdmin.permissions)
    : 0;

  const isAdminLike = role === 'admin' || role === 'subadmin';

  const visibleAdminNav = useMemo(() => {
    if (role !== 'subadmin') return ADMIN_NAV;
    if (!activeSubAdmin) return ADMIN_NAV.filter((i) => i.id === 'dashboard');
    const p = activeSubAdmin.permissions;
    return ADMIN_NAV.filter((item) => {
      switch (item.id) {
        case 'dashboard':
        case 'support':
        case 'history':
          return true;
        case 'subadmins':
        case 'appPreview':
          return false;
        case 'servers':
          return p.servers;
        case 'vlessAccounts':
          return Boolean(p.vlessAccounts);
        case 'resellers':
          return p.resellers;
        case 'clients':
          return p.clients;
        case 'distribute':
          return p.clients || p.subscriptions;
        case 'vouchers':
          return p.vouchers;
        case 'plans':
          return true;
        case 'subscriptions':
          return p.subscriptions;
        case 'devices':
          return p.devices;
        case 'campaigns':
          return p.campaigns;
        case 'services':
          return p.services;
        case 'settings':
          return p.settings;
        default:
          return false;
      }
    });
  }, [role, activeSubAdmin]);

  const effectiveAdminState = useMemo((): KjvpnState => {
    // Sous-Admin : voit uniquement ses propres revendeurs, leurs clients, leurs appareils et leurs tickets
    if (role === 'subadmin' && activeSubAdmin) {
      const ownedResellers = state.resellers.filter((r) => r.subAdminId === activeSubAdmin.id);
      const ownedResellerIds = new Set(ownedResellers.map((r) => r.id));
      const ownedClients = state.clients.filter(
        (c) => c.resellerId && ownedResellerIds.has(c.resellerId)
      );
      const ownedClientIds = new Set(ownedClients.map((c) => c.id));
      const ownedTickets = state.tickets.filter((t) => {
        if (t.subAdminId) return t.subAdminId === activeSubAdmin.id;
        return ownedResellerIds.has(t.resellerId);
      });
      return {
        ...state,
        resellers: ownedResellers,
        clients: ownedClients,
        subscriptions: state.subscriptions.filter((s) => ownedClientIds.has(s.clientId)),
        devices: state.devices.filter((d) => ownedClientIds.has(d.clientId)),
        tickets: ownedTickets,
      };
    }

    // Super Admin : vue désaturée (uniquement ses revendeurs directs, clients directs, appareils directs et tickets directs ou transférés)
    if (role === 'admin') {
      const directResellers = state.resellers.filter((r) => !r.subAdminId);
      const directResellerIds = new Set(directResellers.map((r) => r.id));
      const subAdminResellerIds = new Set(
        state.resellers.filter((r) => Boolean(r.subAdminId)).map((r) => r.id)
      );
      const directClients = state.clients.filter(
        (c) => !c.resellerId || directResellerIds.has(c.resellerId)
      );
      const directClientIds = new Set(directClients.map((c) => c.id));
      const adminTickets = state.tickets.filter((t) => {
        if (t.escalatedToAdmin) return true;
        if (t.subAdminId) return false;
        return !subAdminResellerIds.has(t.resellerId);
      });
      return {
        ...state,
        resellers: directResellers,
        clients: directClients,
        subscriptions: state.subscriptions.filter((s) => directClientIds.has(s.clientId)),
        devices: state.devices.filter((d) => directClientIds.has(d.clientId)),
        tickets: adminTickets,
      };
    }

    return state;
  }, [role, activeSubAdmin, state]);

  const visibleResellerNav = useMemo(() => {
    return RESELLER_NAV.filter((item) => {
      if (item.id === 'vlessAccounts') return Boolean(activeReseller?.allowVlessAccounts);
      return true;
    });
  }, [activeReseller]);

  useEffect(() => {
    if (role === 'subadmin' && !visibleAdminNav.some((i) => i.id === adminPage)) {
      setAdminPage('dashboard');
    }
    if (role === 'reseller' && !visibleResellerNav.some((i) => i.id === resellerPage)) {
      setResellerPage('dashboard');
    }
  }, [role, visibleAdminNav, visibleResellerNav, adminPage, resellerPage]);

  const panelTokens = useMemo(
    () =>
      state.devices.map((d) => {
        const owner = state.clients.find((c) => c.id === d.clientId);
        return {
          id: d.id,
          token: d.jetonActivation || d.identifiant,
          clientName: owner?.nom || 'Client inconnu',
          blocked: d.statut !== 'autorise' || owner?.statut !== 'actif',
        };
      }),
    [state.devices, state.clients]
  );

  const activeAppDevice = useMemo(() => {
    if (activatedDeviceId) {
      const exact = state.devices.find((d) => d.id === activatedDeviceId);
      if (exact) return exact;
    }
    const scopedActiveClientIds = new Set(
      state.clients
        .filter((c) =>
          c.statut === 'actif' &&
          (role === 'admin' || c.resellerId === activeReseller?.id)
        )
        .map((c) => c.id)
    );
    return (
      state.devices.find((d) => d.statut === 'autorise' && scopedActiveClientIds.has(d.clientId)) ||
      state.devices.find((d) => d.statut === 'autorise') ||
      state.devices[0] ||
      null
    );
  }, [state.devices, state.clients, activatedDeviceId, role, activeReseller]);

  const activeAppClient = useMemo(() => {
    if (activeAppDevice) {
      const owner = state.clients.find((c) => c.id === activeAppDevice.clientId);
      if (owner) return owner;
    }
    return state.clients.find((c) => c.statut === 'actif') || state.clients[0] || null;
  }, [activeAppDevice, state.clients]);

  const previewMeta: KjvpnPreviewMeta = useMemo(() => {
    const clientSubs = activeAppClient
      ? state.subscriptions.filter((s) => s.clientId === activeAppClient.id)
      : state.subscriptions.slice(0, 1);
    const sub = clientSubs[0];
    const ownerReseller = activeAppClient?.resellerId
      ? state.resellers.find((r) => r.id === activeAppClient.resellerId)
      : activeReseller;
    const plan = sub?.planId ? state.plans.find((p) => p.id === sub.planId) : undefined;
    const quotaTotal = sub?.quotaInitialGo || 0;
    const quotaRest = sub?.quotaRestantGo ?? 0;
    const quotaUsed = Math.max(0, quotaTotal - quotaRest);
    const expIso = sub?.expiration ? sub.expiration.slice(0, 10) : '—';
    const msLeft = sub?.expiration ? new Date(sub.expiration).getTime() - Date.now() : 0;
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));

    const previewSubs = clientSubs.map((s) => {
      const p = s.planId ? state.plans.find((pl) => pl.id === s.planId) : undefined;
      const tot = s.quotaInitialGo || 0;
      const rst = s.quotaRestantGo ?? 0;
      const usd = Math.max(0, tot - rst);
      const left = s.expiration
        ? Math.max(0, Math.ceil((new Date(s.expiration).getTime() - Date.now()) / 86400000))
        : 0;
      return {
        id: s.id,
        planNom: s.planNom || s.serviceNom || 'Forfait KJVPN',
        serviceNom: s.serviceNom,
        protocole: s.protocole,
        quotaUsedGo: usd,
        quotaTotalGo: tot,
        unlimited: Boolean(s.illimite),
        expirationLabel: s.expiration ? formatDateFr(s.expiration) : 'Sans expiration',
        daysLeft: left,
        planDurationDays: p?.dureeJours || 30,
      };
    });

    const matchedServers = sub?.protocole
      ? state.servers.filter((s) => {
          const k =
            s.kind ||
            (s.protocole === 'udp' || s.protocole === 'payload' || s.protocole === 'ssh'
              ? s.protocole
              : 'vless');
          return k === sub.protocole;
        })
      : state.servers;

    return {
      clientName: activeAppClient?.nom || 'Aucun client',
      resellerName: ownerReseller?.nom || 'Super Admin',
      deviceId: activeAppDevice?.jetonActivation || activeAppDevice?.identifiant || '—',
      quotaUsedGo: quotaUsed,
      quotaTotalGo: quotaTotal,
      unlimited: Boolean(sub?.illimite),
      serviceName: sub?.serviceNom,
      serviceProtocol: sub?.protocole,
      expirationLabel: sub?.expiration ? formatDateFr(sub.expiration) : 'Sans abonnement',
      expirationIso: expIso,
      daysLeft,
      planDurationDays: plan?.dureeJours || 30,
      subscriptions: previewSubs,
      servers: matchedServers.length > 0 ? matchedServers : state.servers,
      services: state.services,
      appVersion: '1.0.72 (73)',
    };
  }, [state, activeAppClient, activeAppDevice, activeReseller]);

  const effectiveProfiles = profiles || localProfiles;
  const effectiveActiveProfile =
    activeProfile !== undefined
      ? activeProfile
      : effectiveProfiles.find((p) => p.id === localActiveId) || effectiveProfiles[0] || null;
  const effectiveRouting = routing || localRouting;
  const effectiveSettings = settings || DEFAULT_SETTINGS;

  const unreadSupport = useMemo(
    () =>
      state.tickets.filter((t) =>
        role === 'admin'
          ? t.nonLuAdmin
          : t.resellerId === activeReseller?.id && t.nonLuReseller
      ).length,
    [state.tickets, role, activeReseller]
  );

  const updateState = (
    updater: (prev: KjvpnState) => KjvpnState,
    log?: { op: string; desc: string }
  ) => {
    setState((prev) => {
      const next = updater(prev);
      if (!log) return next;
      const actor =
        role === 'admin'
          ? 'Super Admin'
          : role === 'subadmin'
            ? activeSubAdmin?.nom || 'Sous-Admin'
            : activeReseller?.nom || 'Revendeur';
      return {
        ...next,
        history: [
          {
            id: uid('hst'),
            operation: log.op,
            description: log.desc,
            acteur: actor,
            date: new Date().toISOString(),
            resellerId: role === 'reseller' ? activeReseller?.id : null,
          },
          ...next.history.slice(0, 99),
        ],
      };
    });
  };

  const handleActivateToken = (rawToken: string) => {
    const clean = rawToken.trim().toUpperCase();
    if (!clean) {
      return { ok: false, error: 'Saisissez un jeton d’activation.' };
    }
    const device = state.devices.find(
      (d) =>
        (d.jetonActivation && d.jetonActivation.trim().toUpperCase() === clean) ||
        d.identifiant.trim().toUpperCase() === clean
    );
    if (!device) {
      return {
        ok: false,
        error: 'Jeton introuvable dans le panel. Vérifiez-le dans Appareils ou Distribuer (Mo / Go).',
      };
    }
    if (device.statut !== 'autorise') {
      return { ok: false, error: 'Cet appareil est bloqué depuis le panel.' };
    }
    const owner = state.clients.find((c) => c.id === device.clientId);
    if (!owner) {
      return { ok: false, error: 'Aucun client associé à cet appareil.' };
    }
    if (owner.statut !== 'actif') {
      return { ok: false, error: `Le compte de ${owner.nom} est suspendu.` };
    }
    setActivatedDeviceId(device.id);
    updateState((prev) => prev, {
      op: 'Connexion app mobile',
      desc: `${owner.nom} (${device.jetonActivation || device.identifiant})`,
    });
    return { ok: true, clientName: owner.nom };
  };

  const handleRedeemVoucher = (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return { ok: false, error: 'Saisissez un code voucher.' };
    const voucher = state.vouchers.find((v) => v.code.trim().toUpperCase() === clean);
    if (!voucher) return { ok: false, error: 'Code voucher introuvable dans le panel.' };
    if (voucher.statut === 'utilise') {
      return { ok: false, error: `Voucher déjà utilisé${voucher.utilisePar ? ` par ${voucher.utilisePar}` : ''}.` };
    }
    if (voucher.statut === 'revoque') {
      return { ok: false, error: 'Ce voucher a été révoqué.' };
    }
    if (!activeAppClient) {
      return { ok: false, error: 'Aucun compte client actif.' };
    }
    updateState(
      (prev) => {
        const existingSub = prev.subscriptions.find((s) => s.clientId === activeAppClient.id);
        const updatedSubs = existingSub
          ? prev.subscriptions.map((s) => {
              if (s.id !== existingSub.id) return s;
              const base = Math.max(Date.now(), new Date(s.expiration).getTime());
              return {
                ...s,
                quotaRestantGo: Math.round((s.quotaRestantGo + voucher.volumeGo) * 100000) / 100000,
                quotaInitialGo: Math.round((s.quotaInitialGo + voucher.volumeGo) * 100000) / 100000,
                expiration: new Date(base + voucher.dureeJours * 86400000).toISOString(),
                statut: 'actif' as const,
              };
            })
          : [
              {
                id: uid('sub'),
                clientId: activeAppClient.id,
                planId: null,
                planNom: voucher.planNom,
                quotaInitialGo: voucher.volumeGo,
                quotaRestantGo: voucher.volumeGo,
                expiration: daysFromNow(Math.max(1, voucher.dureeJours)),
                statut: 'actif' as const,
                resellerId: activeAppClient.resellerId,
              },
              ...prev.subscriptions,
            ];

        return {
          ...prev,
          subscriptions: updatedSubs,
          vouchers: prev.vouchers.map((v) =>
            v.id === voucher.id
              ? { ...v, statut: 'utilise' as const, utilisePar: activeAppClient.nom }
              : v
          ),
        };
      },
      {
        op: 'Voucher utilisé (App)',
        desc: `${voucher.code} (+${formatDataSmart(voucher.volumeGo)} · ${voucher.dureeJours} j) → ${activeAppClient.nom}`,
      }
    );
    onNotify(`Voucher ${voucher.code} appliqué à ${activeAppClient.nom}.`);
    return {
      ok: true,
      message: `+${formatDataSmart(voucher.volumeGo)} et +${voucher.dureeJours} j ajoutés !`,
    };
  };

  const currentTitle =
    isAdminLike
      ? visibleAdminNav.find((i) => i.id === adminPage)?.label || 'Tableau de bord'
      : visibleResellerNav.find((i) => i.id === resellerPage)?.label || 'Tableau de bord';

  const canCreateVoucher =
    role === 'admin' || (role === 'subadmin' && Boolean(activeSubAdmin?.permissions.vouchers));

  const primaryCta = () => {
    if (isAdminLike) {
      if (canCreateVoucher) setAdminPage('vouchers');
      else setAdminPage('clients');
    } else {
      setResellerPage('distribute');
    }
  };

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      {/* Brand mark */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#1E293B] shrink-0">
        <button
          type="button"
          onClick={() => (role === 'admin' ? setAdminPage('dashboard') : setResellerPage('dashboard'))}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none"
        >
          <span className="w-7 h-7 rounded-lg bg-[#10B981] text-[#04130E] font-extrabold text-sm flex items-center justify-center shrink-0">
            K
          </span>
          <span className="text-lg font-extrabold tracking-tight text-[#F1F5F9] whitespace-nowrap">
            KJVPN
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden min-h-[36px] min-w-[36px] rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center"
          aria-label="Fermer le menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Authenticated role indicator (server-verified, no open switcher) */}
      <div className="px-3 pt-3 pb-1 shrink-0">
        <div className="px-3 py-2 rounded-lg bg-[#0B0F14] border border-[#1E293B] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#10B981]">
              {role === 'admin'
                ? 'Super Admin'
                : role === 'subadmin'
                  ? 'Sous-Admin'
                  : 'Revendeur'}
            </div>
            <div className="text-[11px] text-[#CBD5E1] truncate">{authUser?.nom}</div>
          </div>
          {authUser?.role === 'admin' && previewSubAdmin && (
            <button
              type="button"
              onClick={() => {
                setPreviewSubAdmin(false);
                setAdminPage('subadmins');
              }}
              className="text-[10px] font-medium text-[#38BDF8] hover:underline shrink-0"
            >
              Retour Admin
            </button>
          )}
        </div>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Navigation KJVPN">
        {isAdminLike
          ? visibleAdminNav.map((item) => {
              const Icon = item.icon;
              const active = adminPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setAdminPage(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[42px] px-3.5 rounded-lg flex items-center justify-between gap-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#10B981]/12 text-[#10B981]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#151D28]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'support' && unreadSupport > 0 && (
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-[#10B981]">
                      {unreadSupport}
                    </span>
                  )}
                </button>
              );
            })
          : visibleResellerNav.map((item) => {
              const Icon = item.icon;
              const active = resellerPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setResellerPage(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[42px] px-3.5 rounded-lg flex items-center justify-between gap-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#10B981]/12 text-[#10B981]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#151D28]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'support' && unreadSupport > 0 && (
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-[#10B981]">
                      {unreadSupport}
                    </span>
                  )}
                </button>
              );
            })}
      </nav>

      {/* Compact footer shortcut to Veltro VLESS tools */}
      <div className="p-3 border-t border-[#1E293B] space-y-2 shrink-0">
        {isPreviewSession && (
          <div className="px-2 py-2 rounded-lg bg-[#0B0F14] border border-[#D97706]/35 space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FCD34D] px-1">
              Mode aperçu (test)
            </div>
            <div className="grid grid-cols-3 gap-1">
              {([
                { id: 'admin', label: 'Admin' },
                { id: 'subadmin', label: 'Sous-A' },
                { id: 'reseller', label: 'Rev.' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPreviewRole(opt.id);
                    setPreviewSubAdmin(false);
                    setAdminPage('dashboard');
                    setResellerPage('dashboard');
                  }}
                  className={`py-1 rounded text-[10px] font-medium transition-colors ${
                    previewRole === opt.id
                      ? 'bg-[#10B981]/20 text-[#10B981]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {role === 'subadmin' && activeSubAdmin && (
          <div className="px-2.5 py-2 rounded-lg bg-[#0B0F14] border border-[#38BDF8]/30">
            <div className="text-[11px] text-[#38BDF8] font-medium">
              Sous-Admin · Accès {subAdminAccessPct} %
            </div>
            <div className="text-xs font-medium text-[#E2E8F0] truncate">{activeSubAdmin.nom}</div>
          </div>
        )}
        {role === 'reseller' && activeReseller && (
          <div className="px-2.5 py-2 rounded-lg bg-[#0B0F14] border border-[#1E293B]">
            <div className="text-[11px] text-[#64748B]">Compte revendeur</div>
            <div className="text-xs font-medium text-[#E2E8F0] truncate">{activeReseller.nom}</div>
          </div>
        )}
        {role === 'admin' && !previewSubAdmin && (
          <button
            type="button"
            onClick={onOpenVeltro}
            className="w-full min-h-[38px] px-3 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Client VLESS (Veltro)</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full min-h-[38px] px-3 rounded-lg border border-[#1E293B] hover:border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] hover:bg-[#2B1215]/60 flex items-center gap-2 whitespace-nowrap transition-colors"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>{isPreviewSession ? 'Quitter l’aperçu' : 'Déconnexion'}</span>
        </button>
      </div>
    </div>
  );

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0B0F14] text-[#94A3B8] flex items-center justify-center text-sm">
        Vérification de la session…
      </div>
    );
  }

  if (!authUser) {
    return (
      <KjvpnLoginScreen
        onAuthenticated={(user) => {
          setAuthUser(user);
          setPreviewSubAdmin(false);
          setAdminPage('dashboard');
          setResellerPage('dashboard');
          onNotify(`Bienvenue ${user.nom}.`);
        }}
      />
    );
  }

  return (
    <div className="kjvpn-panel-shell relative min-h-screen text-[#F1F5F9] flex">
      <KjvpnAnimatedBackdrop variant="panel" fixed />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-[248px] lg:shrink-0 border-r border-[#223442]/80 bg-[#0B151D]/82 backdrop-blur-md fixed inset-y-0 left-0 z-30">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-[#05080C]/75 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[260px] h-full bg-[#0B151D]/92 backdrop-blur-md border-r border-[#223442]/80"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="relative z-10 flex-1 lg:pl-[248px] flex flex-col min-w-0">
        {/* Top Bar (strictly 1 row, matching proposal 01) */}
        <header className="sticky top-0 z-20 h-16 bg-[#0B151D]/74 backdrop-blur-md border-b border-[#223442]/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden min-h-[38px] min-w-[38px] rounded-lg border border-[#1E293B] text-[#CBD5E1] flex items-center justify-center shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">
              {role === 'admin'
                ? 'Administration'
                : role === 'subadmin'
                  ? `Sous-Admin (${subAdminAccessPct} %)`
                  : 'Espace revendeur'}
            </span>
            <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[#475569] shrink-0" />
            <h1 className="text-sm font-semibold text-[#F1F5F9] truncate">{currentTitle}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isPreviewSession && (
              <button
                type="button"
                disabled={syncingLive}
                onClick={() => void syncFromVps(true)}
                aria-label="Actualiser depuis le VPS"
                className="min-h-[38px] px-3 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{syncingLive ? 'Sync…' : 'Actualiser'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={primaryCta}
              className="min-h-[38px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {isAdminLike ? (canCreateVoucher ? 'Nouveau voucher' : 'Voir mes clients') : 'Distribuer (Mo / Go)'}
            </button>
          </div>
        </header>

        <main className={`flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 ${role === 'reseller' ? 'pb-24 lg:pb-6' : ''}`}>
          {isAdminLike ? (
            <>
              {adminPage === 'dashboard' && (
                <KjvpnDashboardView
                  role="admin"
                  isSuperAdmin={role === 'admin'}
                  allVlessAccounts={state.vlessAccounts || []}
                  state={effectiveAdminState}
                  onNavigateAdmin={setAdminPage}
                  onNavigateReseller={setResellerPage}
                />
              )}
              {adminPage === 'clients' && (
                <KjvpnClientsView state={effectiveAdminState} role={role} onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'distribute' && (
                <KjvpnDistributeView
                  key={`${role}-${state.activeSubAdminId}`}
                  state={effectiveAdminState}
                  role={role}
                  onUpdate={updateState}
                  onNotify={onNotify}
                />
              )}
              {adminPage === 'plans' && (
                <KjvpnPlansView state={effectiveAdminState} role={role} onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'subscriptions' && (
                <KjvpnSubscriptionsView state={effectiveAdminState} role={role} onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'devices' && (
                <KjvpnDevicesView state={effectiveAdminState} role={role} onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'servers' && (
                <KjvpnServersView
                  state={effectiveAdminState}
                  role={role}
                  canUseRelay={role === 'admin' || Boolean(activeSubAdmin?.permissions.relayServers)}
                  onUpdate={updateState}
                  onNotify={onNotify}
                />
              )}
              {adminPage === 'vlessAccounts' && (
                <KjvpnVlessAccountsView
                  key={`${role}-${state.activeSubAdminId}`}
                  state={effectiveAdminState}
                  role={role}
                  canUseRelay={role === 'admin' || Boolean(activeSubAdmin?.permissions.relayServers)}
                  onOpenServers={
                    role === 'admin' || Boolean(activeSubAdmin?.permissions.servers)
                      ? () => setAdminPage('servers')
                      : undefined
                  }
                  onUpdate={updateState}
                  onNotify={onNotify}
                />
              )}
              {adminPage === 'subadmins' && role === 'admin' && (
                <KjvpnSubAdminsView
                  state={state}
                  onUpdate={updateState}
                  onPreviewSubAdmin={(id) => {
                    updateState((prev) => ({ ...prev, activeSubAdminId: id }));
                    setPreviewSubAdmin(true);
                    setAdminPage('dashboard');
                  }}
                  onNotify={onNotify}
                />
              )}
              {adminPage === 'resellers' && (
                <KjvpnResellersView state={effectiveAdminState} role={role} onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'vouchers' && (
                <KjvpnVouchersView state={effectiveAdminState} role="admin" onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'campaigns' && (
                <KjvpnCampaignsView state={effectiveAdminState} role="admin" onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'services' && (
                <KjvpnServicesView state={effectiveAdminState} role="admin" onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'appPreview' && role === 'admin' && (
                <AndroidAppPreview
                  profiles={effectiveProfiles}
                  activeProfile={effectiveActiveProfile}
                  routing={effectiveRouting}
                  settings={effectiveSettings}
                  onSelectProfile={(id) => (onSelectProfile ? onSelectProfile(id) : setLocalActiveId(id))}
                  onDeleteProfile={(id) =>
                    onDeleteProfile
                      ? onDeleteProfile(id)
                      : setLocalProfiles((prev) => prev.filter((p) => p.id !== id))
                  }
                  onImportProfile={(p) =>
                    onSaveProfile
                      ? onSaveProfile(p)
                      : setLocalProfiles((prev) => [p, ...prev])
                  }
                  onChangeRouting={(next) => (onChangeRouting ? onChangeRouting(next) : setLocalRouting(next))}
                  onOpenCodeTab={onOpenKotlinCode}
                  kjvpnMeta={previewMeta}
                  panelTokens={panelTokens}
                  onActivateToken={handleActivateToken}
                  onRedeemVoucher={handleRedeemVoucher}
                />
              )}
              {adminPage === 'support' && (
                <KjvpnSupportView state={effectiveAdminState} role={role} onUpdate={updateState} onNotify={onNotify} />
              )}
              {adminPage === 'history' && <KjvpnHistoryView state={effectiveAdminState} role={role} />}
              {adminPage === 'settings' && (
                <KjvpnSettingsView
                  state={effectiveAdminState}
                  onUpdate={(u) => updateState(u)}
                  onReset={() => {
                    setState(createInitialKjvpnState());
                    onNotify('Données KJVPN réinitialisées.');
                  }}
                  onOpenVeltro={onOpenVeltro}
                  onNotify={onNotify}
                />
              )}
            </>
          ) : (
            <>
              {resellerPage === 'dashboard' && (
                <KjvpnDashboardView
                  role="reseller"
                  state={state}
                  onNavigateAdmin={setAdminPage}
                  onNavigateReseller={setResellerPage}
                />
              )}
              {resellerPage === 'clients' && (
                <KjvpnClientsView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
              {resellerPage === 'plans' && (
                <KjvpnPlansView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
              {resellerPage === 'protocols' && (
                <KjvpnResellerProtocolsView state={state} />
              )}
              {resellerPage === 'distribute' && (
                <KjvpnDistributeView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
              {resellerPage === 'vlessAccounts' && Boolean(activeReseller?.allowVlessAccounts) && (
                <KjvpnVlessAccountsView
                  key={`reseller-${state.activeResellerId}`}
                  state={state}
                  role="reseller"
                  canUseRelay={Boolean(activeReseller?.allowRelayServers)}
                  onUpdate={updateState}
                  onNotify={onNotify}
                />
              )}
              {resellerPage === 'subscriptions' && (
                <KjvpnSubscriptionsView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
              {resellerPage === 'devices' && (
                <KjvpnDevicesView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
              {resellerPage === 'services' && (
                <KjvpnServicesView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
              {resellerPage === 'appPreview' && (
                <AndroidAppPreview
                  profiles={effectiveProfiles}
                  activeProfile={effectiveActiveProfile}
                  routing={effectiveRouting}
                  settings={effectiveSettings}
                  onSelectProfile={(id) => (onSelectProfile ? onSelectProfile(id) : setLocalActiveId(id))}
                  onDeleteProfile={(id) =>
                    onDeleteProfile
                      ? onDeleteProfile(id)
                      : setLocalProfiles((prev) => prev.filter((p) => p.id !== id))
                  }
                  onImportProfile={(p) =>
                    onSaveProfile
                      ? onSaveProfile(p)
                      : setLocalProfiles((prev) => [p, ...prev])
                  }
                  onChangeRouting={(next) => (onChangeRouting ? onChangeRouting(next) : setLocalRouting(next))}
                  onOpenCodeTab={onOpenKotlinCode}
                  kjvpnMeta={previewMeta}
                  panelTokens={panelTokens}
                  onActivateToken={handleActivateToken}
                  onRedeemVoucher={handleRedeemVoucher}
                />
              )}
              {resellerPage === 'alerts' && <KjvpnAlertsView state={state} />}
              {resellerPage === 'history' && <KjvpnHistoryView state={state} role="reseller" />}
              {resellerPage === 'support' && (
                <KjvpnSupportView state={state} role="reseller" onUpdate={updateState} onNotify={onNotify} />
              )}
            </>
          )}
        </main>

        {role === 'reseller' && (
          <nav
            aria-label="Navigation rapide revendeur"
            className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-[#0B151D]/88 backdrop-blur-md border-t border-[#223442]/80 grid grid-cols-3 px-2 py-1.5"
          >
            {(
              [
                { id: 'dashboard', label: 'Tableau', icon: LayoutDashboard },
                { id: 'clients', label: 'Comptes', icon: Users },
                { id: 'protocols', label: 'Protocoles', icon: Globe },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = resellerPage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setResellerPage(tab.id)}
                  className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#10B981]/12 text-[#10B981]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Battery,
  Bell,
  Check,
  ChevronRight,
  Clapperboard,
  Globe,
  Home,
  KeyRound,
  LogOut,
  MessageCircle,
  Play,
  Power,
  RefreshCw,
  Send,
  Settings,
  Signal,
  Smartphone,
  User,
  Wifi,
  X,
  Zap,
  Copy,
} from 'lucide-react';
import type { AppSettings, RoutingConfig, VlessProfile } from '../types/vpn';
import type { KjvpnServer, KjvpnService } from '../types/kjvpn';
import { formatDataSmart } from '../lib/kjvpnData';
import iconShieldImg from '../assets/images/kjvpn_icon_shield_1798548937797.jpg';
import iconRadarImg from '../assets/images/kjvpn_icon_radar_1798548937500.jpg';
import iconBoltImg from '../assets/images/kjvpn_icon_bolt_1798548939347.jpg';
import iconGlobeImg from '../assets/images/kjvpn_icon_globe_1798549342280.jpg';
import iconMinimalImg from '../assets/images/kjvpn_icon_minimal_kj_1798549341745.jpg';
import iconCyanImg from '../assets/images/kjvpn_icon_cyan_shield_1798549341264.jpg';

const KJVPN_ICON_OPTIONS = [
  { id: 'shield' as const, label: '1 · Bouclier KJ', desc: 'Sobre et très lisible', src: iconShieldImg },
  { id: 'radar' as const, label: '2 · Radar Hexagone', desc: 'Ondes dynamiques', src: iconRadarImg },
  { id: 'bolt' as const, label: '3 · Clé Éclair', desc: 'Tunnel fibre optique', src: iconBoltImg },
  { id: 'globe' as const, label: '4 · Globe Réseau', desc: 'Monde & flux émeraude', src: iconGlobeImg },
  { id: 'minimal' as const, label: '5 · Monogramme KJ', desc: '3D métal or & émeraude', src: iconMinimalImg },
  { id: 'cyan' as const, label: '6 · Bouclier Cyan', desc: 'Halo cyan & indigo', src: iconCyanImg },
];

type PreviewTab = 'home' | 'history' | 'media' | 'profile';
type AppLang = 'fr' | 'en';
type PhoneSheet =
  | null
  | 'activity'
  | 'servers'
  | 'notifications'
  | 'renew'
  | 'battery'
  | 'guide'
  | 'brands'
  | 'confirmReset';
type BrandKey = 'tecno' | 'xiaomi' | 'oppo' | 'samsung';

export interface KjvpnPreviewSubscription {
  id: string;
  planNom: string;
  serviceNom?: string;
  protocole?: 'vless' | 'udp' | 'payload' | 'ssh';
  quotaUsedGo: number;
  quotaTotalGo: number;
  unlimited?: boolean;
  expirationLabel: string;
  daysLeft: number;
  planDurationDays: number;
}

export interface KjvpnPreviewMeta {
  clientName: string;
  resellerName: string;
  deviceId: string;
  quotaUsedGo: number;
  quotaTotalGo: number;
  unlimited?: boolean;
  serviceName?: string;
  serviceProtocol?: 'vless' | 'udp' | 'payload' | 'ssh';
  expirationLabel: string;
  expirationIso: string;
  daysLeft: number;
  planDurationDays: number;
  subscriptions?: KjvpnPreviewSubscription[];
  servers?: KjvpnServer[];
  services?: KjvpnService[];
  appVersion?: string;
}

interface AndroidAppPreviewProps {
  profiles?: VlessProfile[];
  activeProfile?: VlessProfile | null;
  routing?: RoutingConfig;
  settings?: AppSettings;
  onSelectProfile?: (id: string) => void;
  onDeleteProfile?: (id: string) => void;
  onImportProfile?: (profile: VlessProfile) => void;
  onChangeRouting?: (next: RoutingConfig) => void;
  onOpenCodeTab?: () => void;
  kjvpnMeta?: KjvpnPreviewMeta;
  panelTokens?: { id: string; token: string; clientName: string; blocked?: boolean }[];
  onActivateToken?: (token: string) => { ok: boolean; error?: string; clientName?: string };
  onRedeemVoucher?: (code: string) => { ok: boolean; error?: string; message?: string };
}

interface ActivityEntry {
  id: string;
  time: string;
  text: string;
  kind: 'info' | 'success' | 'warn';
}

const DEFAULT_META: KjvpnPreviewMeta = {
  clientName: 'Jean',
  resellerName: 'kJob',
  deviceId: 'KJVPN-VKLB-G6NR-Y7XW',
  quotaUsedGo: 6.99,
  quotaTotalGo: 10,
  expirationLabel: '22 janv. 2027',
  expirationIso: '2027-01-22',
  daysLeft: 29,
  planDurationDays: 32,
  appVersion: '1.0.72 (73)',
};

const HISTORY_DAYS = [
  { date: '2026-12-24', mb: 61, duration: '1 h 6 min' },
  { date: '2026-12-15', mb: 34, duration: '0 h 55 min' },
  { date: '2026-12-14', mb: 912, duration: '4 h 31 min' },
  { date: '2026-12-13', mb: 256, duration: '3 h 14 min' },
  { date: '2026-12-12', mb: 150, duration: '2 h 29 min' },
  { date: '2026-12-11', mb: 482, duration: '3 h 58 min' },
  { date: '2026-12-10', mb: 718, duration: '5 h 12 min' },
];

const BRAND_TIPS: Record<BrandKey, { title: string; steps: string[] }> = {
  tecno: {
    title: 'Tecno / Infinix / Itel (HiOS & XOS)',
    steps: [
      'Ouvrez Gestionnaire du téléphone → Boîte à outils → Gestion du démarrage automatique.',
      'Activez « Démarrage automatique » pour KJVPN.',
      'Dans Paramètres → Batterie → Économie d’énergie, sélectionnez KJVPN → Sans restriction.',
      'Verrouillez l’application dans le menu des applications récentes (icône cadenas).',
    ],
  },
  xiaomi: {
    title: 'Xiaomi / Redmi / POCO (MIUI & HyperOS)',
    steps: [
      'Paramètres → Applications → KJVPN → Démarrage automatique : Activé.',
      'Économiseur de batterie → choisissez « Aucune restriction ».',
      'Dans les applis récentes, appui long sur KJVPN → Cadenas.',
    ],
  },
  oppo: {
    title: 'Oppo / Realme / OnePlus (ColorOS)',
    steps: [
      'Paramètres → Batterie → Plus de paramètres → Optimiser l’utilisation → KJVPN → Ne pas optimiser.',
      'Activez « Autoriser l’activité en arrière-plan » et « Lancement automatique ».',
    ],
  },
  samsung: {
    title: 'Samsung Galaxy (One UI)',
    steps: [
      'Paramètres → Maintenance et batterie → Batterie → Limites d’utilisation en arrière-plan.',
      'Ajoutez KJVPN dans « Applications jamais mises en veille ».',
      'Dans Infos appli → Batterie, sélectionnez « Non restreinte ».',
    ],
  },
};

const MEDIA_CATALOG = [
  { id: 'med_1', title: 'TV en direct & Sports', subtitle: 'Chaînes HD optimisées', tag: 'Direct' },
  { id: 'med_2', title: 'Séries & Cinéma', subtitle: 'Catalogue streaming fluide', tag: 'VOD' },
  { id: 'med_3', title: 'Clips & Musique', subtitle: 'Lecture continue mobile', tag: 'Audio' },
  { id: 'med_4', title: 'Guides KJVPN', subtitle: 'Astuces et anti-coupure', tag: 'Aide' },
];

const DOTS_COUNT = 56;
const RING_RADIUS = 86;
const DOTS = Array.from({ length: DOTS_COUNT }, (_, i) => {
  const angle = (i / DOTS_COUNT) * Math.PI * 2 - Math.PI / 2;
  return {
    x: 100 + Math.cos(angle) * RING_RADIUS,
    y: 100 + Math.sin(angle) * RING_RADIUS,
  };
});

function formatTimer(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatGoFr(value: number): string {
  return `${value.toFixed(2).replace('.', ',')} Go`;
}

function nowHm(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function PhoneToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 border ${
        checked
          ? 'bg-[#10B981] border-[#10B981]'
          : 'bg-[#0B0F14] border-[#334155]'
      }`}
    >
      <span
        className={`block w-4 h-4 rounded-full transition-transform ${
          checked
            ? 'translate-x-5 bg-[#04130E]'
            : 'translate-x-0 bg-[#64748B]'
        }`}
      />
    </button>
  );
}

const CONSTELLATION_LINKS = [
  { d: 'M30 64 L96 140', c: '#34D399', o: 0.36, dur: '3.2s' },
  { d: 'M278 52 L220 150', c: '#22D3EE', o: 0.34, dur: '2.9s' },
  { d: 'M96 140 L220 150', c: '#34D399', o: 0.28, dur: '4.1s' },
  { d: 'M220 150 L292 260', c: '#22D3EE', o: 0.36, dur: '3.4s' },
  { d: 'M96 140 L38 286', c: '#10B981', o: 0.32, dur: '3.7s' },
  { d: 'M38 286 L160 356', c: '#22D3EE', o: 0.28, dur: '3.5s' },
  { d: 'M292 260 L256 420', c: '#34D399', o: 0.36, dur: '3.1s' },
  { d: 'M38 286 L24 468', c: '#34D399', o: 0.3, dur: '4.0s' },
  { d: 'M256 420 L160 356', c: '#10B981', o: 0.26, dur: '3.6s' },
  { d: 'M24 468 L108 552', c: '#22D3EE', o: 0.36, dur: '2.8s' },
  { d: 'M256 420 L290 564', c: '#22D3EE', o: 0.36, dur: '3.3s' },
  { d: 'M108 552 L290 564', c: '#34D399', o: 0.28, dur: '4.2s' },
] as const;

const CONSTELLATION_NODES = [
  [30, 64, '#34D399'],
  [96, 140, '#34D399'],
  [278, 52, '#22D3EE'],
  [220, 150, '#22D3EE'],
  [292, 260, '#22D3EE'],
  [38, 286, '#34D399'],
  [160, 356, '#34D399'],
  [256, 420, '#34D399'],
  [24, 468, '#22D3EE'],
  [108, 552, '#22D3EE'],
  [290, 564, '#34D399'],
] as const;

function KjvpnAnimatedBackdrop({ reduced = false }: { reduced?: boolean }) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden bg-gradient-to-b from-[#07191E] via-[#0A1118] to-[#061217]" aria-hidden="true">
      <div className={`absolute -top-12 -right-12 w-56 h-56 rounded-full bg-[#10B981]/24 blur-3xl ${reduced ? '' : 'animate-pulse'}`} />
      <div className={`absolute bottom-16 -left-16 w-56 h-56 rounded-full bg-[#22D3EE]/18 blur-3xl ${reduced ? '' : 'animate-pulse [animation-duration:3.8s]'}`} />
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 320 640" preserveAspectRatio="xMidYMid slice">
        <g strokeLinecap="round">
          {CONSTELLATION_LINKS.map((l, i) => (
            <g key={i}>
              <path d={l.d} stroke={l.c} strokeOpacity={l.o} strokeWidth="1.25" fill="none" />
              {!reduced && (
                <>
                  <circle r="2.6" fill="#F1F5F9" opacity="0.9">
                    <animateMotion path={l.d} dur={l.dur} repeatCount="indefinite" begin={`${(i * 0.35).toFixed(2)}s`} />
                  </circle>
                  <circle r="6.5" fill={l.c} opacity="0.34">
                    <animateMotion path={l.d} dur={l.dur} repeatCount="indefinite" begin={`${(i * 0.35).toFixed(2)}s`} />
                  </circle>
                </>
              )}
            </g>
          ))}
        </g>
        {CONSTELLATION_NODES.map(([cx, cy, color], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r="8" fill={color} fillOpacity="0.18">
              {!reduced && (
                <>
                  <animate attributeName="r" values="6;11;6" dur={`${2.4 + (i % 4) * 0.5}s`} repeatCount="indefinite" />
                  <animate attributeName="fill-opacity" values="0.12;0.36;0.12" dur={`${2.4 + (i % 4) * 0.5}s`} repeatCount="indefinite" />
                </>
              )}
            </circle>
            <circle cx={cx} cy={cy} r="3" fill={color} fillOpacity="0.88" />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AndroidAppPreview({
  profiles = [],
  onOpenCodeTab,
  kjvpnMeta,
  panelTokens,
  onActivateToken,
  onRedeemVoucher,
}: AndroidAppPreviewProps) {
  const meta = kjvpnMeta || DEFAULT_META;
  const [tab, setTab] = useState<PreviewTab>('home');
  const [lang, setLang] = useState<AppLang>('fr');
  const [loggedOut, setLoggedOut] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [tokenError, setTokenError] = useState('');
  const [showSplash, setShowSplash] = useState(false);
  const [splashProgress, setSplashProgress] = useState(0);
  const [selectedIcon, setSelectedIcon] = useState<'shield' | 'radar' | 'bolt' | 'globe' | 'minimal' | 'cyan'>('globe');
  const activeIconSrc = KJVPN_ICON_OPTIONS.find((i) => i.id === selectedIcon)?.src || iconGlobeImg;

  const replaySplash = () => {
    setSplashProgress(0);
    setShowSplash(true);
  };

  useEffect(() => {
    if (!showSplash) return;
    let pct = 0;
    const id = window.setInterval(() => {
      pct += 4;
      setSplashProgress(Math.min(100, pct));
      if (pct >= 100) {
        window.clearInterval(id);
        window.setTimeout(() => setShowSplash(false), 260);
      }
    }, 85);
    return () => window.clearInterval(id);
  }, [showSplash]);

  const [connState, setConnState] = useState<'off' | 'connecting' | 'on'>('off');
  const [elapsed, setElapsed] = useState(0);
  const [showNotif, setShowNotif] = useState(false);
  const [sheet, setSheet] = useState<PhoneSheet>(null);
  const [brandTab, setBrandTab] = useState<BrandKey>('tecno');

  const [autoMode, setAutoMode] = useState(true);
  const [selectedServerName, setSelectedServerName] = useState<string>('Mode automatique');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [simulateMultiPlans, setSimulateMultiPlans] = useState(false);
  const [syncingServers, setSyncingServers] = useState(false);
  const [lastSyncLabel, setLastSyncLabel] = useState('à l’instant');
  const [copiedDevice, setCopiedDevice] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [autoReconnect, setAutoReconnect] = useState(true);
  const [sharePc, setSharePc] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [unreadAlerts, setUnreadAlerts] = useState(2);

  const [voucherCode, setVoucherCode] = useState('');
  const [voucherError, setVoucherError] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<number[]>([0, 2]);
  const [logs, setLogs] = useState<ActivityEntry[]>(() => [
    { id: 'l1', time: '05:50', text: 'Synchronisation des serveurs réussie', kind: 'success' },
    { id: 'l2', time: '05:48', text: 'Abonnement vérifié · Actif', kind: 'info' },
  ]);

  const connectTimerRef = useRef<number | null>(null);

  const addToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const pushLog = (text: string, kind: ActivityEntry['kind'] = 'info') => {
    setLogs((prev) => [{ id: `l_${Date.now()}`, time: nowHm(), text, kind }, ...prev.slice(0, 19)]);
  };

  useEffect(() => {
    if (connState !== 'on') {
      setElapsed(0);
      return;
    }
    const id = window.setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [connState]);

  useEffect(() => {
    return () => {
      if (connectTimerRef.current) window.clearTimeout(connectTimerRef.current);
    };
  }, []);

  const toggleConnection = () => {
    if (connState === 'connecting') return;
    if (connState === 'on') {
      setConnState('off');
      pushLog('Connexion arrêtée par l’utilisateur', 'warn');
      addToast(lang === 'fr' ? 'Déconnecté' : 'Disconnected');
      return;
    }
    setConnState('connecting');
    pushLog(
      `Connexion via ${autoMode ? 'Mode automatique' : selectedServerName}…`,
      'info'
    );
    connectTimerRef.current = window.setTimeout(() => {
      setConnState('on');
      pushLog('Protection active', 'success');
      addToast(lang === 'fr' ? 'Protection active' : 'Protection active');
    }, 600);
  };

  const handleSyncServers = () => {
    if (syncingServers) return;
    setSyncingServers(true);
    window.setTimeout(() => {
      setSyncingServers(false);
      setLastSyncLabel(nowHm());
      pushLog('Serveurs mis à jour depuis le panel', 'success');
      addToast(lang === 'fr' ? 'Serveurs à jour' : 'Servers up to date');
    }, 550);
  };

  const handleCopyDevice = async () => {
    try {
      await navigator.clipboard.writeText(meta.deviceId);
    } catch {
      // ignore clipboard errors
    }
    setCopiedDevice(true);
    addToast(lang === 'fr' ? 'Identifiant copié' : 'Device ID copied');
    window.setTimeout(() => setCopiedDevice(false), 1800);
  };

  const handleActivateToken = (overrideToken?: string) => {
    const clean = (overrideToken ?? tokenInput).trim().toUpperCase();
    if (!clean) {
      setTokenError(
        lang === 'fr'
          ? 'Saisissez un code au format KJVPN-USER-XXXX-XXXX.'
          : 'Enter a valid KJVPN-USER-XXXX-XXXX code.'
      );
      return;
    }
    if (onActivateToken) {
      const res = onActivateToken(clean);
      if (!res.ok) {
        setTokenError(res.error || 'Jeton invalide.');
        return;
      }
      setTokenError('');
      setTokenInput('');
      setLoggedOut(false);
      setTab('home');
      setConnState('off');
      pushLog(`Compte chargé : ${res.clientName || clean}`, 'success');
      addToast(
        lang === 'fr'
          ? `Connecté : ${res.clientName || 'Client'}`
          : `Signed in: ${res.clientName || 'Client'}`
      );
      return;
    }
    if (clean.length < 6) {
      setTokenError(
        lang === 'fr'
          ? 'Saisissez un code au format KJVPN-USER-XXXX-XXXX.'
          : 'Enter a valid KJVPN-USER-XXXX-XXXX code.'
      );
      return;
    }
    setTokenError('');
    setLoggedOut(false);
    setTab('home');
    pushLog(`Appareil activé (${clean.slice(0, 11)}…)`, 'success');
    addToast(lang === 'fr' ? 'Appareil activé' : 'Device activated');
  };

  const realClientPlans = meta.subscriptions || [];
  const simulatedPlans: KjvpnPreviewSubscription[] = [
    {
      id: 'sim_mtn',
      planNom: 'Pass MTN Flash 700 Mo',
      serviceNom: 'MTN Payload',
      protocole: 'payload',
      quotaUsedGo: 180 / 1024,
      quotaTotalGo: 700 / 1024,
      unlimited: false,
      expirationLabel: 'Demain',
      daysLeft: 1,
      planDurationDays: 1,
    },
    {
      id: 'sim_orange',
      planNom: 'VLESS Orange 10 Go',
      serviceNom: 'VLESS PROXY',
      protocole: 'vless',
      quotaUsedGo: 2.4,
      quotaTotalGo: 10,
      unlimited: false,
      expirationLabel: '30 jours',
      daysLeft: 30,
      planDurationDays: 30,
    },
  ];
  const clientPlans =
    realClientPlans.length > 0
      ? realClientPlans
      : simulateMultiPlans
        ? simulatedPlans
        : [];
  const activePlan =
    clientPlans.find((p) => p.id === selectedPlanId) || clientPlans[0] || null;

  const effectiveQuotaUsedGo = activePlan ? activePlan.quotaUsedGo : meta.quotaUsedGo;
  const effectiveQuotaTotalGo = activePlan ? activePlan.quotaTotalGo : meta.quotaTotalGo;
  const effectiveUnlimited = activePlan ? Boolean(activePlan.unlimited) : Boolean(meta.unlimited);
  const effectiveServiceName = activePlan
    ? activePlan.serviceNom || activePlan.planNom
    : meta.serviceName;
  const effectiveServiceProtocol = activePlan ? activePlan.protocole : meta.serviceProtocol;
  const effectiveExpirationLabel = activePlan
    ? activePlan.expirationLabel
    : meta.expirationLabel;
  const effectiveDaysLeft = activePlan ? activePlan.daysLeft : meta.daysLeft;
  const effectivePlanDurationDays = activePlan
    ? activePlan.planDurationDays
    : meta.planDurationDays;

  const handleSelectPlan = (plan: KjvpnPreviewSubscription) => {
    if (plan.id === activePlan?.id) return;
    setSelectedPlanId(plan.id);
    pushLog(`Forfait sélectionné : ${plan.planNom}`, 'info');
    if (connState === 'on') {
      setConnState('connecting');
      if (connectTimerRef.current) window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = window.setTimeout(() => {
        setConnState('on');
        pushLog(`Connecté sur ${plan.planNom}`, 'success');
        addToast(`${lang === 'fr' ? 'Basculé vers' : 'Switched to'} ${plan.planNom}`);
      }, 520);
    } else {
      addToast(`${lang === 'fr' ? 'Forfait actif :' : 'Active plan:'} ${plan.planNom}`);
    }
  };

  const quotaRemaining = Math.max(0, effectiveQuotaTotalGo - effectiveQuotaUsedGo);
  const quotaPct = effectiveQuotaTotalGo > 0
    ? Math.min(100, Math.round((effectiveQuotaUsedGo / effectiveQuotaTotalGo) * 100))
    : 0;
  const elapsedPct = effectivePlanDurationDays > 0
    ? Math.min(100, Math.max(0, Math.round(((effectivePlanDurationDays - effectiveDaysLeft) / effectivePlanDurationDays) * 100)))
    : 9;
  const ringCircumference = 2 * Math.PI * 29;
  const ringOffset = ringCircumference * (1 - quotaPct / 100);
  const maxHistoryMb = Math.max(...HISTORY_DAYS.map((d) => d.mb), 1);

  // Client-safe server list: only friendly name + protocol badge + ping (no raw IP, SNI, WS host, passwords, payloads, or VLESS links)
  const serverChoices = useMemo(() => {
    const getProtocolBadge = (s: KjvpnServer): { label: string; cls: string } => {
      const kind = s.kind || (s.protocole === 'udp' || s.protocole === 'payload' || s.protocole === 'ssh' ? s.protocole : 'vless');
      if (kind === 'udp') return { label: 'UDP', cls: 'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/25' };
      if (kind === 'payload') return { label: 'Payload', cls: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25' };
      if (kind === 'ssh') return { label: 'SSH', cls: 'text-[#C084FC] bg-[#C084FC]/10 border-[#C084FC]/25' };
      return { label: 'VLESS', cls: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/25' };
    };
    if (meta.servers && meta.servers.length > 0) {
      return meta.servers
        .filter((s) => s.enLigne)
        .map((s) => ({
          id: s.id,
          name: s.nom,
          loadLabel: `Charge ${s.chargePct} %`,
          ping: Math.max(24, Math.min(165, 32 + s.chargePct * 2)),
          badge: getProtocolBadge(s),
        }));
    }
    if (profiles.length > 0) {
      return profiles.map((p, idx) => ({
        id: p.id,
        name: p.name,
        loadLabel: 'Disponible',
        ping: 42 + idx * 18,
        badge: { label: 'VLESS', cls: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/25' },
      }));
    }
    return [
      { id: 'auto_eu1', name: 'Europe - Rapide 01', loadLabel: 'Charge 22 %', ping: 48, badge: { label: 'VLESS', cls: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/25' } },
      { id: 'auto_eu2', name: 'Europe - UDP ZiVPN', loadLabel: 'Charge 29 %', ping: 56, badge: { label: 'UDP', cls: 'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/25' } },
    ];
  }, [meta.servers, profiles]);

  // Client-safe active services list (no technical domain/port/protocol)
  const serviceChoices = useMemo(() => {
    if (meta.services && meta.services.length > 0) {
      return meta.services.filter((s) => s.actif).map((s) => ({
        id: s.id,
        nom: s.nom,
        categorie: s.categorie,
      }));
    }
    return [
      { id: 's1', nom: 'Navigation & Réseaux sociaux', categorie: 'Général' },
      { id: 's2', nom: 'Streaming HD', categorie: 'Médias' },
      { id: 's3', nom: 'Appels & VoIP', categorie: 'Communication' },
    ];
  }, [meta.services]);

  const t = {
    hello: lang === 'fr' ? 'Bonjour' : 'Hello',
    servicesTitle: lang === 'fr' ? 'Services KJVPN' : 'KJVPN Services',
    servicesSub: lang === 'fr' ? 'Streaming, médias et services inclus.' : 'Streaming, media and included services.',
    activityLog: lang === 'fr' ? 'Journal d’activité' : 'Activity log',
    inactive: lang === 'fr' ? 'Protection inactive' : 'Protection inactive',
    connecting: lang === 'fr' ? 'Connexion en cours…' : 'Connecting…',
    active: lang === 'fr' ? 'Protection active' : 'Protection active',
    tapShield: lang === 'fr' ? 'Touchez le bouton pour vous connecter' : 'Tap the button to connect',
    connect: lang === 'fr' ? 'Se connecter' : 'Connect',
    disconnect: lang === 'fr' ? 'Se déconnecter' : 'Disconnect',
    autoMode: lang === 'fr' ? 'Mode automatique' : 'Automatic mode',
    serversUpToDate: lang === 'fr' ? 'Serveurs à jour' : 'Servers up to date',
    planQuota: lang === 'fr' ? 'Quota du forfait' : 'Plan quota',
    renew: lang === 'fr' ? 'Se réabonner' : 'Renew',
    remaining: lang === 'fr' ? 'restant' : 'remaining',
    usedLabel: lang === 'fr' ? 'utilisé' : 'used',
    used: lang === 'fr' ? 'Utilisé' : 'Used',
    total: lang === 'fr' ? 'Total' : 'Total',
    expiresOn: lang === 'fr' ? 'Expire le' : 'Expires on',
    mySub: lang === 'fr' ? 'Mon abonnement' : 'My subscription',
    refresh: lang === 'fr' ? 'Actualiser' : 'Refresh',
    elapsedTime: lang === 'fr' ? 'Temps écoulé' : 'Elapsed time',
    daysLeft: lang === 'fr' ? 'Jours restants' : 'Days remaining',
    planDuration: lang === 'fr' ? 'Durée du forfait' : 'Plan duration',
    createdBy: lang === 'fr' ? 'Compte créé par' : 'Created by',
    myDevice: lang === 'fr' ? 'Mon appareil' : 'My device',
    community: lang === 'fr' ? 'Communauté' : 'Community',
    join: lang === 'fr' ? 'Rejoindre' : 'Join',
    navHome: lang === 'fr' ? 'Accueil' : 'Home',
    navHistory: lang === 'fr' ? 'Historique' : 'History',
    navMedia: lang === 'fr' ? 'Médias' : 'Media',
    navProfile: lang === 'fr' ? 'Profil' : 'Profile',
    historySub: lang === 'fr' ? 'Votre consommation des 30 derniers jours' : 'Your usage over the last 30 days',
    logout: lang === 'fr' ? 'Déconnexion' : 'Sign out',
    managedNote:
      lang === 'fr'
        ? 'Configuration gérée automatiquement par votre revendeur.'
        : 'Configuration managed automatically by your reseller.',
  };

  const statusTime = nowHm();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Interactive Android Phone Frame (Unified Panel Obsidian & Emerald Design) */}
      <div className="lg:col-span-6 flex justify-center">
        <div className="w-full max-w-[376px] rounded-[42px] bg-[#070A0F] p-3 border border-[#1E293B] shadow-[0_32px_80px_-24px_rgba(0,0,0,0.85)]">
          <div className="w-full h-[744px] rounded-[32px] bg-[#0B0F14] overflow-hidden flex flex-col border border-[#1E293B] relative font-sans">
            {/* Android Status Bar */}
            <div className="relative z-20 h-9 px-5 flex items-center justify-between text-[11px] font-medium text-[#94A3B8] shrink-0 select-none bg-[#0D1219] border-b border-[#1E293B]/60">
              <div className="flex items-center gap-1.5">
                <span className="tabular-nums font-semibold text-[#E2E8F0]">{statusTime}</span>
              </div>
              <span className="w-3 h-3 rounded-full bg-[#05080C] border border-[#1E293B]" aria-hidden="true" />
              <div className="flex items-center gap-1.5 tabular-nums">
                {connState === 'on' && <KeyRound className="w-3 h-3 text-[#10B981]" />}
                <Signal className="w-3 h-3" />
                <Wifi className="w-3 h-3" />
                <Battery className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Simulated Android Foreground Notification Shade */}
            {showNotif && (
              <div className="relative z-30 mx-3 mt-2 rounded-xl bg-[#121821] border border-[#334155] p-3.5 shadow-2xl space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                  <span className="font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-[#10B981] text-[#04130E] font-extrabold text-[10px] flex items-center justify-center">
                      K
                    </span>
                    KJVPN
                  </span>
                  <span className="tabular-nums font-mono">
                    {connState === 'on' ? formatTimer(elapsed) : 'En veille'}
                  </span>
                </div>
                <p className="text-xs text-[#CBD5E1]">
                  {connState === 'on'
                    ? `Connecté · ${autoMode ? 'Mode automatique' : selectedServerName}`
                    : 'Protection arrêtée · Touchez Se connecter'}
                </p>
                <div className="flex items-center justify-end gap-3 pt-1">
                  {connState === 'on' && (
                    <button
                      type="button"
                      onClick={() => {
                        setConnState('off');
                        setShowNotif(false);
                        pushLog('Connexion coupée depuis la notification', 'warn');
                      }}
                      className="text-xs font-semibold text-[#10B981]"
                    >
                      {t.disconnect}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNotif(false)}
                    className="text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            )}

            {/* Toast feedback */}
            {toastMsg && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-lg bg-[#121821] border border-[#10B981]/50 text-[11px] font-medium text-[#F1F5F9] shadow-lg whitespace-nowrap">
                {toastMsg}
              </div>
            )}

            {/* Main Screen Content OR Animated Splash / Token Activation Login Screen */}
            {showSplash ? (
              <div className="relative z-20 flex-1 flex flex-col items-center justify-between py-10 px-6 bg-gradient-to-b from-[#07161B] via-[#0B0F14] to-[#061318] overflow-hidden">
                {/* Ambient breathing emerald/cyan aurora glows */}
                <div className="absolute -top-16 -left-16 w-64 h-64 rounded-full bg-[#10B981]/25 blur-3xl animate-pulse pointer-events-none" />
                <div className="absolute -bottom-20 -right-14 w-64 h-64 rounded-full bg-[#22D3EE]/20 blur-3xl animate-pulse [animation-duration:3.4s] pointer-events-none" />

                {/* Visible geometric diamond/ring mesh + sweeping scan line */}
                <svg className="absolute inset-0 w-full h-full opacity-55 pointer-events-none" aria-hidden="true">
                  <defs>
                    <pattern id="kjPattern" width="44" height="44" patternUnits="userSpaceOnUse">
                      <circle cx="22" cy="22" r="1.8" fill="#34D399" fillOpacity="0.65" />
                      <circle cx="22" cy="22" r="10" fill="none" stroke="#10B981" strokeWidth="0.9" opacity="0.45" />
                      <path d="M0 0 L7 7 M44 0 L37 7 M0 44 L7 37 M44 44 L37 37" stroke="#22D3EE" strokeWidth="0.8" opacity="0.32" />
                    </pattern>
                    <linearGradient id="kjScan" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34D399" stopOpacity="0" />
                      <stop offset="50%" stopColor="#34D399" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#kjPattern)" />
                  <rect x="0" y="-120" width="100%" height="120" fill="url(#kjScan)">
                    <animate attributeName="y" values="-120;760" dur="3.6s" repeatCount="indefinite" />
                  </rect>
                </svg>

                {/* Expanding sonar pulse rings behind center dial */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="w-44 h-44 rounded-full border border-[#34D399]/35 animate-ping [animation-duration:2.6s]" />
                  <span className="absolute w-36 h-36 rounded-full border border-[#22D3EE]/30 animate-ping [animation-duration:2.6s] [animation-delay:0.9s]" />
                </div>

                <div />

                {/* Radial dial + dual counter-rotating arcs */}
                <div className="relative flex flex-col items-center gap-6 z-10">
                  <div className="relative w-48 h-48 flex items-center justify-center">
                    <svg viewBox="0 0 180 180" className="w-full h-full">
                      {Array.from({ length: 48 }).map((_, i) => {
                        const a = (i * 7.5 * Math.PI) / 180;
                        const major = i % 4 === 0;
                        const r1 = major ? 67 : 72;
                        const r2 = 84;
                        return (
                          <line
                            key={i}
                            x1={90 + r1 * Math.cos(a)}
                            y1={90 + r1 * Math.sin(a)}
                            x2={90 + r2 * Math.cos(a)}
                            y2={90 + r2 * Math.sin(a)}
                            stroke={major ? '#34D399' : '#22D3EE'}
                            strokeWidth={major ? '1.9' : '1'}
                            strokeOpacity={major ? '0.8' : '0.35'}
                            strokeLinecap="round"
                          />
                        );
                      })}
                      <circle cx="90" cy="90" r="57" fill="none" stroke="#1E293B" strokeWidth="1.5" />
                      {/* Counter-rotating dashed cyan ring */}
                      <circle
                        cx="90"
                        cy="90"
                        r="49"
                        fill="none"
                        stroke="#22D3EE"
                        strokeWidth="1.4"
                        strokeDasharray="6 10"
                        strokeOpacity="0.65"
                        className="origin-center animate-spin [animation-duration:6s] [animation-direction:reverse]"
                      />
                      {/* Primary sweeping emerald arc */}
                      <g className="origin-center animate-spin [animation-duration:2.2s]">
                        <path
                          d="M 90 33 A 57 57 0 0 1 141 116"
                          fill="none"
                          stroke="#34D399"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                        />
                        <circle cx="141" cy="116" r="7" fill="#34D399" fillOpacity="0.4" />
                        <circle cx="141" cy="116" r="3.2" fill="#F1F5F9" />
                      </g>
                    </svg>
                    <div className="absolute w-20 h-20 rounded-2xl overflow-hidden shadow-2xl shadow-[#10B981]/50 border-2 border-[#34D399]/70 animate-pulse [animation-duration:1.8s]">
                      <img
                        src={activeIconSrc}
                        alt="KJVPN"
                        className={`w-full h-full object-cover ${selectedIcon === 'minimal' ? 'scale-[1.12]' : ''}`}
                      />
                    </div>
                  </div>

                  <p className="text-xl font-bold tracking-[0.35em] text-[#F1F5F9] pl-2">
                    KJVPN
                  </p>

                  <div className="w-48 space-y-3 text-center">
                    <div className="h-[3px] w-full rounded-full bg-[#1E293B] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#059669] to-[#34D399] transition-all duration-100"
                        style={{ width: `${Math.max(5, splashProgress)}%` }}
                      />
                    </div>
                    <p className="text-xs text-[#94A3B8]">
                      {splashProgress < 35
                        ? 'Initialisation…'
                        : splashProgress < 72
                          ? 'Vérification de l’appareil…'
                          : 'Sécurisation de la connexion…'}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#121821]/90 border border-[#1E293B]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                  <span className="text-[10px] font-medium tracking-[0.18em] text-[#94A3B8]">
                    KJVPN · v1.0
                  </span>
                </div>
              </div>
            ) : loggedOut ? (
              <div className="relative z-10 flex-1 flex flex-col justify-between px-5 py-6 overflow-y-auto">
                <KjvpnAnimatedBackdrop />

                <div className="relative z-10 space-y-4">
                  {/* Top Bar */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg overflow-hidden border border-[#34D399]/50 shadow-sm shadow-[#10B981]/30">
                        <img
                          src={activeIconSrc}
                          alt="KJVPN"
                          className={`w-full h-full object-cover ${selectedIcon === 'minimal' ? 'scale-[1.12]' : ''}`}
                        />
                      </span>
                      <span className="text-xs font-bold tracking-[0.22em] text-[#F1F5F9]">KJVPN</span>
                    </div>
                    <button
                      type="button"
                      onClick={replaySplash}
                      className="text-[11px] font-medium text-[#34D399] hover:text-[#6EE7B7] cursor-pointer"
                    >
                      {lang === 'fr' ? 'Voir l’intro' : 'Play intro'}
                    </button>
                  </div>

                  {/* Badge + Heading */}
                  <div className="space-y-2.5 pt-1">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-[#34D399]/60 shadow-xl shadow-[#10B981]/30 animate-pulse [animation-duration:2.4s]">
                      <img
                        src={activeIconSrc}
                        alt="KJVPN"
                        className={`w-full h-full object-cover ${selectedIcon === 'minimal' ? 'scale-[1.12]' : ''}`}
                      />
                    </div>
                    <h2 className="text-2xl font-extrabold tracking-tight text-[#F1F5F9]">
                      {lang === 'fr' ? 'Activez votre accès' : 'Activate access'}
                    </h2>
                    <p className="text-xs text-[#94A3B8] leading-relaxed">
                      {lang === 'fr'
                        ? 'Collez le jeton reçu de votre revendeur pour commencer.'
                        : 'Paste the token received from your reseller to begin.'}
                    </p>
                  </div>

                  {/* Token input + Gradient Button */}
                  <div className="space-y-2.5">
                    <input
                      value={tokenInput}
                      onChange={(e) => {
                        setTokenInput(e.target.value);
                        if (tokenError) setTokenError('');
                      }}
                      placeholder="KJVPN-USER-XXXX-XXXX"
                      className="w-full min-h-[46px] rounded-xl bg-[#0B0F14]/90 border border-[#10B981]/50 px-3.5 text-sm font-mono text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#34D399]"
                    />
                    {tokenError && <p className="text-[11px] text-[#FCA5A5]">{tokenError}</p>}
                    <button
                      type="button"
                      onClick={() => handleActivateToken()}
                      className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#34D399] via-[#10B981] to-[#059669] text-[#04130E] text-sm font-bold transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-[#10B981]/20"
                    >
                      {lang === 'fr' ? 'Activer' : 'Activate'}
                    </button>
                    {panelTokens && panelTokens.find((p) => !p.blocked) && (
                      <button
                        type="button"
                        onClick={() => {
                          const first = panelTokens.find((p) => !p.blocked);
                          if (first) {
                            setTokenInput(first.token);
                            setTokenError('');
                          }
                        }}
                        className="w-full text-[11px] font-medium text-[#34D399] hover:text-[#6EE7B7] py-1 cursor-pointer"
                      >
                        {lang === 'fr'
                          ? `Utiliser le jeton de ${panelTokens.find((p) => !p.blocked)?.clientName}`
                          : `Use token for ${panelTokens.find((p) => !p.blocked)?.clientName}`}
                      </button>
                    )}
                  </div>

                  {/* 3-step How It Works */}
                  <div className="space-y-2.5 pt-2">
                    <p className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#94A3B8]">
                      {lang === 'fr' ? 'COMMENT ÇA MARCHE' : 'HOW IT WORKS'}
                    </p>
                    {(lang === 'fr'
                      ? [
                          'Copiez l’identifiant de votre appareil ci-dessous',
                          'Envoyez-le à votre revendeur',
                          'Collez le jeton reçu, puis touchez Activer',
                        ]
                      : [
                          'Copy your device ID below',
                          'Send it to your reseller',
                          'Paste your token and tap Activate',
                        ]
                    ).map((step, i) => (
                      <div key={i} className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-full bg-[#10B981]/10 border border-[#10B981]/45 text-[#34D399] text-[11px] font-bold flex items-center justify-center shrink-0">
                          {i + 1}
                        </span>
                        <span className="text-xs text-[#CBD5E1] leading-snug">{step}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom Unique Device ID Card */}
                <div className="relative z-10 mt-4 rounded-2xl bg-[#121821]/95 border border-[#10B981]/35 px-4 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[9px] font-semibold tracking-[0.14em] uppercase text-[#94A3B8]">
                      {lang === 'fr' ? 'IDENTIFIANT DE VOTRE APPAREIL' : 'YOUR DEVICE ID'}
                    </span>
                    <span className="block font-mono text-xs font-bold text-[#F1F5F9] tracking-wide truncate mt-0.5">
                      {meta?.deviceId || 'KJV-8F4A-91C2-7E0B'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const idVal = meta?.deviceId || 'KJV-8F4A-91C2-7E0B';
                      navigator.clipboard?.writeText(idVal).catch(() => {});
                      addToast(lang === 'fr' ? 'Identifiant copié' : 'Device ID copied');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#10B981]/50 text-[#34D399] text-[11px] font-semibold hover:bg-[#10B981]/15 transition-colors shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    {lang === 'fr' ? 'Copier' : 'Copy'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
                <KjvpnAnimatedBackdrop reduced={reducedMotion} />
                <div className="relative z-10 flex-1 overflow-y-auto px-4 pt-3 pb-24 space-y-4">
                  {/* =================== TAB 1: ACCUEIL =================== */}
                  {tab === 'home' && (
                    <>
                      {/* Header Bar — matches Panel Sidebar Brand */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-lg overflow-hidden border border-[#34D399]/50 shrink-0">
                            <img src={activeIconSrc} alt="KJVPN" className={`w-full h-full object-cover ${selectedIcon === 'minimal' ? 'scale-[1.12]' : ''}`} />
                          </span>
                          <span className="text-base font-extrabold tracking-tight text-[#F1F5F9]">
                            KJVPN
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSheet('notifications');
                              setUnreadAlerts(0);
                            }}
                            aria-label="Notifications"
                            className="relative w-9 h-9 rounded-lg bg-[#121821]/75 backdrop-blur-sm border border-[#1E293B] flex items-center justify-center text-[#CBD5E1] hover:border-[#334155] transition-colors"
                          >
                            <Bell className="w-4 h-4" />
                            {unreadAlerts > 0 && alertsEnabled && (
                              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#10B981] text-[#04130E] text-[10px] font-bold flex items-center justify-center tabular-nums">
                                {unreadAlerts}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('profile')}
                            aria-label="Paramètres"
                            className="w-9 h-9 rounded-lg bg-[#121821]/75 backdrop-blur-sm border border-[#1E293B] flex items-center justify-center text-[#CBD5E1] hover:border-[#334155] transition-colors"
                          >
                            <Settings className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Greeting */}
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-[#10B981]/12 border border-[#10B981]/30 flex items-center justify-center text-[#10B981] font-bold text-base shrink-0">
                          {meta.clientName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#64748B]">{t.hello}</div>
                          <div className="text-lg font-bold text-[#F1F5F9] truncate leading-tight">
                            {meta.clientName}
                          </div>
                        </div>
                      </div>

                      {/* Services KJVPN Banner */}
                      <button
                        type="button"
                        onClick={() => setTab('media')}
                        className="w-full text-left rounded-xl p-3.5 bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#10B981]/50 flex items-center gap-3 transition-colors"
                      >
                        <span className="w-10 h-10 rounded-lg bg-[#10B981]/12 border border-[#10B981]/25 flex items-center justify-center text-[#10B981] shrink-0">
                          <Clapperboard className="w-5 h-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#F1F5F9] truncate">
                            {t.servicesTitle}
                          </p>
                          <p className="text-[11px] text-[#94A3B8] leading-snug">
                            {t.servicesSub}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
                      </button>

                      {/* Activity Log Button */}
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={() => setSheet('activity')}
                          className="min-h-[32px] px-3.5 rounded-lg bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Activity className="w-3.5 h-3.5 text-[#10B981]" />
                          <span>{t.activityLog}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                        </button>
                      </div>

                      {/* Central Dotted-Ring Power Button (Obsidian & Emerald) */}
                      <div className="flex flex-col items-center py-1">
                        <button
                          type="button"
                          onClick={toggleConnection}
                          aria-label={connState === 'on' ? t.disconnect : t.connect}
                          className="relative w-48 h-48 flex items-center justify-center active:scale-[0.97] transition-transform focus-visible:outline-none"
                        >
                          <svg
                            viewBox="0 0 200 200"
                            className={`absolute inset-0 w-full h-full ${
                              connState === 'connecting' && !reducedMotion ? 'animate-spin' : ''
                            }`}
                            aria-hidden="true"
                          >
                            {DOTS.map((pt, i) => (
                              <circle
                                key={i}
                                cx={pt.x}
                                cy={pt.y}
                                r={i % 4 === 0 ? 2 : 1.4}
                                fill={
                                  connState === 'on'
                                    ? '#10B981'
                                    : connState === 'connecting'
                                      ? '#34D399'
                                      : '#334155'
                                }
                                opacity={connState === 'off' ? 0.85 : 0.45 + ((i % 8) / 8) * 0.55}
                              />
                            ))}
                          </svg>

                          <div
                            className={`w-32 h-32 rounded-full border flex flex-col items-center justify-center gap-1.5 transition-all duration-200 ${
                              connState === 'on'
                                ? 'bg-[#10B981]/12 border-[#10B981] text-[#10B981] shadow-[0_0_40px_-10px_rgba(16,185,129,0.5)]'
                                : connState === 'connecting'
                                  ? 'bg-[#121821]/72 backdrop-blur-sm border-[#10B981]/60 text-[#34D399]'
                                  : 'bg-[#121821]/72 backdrop-blur-sm border-[#1E293B] text-[#CBD5E1] hover:border-[#10B981]/50'
                            }`}
                          >
                            <Power className="w-10 h-10" strokeWidth={2} />
                            {connState === 'on' && (
                              <span className="text-[11px] font-mono tabular-nums font-semibold text-[#10B981]">
                                {formatTimer(elapsed)}
                              </span>
                            )}
                          </div>
                        </button>

                        <h3 className="mt-1 text-lg font-bold text-[#F1F5F9] tracking-tight text-center">
                          {connState === 'on'
                            ? t.active
                            : connState === 'connecting'
                              ? t.connecting
                              : t.inactive}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#94A3B8] text-center">
                          {connState === 'on' ? (
                            <span className="font-mono tabular-nums text-[#10B981]">
                              ↓ 14,2 Mb/s · ↑ 2,8 Mb/s
                            </span>
                          ) : (
                            t.tapShield
                          )}
                        </p>
                      </div>

                      {/* Primary Connect Button */}
                      <button
                        type="button"
                        onClick={toggleConnection}
                        className={`w-full min-h-[44px] rounded-lg text-sm font-semibold transition-colors active:scale-[0.99] ${
                          connState === 'on'
                            ? 'bg-[#DC2626]/12 border border-[#DC2626]/50 text-[#FCA5A5] hover:bg-[#DC2626]/20'
                            : 'bg-[#10B981] hover:bg-[#059669] text-[#04130E]'
                        }`}
                      >
                        {connState === 'on'
                          ? t.disconnect
                          : connState === 'connecting'
                            ? t.connecting
                            : t.connect}
                      </button>

                      {/* Mode automatique & Refresh row */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSheet('servers')}
                          className="min-h-[38px] px-3 rounded-lg bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#10B981]/50 text-xs font-medium text-[#F1F5F9] inline-flex items-center justify-center gap-1.5 truncate transition-colors"
                        >
                          <Zap className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                          <span className="truncate">
                            {autoMode ? t.autoMode : selectedServerName}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSyncServers}
                          className="min-h-[38px] px-3 rounded-lg bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] inline-flex items-center justify-center gap-1.5 truncate transition-colors"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 text-[#10B981] shrink-0 ${syncingServers ? 'animate-spin' : ''}`} />
                          <span className="truncate">{lastSyncLabel}</span>
                        </button>
                      </div>

                      {/* Animated Multi-Plan Selector (allows switching e.g. Pass MTN Flash 700 Mo vs VLESS Orange) */}
                      <section className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#CBD5E1]">
                            {lang === 'fr' ? 'Choisir mon forfait' : 'Choose my plan'}
                          </span>
                          {realClientPlans.length === 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSimulateMultiPlans((v) => !v);
                                setSelectedPlanId('');
                              }}
                              className="text-[10px] font-semibold text-[#10B981] hover:text-[#34D399] transition-colors"
                            >
                              {simulateMultiPlans
                                ? (lang === 'fr' ? 'Masquer l’exemple' : 'Hide example')
                                : (lang === 'fr' ? 'Tester l’animation' : 'Try animation')}
                            </button>
                          ) : (
                            <span className="text-[10px] font-mono text-[#64748B]">
                              {clientPlans.length} actif{clientPlans.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                        {clientPlans.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-[#1E293B] bg-[#0D1219]/60 px-3 py-3 text-[11px] text-[#64748B] leading-relaxed">
                            {lang === 'fr'
                              ? 'Aucun forfait attribué à ce client. Cliquez sur « Tester l’animation » ci-dessus pour voir le basculement entre forfaits.'
                              : 'No plan assigned to this client yet. Tap “Try animation” above to preview plan switching.'}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {clientPlans.map((plan) => {
                              const isSelected = plan.id === activePlan?.id;
                              const rem = Math.max(0, plan.quotaTotalGo - plan.quotaUsedGo);
                              const badgeLabel =
                                plan.protocole === 'payload'
                                  ? 'Payload'
                                  : plan.protocole === 'udp'
                                    ? 'UDP'
                                    : plan.protocole === 'ssh'
                                      ? 'SSH'
                                      : 'VLESS';
                              const badgeCls =
                                plan.protocole === 'payload'
                                  ? 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30'
                                  : plan.protocole === 'udp'
                                    ? 'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/30'
                                    : plan.protocole === 'ssh'
                                      ? 'text-[#C084FC] bg-[#C084FC]/10 border-[#C084FC]/30'
                                      : 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30';
                              return (
                                <button
                                  key={plan.id}
                                  type="button"
                                  onClick={() => handleSelectPlan(plan)}
                                  className={`w-full text-left rounded-lg px-3 py-2.5 border flex items-center justify-between gap-2 transition-all duration-300 ease-out active:scale-[0.98] ${
                                    isSelected
                                      ? 'bg-[#10B981]/12 border-[#10B981]/60 shadow-[0_0_16px_-4px_rgba(16,185,129,0.45)]'
                                      : 'bg-[#0D1219]/80 border-[#1E293B] hover:border-[#334155]'
                                  }`}
                                >
                                  <div className="min-w-0 flex items-center gap-2.5">
                                    <span
                                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-all duration-300 ${
                                        isSelected
                                          ? 'bg-[#10B981] border-[#10B981] scale-105'
                                          : 'border-[#475569] bg-transparent'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-2.5 h-2.5 text-[#04130E]" strokeWidth={3} />}
                                    </span>
                                    <div className="min-w-0">
                                      <div className={`text-xs font-semibold truncate transition-colors ${isSelected ? 'text-[#F1F5F9]' : 'text-[#CBD5E1]'}`}>
                                        {plan.planNom}
                                      </div>
                                      <div className="text-[10px] text-[#94A3B8] tabular-nums">
                                        {plan.unlimited
                                          ? (lang === 'fr' ? 'Illimité' : 'Unlimited')
                                          : `${formatDataSmart(rem)} restants`}{' '}
                                        · {plan.daysLeft} j
                                      </div>
                                    </div>
                                  </div>
                                  <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${badgeCls}`}>
                                    {badgeLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      {/* Quota Card */}
                      <section className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-4 space-y-4 transition-all duration-300">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#94A3B8]">{t.planQuota}</span>
                          <button
                            type="button"
                            onClick={() => setSheet('renew')}
                            className="min-h-[30px] px-2.5 rounded-lg border border-[#10B981]/45 bg-[#10B981]/10 text-[11px] font-semibold text-[#10B981] hover:bg-[#10B981]/18 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            {t.renew}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-2xl font-bold text-[#F1F5F9] tabular-nums tracking-tight leading-none transition-all duration-300">
                              {effectiveUnlimited
                                ? lang === 'fr'
                                  ? 'Illimité'
                                  : 'Unlimited'
                                : formatDataSmart(quotaRemaining)}
                            </div>
                            <div className="text-xs text-[#10B981] mt-1">
                              {effectiveUnlimited
                                ? effectiveServiceName || (lang === 'fr' ? 'Accès illimité' : 'Unlimited access')
                                : t.remaining}
                            </div>
                          </div>

                          <div className="relative w-18 h-18 flex items-center justify-center shrink-0">
                            <svg viewBox="0 0 72 72" className="w-18 h-18 -rotate-90" aria-hidden="true">
                              <circle
                                cx="36"
                                cy="36"
                                r="29"
                                fill="none"
                                stroke="#1E293B"
                                strokeWidth="5.5"
                              />
                              <circle
                                cx="36"
                                cy="36"
                                r="29"
                                fill="none"
                                stroke="#10B981"
                                strokeWidth="5.5"
                                strokeLinecap="round"
                                strokeDasharray={ringCircumference}
                                strokeDashoffset={effectiveUnlimited ? 0 : ringOffset}
                                className="transition-all duration-500 ease-out"
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-[11px] font-bold text-[#F1F5F9] tabular-nums">
                                {effectiveUnlimited ? '∞' : `${quotaPct} %`}
                              </span>
                              <span className="text-[9px] text-[#64748B]">
                                {effectiveUnlimited ? (lang === 'fr' ? 'libre' : 'open') : t.usedLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="h-1.5 rounded-full bg-[#1E293B] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#10B981] transition-all duration-500 ease-out"
                            style={{ width: `${effectiveUnlimited ? 100 : quotaPct}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#1E293B] text-left">
                          <div className="pt-2">
                            <div className="text-xs font-semibold text-[#F1F5F9] tabular-nums">
                              {formatDataSmart(effectiveQuotaUsedGo)}
                            </div>
                            <div className="text-[10px] text-[#64748B]">{t.used}</div>
                          </div>
                          <div className="pt-2">
                            <div className="text-xs font-semibold text-[#F1F5F9] tabular-nums">
                              {effectiveUnlimited ? '∞' : formatDataSmart(effectiveQuotaTotalGo)}
                            </div>
                            <div className="text-[10px] text-[#64748B]">{t.total}</div>
                          </div>
                          <div className="pt-2">
                            <div className="text-xs font-semibold text-[#F1F5F9] tabular-nums truncate">
                              {effectiveExpirationLabel}
                            </div>
                            <div className="text-[10px] text-[#64748B]">{t.expiresOn}</div>
                          </div>
                        </div>
                      </section>

                      {/* Mon abonnement Card */}
                      <section className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#94A3B8]">{t.mySub}</span>
                          <button
                            type="button"
                            onClick={handleSyncServers}
                            className="text-[11px] font-medium text-[#10B981] inline-flex items-center gap-1 hover:text-[#34D399]"
                          >
                            {t.refresh}
                            <RefreshCw className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="rounded-lg bg-[#0D1219] border border-[#1E293B] p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#F1F5F9]">{meta.clientName}</span>
                            <span className="text-[11px] font-semibold text-[#10B981]">Actif</span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#94A3B8]">{t.elapsedTime}</span>
                              <span className="font-mono font-medium text-[#CBD5E1] tabular-nums">{elapsedPct} %</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[#1E293B] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#10B981]"
                                style={{ width: `${elapsedPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="divide-y divide-[#1E293B] text-[11px] pt-1">
                            {effectiveServiceName && (
                              <div className="py-1.5 flex items-center justify-between gap-2">
                                <span className="text-[#94A3B8]">
                                  {lang === 'fr' ? 'Service inclus' : 'Included service'}
                                </span>
                                <span className="font-semibold text-[#10B981] truncate text-right">
                                  {effectiveServiceName}
                                  {effectiveServiceProtocol === 'udp' ? ' · ZiVPN' : ' · KJVPN'}
                                </span>
                              </div>
                            )}
                            <div className="py-1.5 flex items-center justify-between">
                              <span className="text-[#94A3B8]">{t.daysLeft}</span>
                              <span className="font-semibold text-[#10B981] tabular-nums">
                                {effectiveDaysLeft} jours
                              </span>
                            </div>
                            <div className="py-1.5 flex items-center justify-between">
                              <span className="text-[#94A3B8]">{t.planDuration}</span>
                              <span className="font-medium text-[#E2E8F0] tabular-nums">
                                {effectivePlanDurationDays} jours
                              </span>
                            </div>
                            <div className="py-1.5 flex items-center justify-between">
                              <span className="text-[#94A3B8]">{t.createdBy}</span>
                              <span className="font-medium text-[#E2E8F0]">{meta.resellerName}</span>
                            </div>
                            <div className="pt-1.5 flex items-center justify-between gap-2">
                              <span className="text-[#94A3B8] shrink-0">{t.myDevice}</span>
                              <button
                                type="button"
                                onClick={handleCopyDevice}
                                className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#CBD5E1] hover:text-[#10B981] truncate"
                              >
                                <span className="truncate">{meta.deviceId}</span>
                                {copiedDevice ? (
                                  <Check className="w-3 h-3 text-[#10B981] shrink-0" />
                                ) : (
                                  <Copy className="w-3 h-3 shrink-0" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </section>

                      {/* Community Cards */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => addToast('Ouverture du groupe Telegram…')}
                          className="text-left rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#334155] p-3.5 transition-colors"
                        >
                          <div className="text-[10px] text-[#64748B]">{t.community}</div>
                          <div className="text-xs font-semibold text-[#F1F5F9] mt-0.5">Telegram</div>
                          <div className="text-[11px] font-medium text-[#10B981] mt-1">{t.join}</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => addToast('Ouverture du groupe WhatsApp…')}
                          className="text-left rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#334155] p-3.5 transition-colors"
                        >
                          <div className="text-[10px] text-[#64748B]">{t.community}</div>
                          <div className="text-xs font-semibold text-[#F1F5F9] mt-0.5">WhatsApp</div>
                          <div className="text-[11px] font-medium text-[#10B981] mt-1">{t.join}</div>
                        </button>
                      </div>
                    </>
                  )}

                  {/* =================== TAB 2: HISTORIQUE =================== */}
                  {tab === 'history' && (
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
                          {t.navHistory}
                        </h2>
                        <p className="text-xs text-[#94A3B8] mt-0.5">{t.historySub}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5">
                          <div className="text-[10px] font-medium text-[#94A3B8]">Total 30 jours</div>
                          <div className="text-xl font-bold text-[#F1F5F9] tabular-nums mt-1">
                            {formatGoFr(meta.quotaUsedGo)}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-0.5">consommés</div>
                        </div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5">
                          <div className="text-[10px] font-medium text-[#94A3B8]">Temps connecté</div>
                          <div className="text-xl font-bold text-[#F1F5F9] tabular-nums mt-1">
                            81 h
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-0.5">20 jours actifs</div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {HISTORY_DAYS.map((day) => {
                          const pct = Math.max(4, Math.round((day.mb / maxHistoryMb) * 100));
                          return (
                            <div
                              key={day.date}
                              className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5 space-y-2"
                            >
                              <div className="flex items-center justify-between text-xs font-semibold">
                                <span className="text-[#E2E8F0] font-mono tabular-nums">{day.date}</span>
                                <span className="text-[#F1F5F9] tabular-nums">{day.mb} Mo</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[#1E293B] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#10B981]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="text-[11px] text-[#94A3B8] tabular-nums">
                                {day.duration} connecté
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* =================== TAB 3: MÉDIAS & SERVICES =================== */}
                  {tab === 'media' && (
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
                          {t.servicesTitle}
                        </h2>
                        <p className="text-xs text-[#94A3B8] mt-0.5">{t.servicesSub}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        {MEDIA_CATALOG.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => addToast(`Ouverture : ${item.title}`)}
                            className="text-left rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] hover:border-[#10B981]/50 p-3 space-y-2 transition-colors"
                          >
                            <div className="flex items-center justify-between">
                              <span className="w-8 h-8 rounded-lg bg-[#0D1219] border border-[#1E293B] text-[#10B981] flex items-center justify-center">
                                <Play className="w-3.5 h-3.5" />
                              </span>
                              <span className="text-[10px] font-medium text-[#94A3B8]">
                                {item.tag}
                              </span>
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-[#F1F5F9] leading-snug">
                                {item.title}
                              </div>
                              <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">
                                {item.subtitle}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>

                      {/* Services inclus (gérés depuis le panel uniquement) */}
                      <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] overflow-hidden">
                        <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#F1F5F9]">
                            Services inclus dans votre forfait
                          </span>
                          <span className="text-[10px] text-[#10B981] font-medium">
                            {serviceChoices.length} actifs
                          </span>
                        </div>
                        <div className="divide-y divide-[#1E293B]">
                          {serviceChoices.map((srv) => (
                            <div
                              key={srv.id}
                              className="px-3.5 py-3 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-[#E2E8F0] truncate">
                                  {srv.nom}
                                </p>
                                <p className="text-[10px] text-[#64748B] truncate">
                                  {srv.categorie}
                                </p>
                              </div>
                              <span className="text-[11px] font-medium text-[#10B981] shrink-0">
                                Actif
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="text-[11px] text-[#64748B] text-center px-2">
                        {t.managedNote}
                      </p>
                    </div>
                  )}

                  {/* =================== TAB 4: PROFIL & RÉGLAGES =================== */}
                  {tab === 'profile' && (
                    <div className="space-y-4">
                      {/* Profile Card */}
                      <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-4 flex items-center gap-3.5">
                        <div className="w-11 h-11 rounded-lg bg-[#10B981]/12 border border-[#10B981]/30 flex items-center justify-center text-[#10B981] font-bold text-lg shrink-0">
                          {meta.clientName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-base font-bold text-[#F1F5F9] truncate">
                            {meta.clientName}
                          </div>
                          <div className="text-xs text-[#94A3B8]">
                            Créé par {meta.resellerName}
                          </div>
                          <div className="text-[11px] text-[#64748B] tabular-nums">
                            Expire : {meta.expirationIso}
                          </div>
                        </div>
                      </div>

                      {/* Langue */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#64748B] px-1">Langue</div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F1F5F9]">
                              Langue de l’application
                            </div>
                            <div className="text-[11px] text-[#64748B]">Français par défaut</div>
                          </div>
                          <div className="flex p-0.5 rounded-lg bg-[#0B0F14] border border-[#1E293B] shrink-0">
                            <button
                              type="button"
                              onClick={() => setLang('fr')}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                                lang === 'fr'
                                  ? 'bg-[#10B981] text-[#04130E]'
                                  : 'text-[#94A3B8]'
                              }`}
                            >
                              FR
                            </button>
                            <button
                              type="button"
                              onClick={() => setLang('en')}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                                lang === 'en'
                                  ? 'bg-[#10B981] text-[#04130E]'
                                  : 'text-[#94A3B8]'
                              }`}
                            >
                              EN
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Connexion */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#64748B] px-1">Connexion</div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] divide-y divide-[#1E293B]">
                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Reconnexion automatique
                              </div>
                              <div className="text-[11px] text-[#94A3B8]">
                                Se reconnecte seul si le réseau coupe
                              </div>
                            </div>
                            <PhoneToggle
                              checked={autoReconnect}
                              onChange={() => setAutoReconnect((v) => !v)}
                              label="Reconnexion automatique"
                            />
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Partager avec un PC (PdaNet, Every Proxy…)
                              </div>
                              <div className="text-[11px] text-[#94A3B8] leading-snug">
                                Pour PdaNet, Every Proxy, NetShare en Wi-Fi.
                              </div>
                            </div>
                            <PhoneToggle
                              checked={sharePc}
                              onChange={() => {
                                setSharePc((v) => !v);
                                addToast('Déconnectez puis reconnectez le VPN');
                              }}
                              label="Partager avec un PC"
                            />
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Synchroniser les serveurs
                              </div>
                              <div className="text-[11px] text-[#64748B]">
                                {t.serversUpToDate} · {lastSyncLabel}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleSyncServers}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] hover:border-[#334155] text-[11px] font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 shrink-0"
                            >
                              <RefreshCw className={`w-3 h-3 text-[#10B981] ${syncingServers ? 'animate-spin' : ''}`} />
                              Mettre à jour
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Device ID Card */}
                      <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F1F5F9]">
                            Identifiant de l’appareil
                          </div>
                          <div className="text-[11px] font-mono text-[#94A3B8] truncate mt-0.5">
                            {meta.deviceId}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyDevice}
                          className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] hover:border-[#10B981]/50 text-xs font-medium text-[#CBD5E1] shrink-0"
                        >
                          {copiedDevice ? 'Copié' : 'Copier'}
                        </button>
                      </div>

                      {/* Apparence et performance */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#64748B] px-1">Performance</div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F1F5F9]">Mode économie</div>
                            <div className="text-[11px] text-[#94A3B8]">
                              Réduit les animations pour préserver la batterie
                            </div>
                          </div>
                          <PhoneToggle
                            checked={reducedMotion}
                            onChange={() => setReducedMotion((v) => !v)}
                            label="Mode économie"
                          />
                        </div>
                      </div>

                      {/* Arrière-plan */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#64748B] px-1">Arrière-plan</div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] divide-y divide-[#1E293B]">
                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Rester connecté écran éteint
                              </div>
                              <div className="text-[11px] text-[#10B981]">
                                ✓ Autorisé par Android
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSheet('battery')}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] hover:border-[#334155] text-[11px] font-medium text-[#CBD5E1] shrink-0"
                            >
                              Réglages
                            </button>
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                La connexion se coupe ?
                              </div>
                              <div className="text-[11px] text-[#94A3B8]">
                                Guide en 5 étapes anti-coupure
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSheet('guide')}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] hover:border-[#334155] text-[11px] font-medium text-[#CBD5E1] shrink-0"
                            >
                              Voir
                            </button>
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Tecno, Infinix, Itel, Xiaomi, Oppo…
                              </div>
                              <div className="text-[11px] text-[#94A3B8]">
                                Démarrage auto & batterie sans restriction
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSheet('brands')}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] hover:border-[#334155] text-[11px] font-medium text-[#CBD5E1] shrink-0"
                            >
                              Ouvrir
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Notifications */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#64748B] px-1">Notifications</div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] p-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F1F5F9]">Alertes</div>
                            <div className="text-[11px] text-[#94A3B8]">
                              Go bientôt épuisés, jours restants, messages
                            </div>
                          </div>
                          <PhoneToggle
                            checked={alertsEnabled}
                            onChange={() => setAlertsEnabled((v) => !v)}
                            label="Alertes"
                          />
                        </div>
                      </div>

                      {/* Aide et à propos */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#64748B] px-1">Aide et à propos</div>
                        <div className="rounded-xl bg-[#121821]/72 backdrop-blur-sm border border-[#1E293B] divide-y divide-[#1E293B]">
                          <div className="p-3.5">
                            <div className="text-xs font-semibold text-[#F1F5F9]">
                              Contacter mon revendeur
                            </div>
                            <div className="text-[11px] text-[#94A3B8] mt-0.5">{meta.resellerName}</div>
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Groupe Telegram
                              </div>
                              <div className="text-[11px] text-[#94A3B8]">
                                Annonces, aide et nouveautés
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => addToast('Ouverture du groupe Telegram…')}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] text-[11px] font-medium text-[#10B981] shrink-0"
                            >
                              {t.join}
                            </button>
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Groupe WhatsApp
                              </div>
                              <div className="text-[11px] text-[#94A3B8]">
                                Offres, entraide et nouveautés
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => addToast('Ouverture du groupe WhatsApp…')}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] text-[11px] font-medium text-[#10B981] shrink-0"
                            >
                              {t.join}
                            </button>
                          </div>

                          <div className="p-3.5">
                            <div className="text-xs font-semibold text-[#F1F5F9]">Version</div>
                            <div className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                              {meta.appVersion || '1.0.72 (73)'} · à jour
                            </div>
                          </div>

                          <div className="p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#F1F5F9]">
                                Effacer les données locales
                              </div>
                              <div className="text-[11px] text-[#94A3B8]">
                                Réinitialise l’application
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSheet('confirmReset')}
                              className="min-h-[32px] px-3 rounded-lg border border-[#1E293B] text-[11px] font-medium text-[#CBD5E1] shrink-0"
                            >
                              Effacer
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Déconnexion */}
                      <button
                        type="button"
                        onClick={() => {
                          setConnState('off');
                          setLoggedOut(true);
                        }}
                        className="w-full min-h-[42px] rounded-lg border border-[#DC2626]/45 bg-[#DC2626]/10 text-sm font-semibold text-[#FCA5A5] hover:bg-[#DC2626]/18 flex items-center justify-center gap-2 transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        {t.logout}
                      </button>
                    </div>
                  )}
                </div>

                {/* Bottom 4-Tab Bar — Matches Panel Sidebar Active State */}
                <div className="absolute bottom-4 inset-x-3 z-20">
                  <div className="h-14 px-2 rounded-xl bg-[#0D1219]/95 border border-[#1E293B] backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.6)] flex items-center justify-between gap-1">
                    {(
                      [
                        { id: 'home', label: t.navHome, icon: Home },
                        { id: 'history', label: t.navHistory, icon: BarChart3 },
                        { id: 'media', label: t.navMedia, icon: Clapperboard },
                        { id: 'profile', label: t.navProfile, icon: User },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const active = tab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setTab(item.id)}
                          className={`h-10 rounded-lg flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                            active
                              ? 'px-3.5 bg-[#10B981]/12 border border-[#10B981]/30 text-[#10B981]'
                              : 'flex-1 text-[#94A3B8] hover:text-[#F1F5F9]'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                          {active && (
                            <span className="text-xs font-medium">{item.label}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* In-Phone Bottom Sheets / Modals */}
            {sheet && (
              <div
                className="absolute inset-0 z-50 bg-[#05080C]/75 backdrop-blur-sm flex items-end p-2.5"
                onClick={() => setSheet(null)}
              >
                <div
                  className="w-full max-h-[82%] overflow-y-auto rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-3.5 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
                    <h4 className="text-sm font-semibold text-[#F1F5F9]">
                      {sheet === 'activity' && t.activityLog}
                      {sheet === 'servers' && 'Choisir un serveur'}
                      {sheet === 'notifications' && 'Notifications'}
                      {sheet === 'renew' && 'Se réabonner'}
                      {sheet === 'battery' && 'Rester connecté écran éteint'}
                      {sheet === 'guide' && 'Guide anti-coupure (5 étapes)'}
                      {sheet === 'brands' && 'Réglages par marque'}
                      {sheet === 'confirmReset' && 'Effacer les données locales ?'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setSheet(null)}
                      className="w-7 h-7 rounded-lg bg-[#0B0F14] border border-[#1E293B] text-[#CBD5E1] flex items-center justify-center"
                      aria-label="Fermer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {sheet === 'activity' && (
                    <div className="space-y-2">
                      {logs.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-lg bg-[#0D1219] border border-[#1E293B] px-3 py-2 flex items-start justify-between gap-2 text-xs"
                        >
                          <span
                            className={
                              entry.kind === 'success'
                                ? 'text-[#10B981]'
                                : entry.kind === 'warn'
                                  ? 'text-[#FCA5A5]'
                                  : 'text-[#CBD5E1]'
                            }
                          >
                            {entry.text}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                            {entry.time}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {sheet === 'servers' && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoMode(true);
                          setSelectedServerName('Mode automatique');
                          setSheet(null);
                          pushLog('Mode automatique activé', 'info');
                        }}
                        className={`w-full text-left rounded-xl p-3 border flex items-center justify-between gap-2 ${
                          autoMode
                            ? 'bg-[#10B981]/10 border-[#10B981]/50'
                            : 'bg-[#0D1219] border-[#1E293B]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5 text-[#10B981]" />
                            Mode automatique
                          </div>
                          <div className="text-[10px] text-[#94A3B8]">
                            Sélectionne automatiquement le meilleur serveur
                          </div>
                        </div>
                        {autoMode && <Check className="w-4 h-4 text-[#10B981]" />}
                      </button>

                      {serverChoices.map((srv) => {
                        const active = !autoMode && selectedServerName === srv.name;
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() => {
                              setAutoMode(false);
                              setSelectedServerName(srv.name);
                              setSheet(null);
                              pushLog(`Serveur sélectionné : ${srv.name}`, 'info');
                            }}
                            className={`w-full text-left rounded-xl p-3 border flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-[#10B981]/10 border-[#10B981]/50'
                                : 'bg-[#0D1219] border-[#1E293B]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs font-semibold text-[#F1F5F9] truncate">
                                  {srv.name}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-medium shrink-0 ${srv.badge.cls}`}
                                >
                                  {srv.badge.label}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#64748B] truncate">
                                {srv.loadLabel}
                              </div>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-[#10B981] shrink-0">
                              {srv.ping} ms
                            </span>
                          </button>
                        );
                      })}
                      <p className="text-[10px] text-[#64748B] pt-1 text-center">
                        Liste synchronisée depuis le panel d’administration.
                      </p>
                    </div>
                  )}

                  {sheet === 'notifications' && (
                    <div className="space-y-2 text-xs">
                      <div className="rounded-lg bg-[#0D1219] border border-[#1E293B] p-3">
                        <div className="font-semibold text-[#F1F5F9]">Quota utilisé à {quotaPct} %</div>
                        <p className="text-[#94A3B8] mt-0.5">
                          Il vous reste {formatGoFr(quotaRemaining)} sur votre forfait actuel.
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#0D1219] border border-[#1E293B] p-3">
                        <div className="font-semibold text-[#10B981]">Serveurs synchronisés</div>
                        <p className="text-[#94A3B8] mt-0.5">
                          Votre application est automatiquement à jour avec votre abonnement.
                        </p>
                      </div>
                    </div>
                  )}

                  {sheet === 'renew' && (
                    <div className="space-y-3">
                      <p className="text-xs text-[#94A3B8]">
                        Saisissez un code voucher du panel (ex : <span className="font-mono text-[#CBD5E1]">KJ-7P4M-92QX</span>) ou contactez {meta.resellerName}.
                      </p>
                      <input
                        value={voucherCode}
                        onChange={(e) => {
                          setVoucherCode(e.target.value);
                          if (voucherError) setVoucherError('');
                        }}
                        placeholder="KJ-XXXX-XXXX"
                        className="w-full min-h-[40px] rounded-lg bg-[#0B0F14] border border-[#1E293B] px-3 text-xs font-mono text-[#F1F5F9] focus:outline-none focus:border-[#10B981]"
                      />
                      {voucherError && <p className="text-[11px] text-[#FCA5A5]">{voucherError}</p>}
                      <button
                        type="button"
                        onClick={() => {
                          if (onRedeemVoucher) {
                            const res = onRedeemVoucher(voucherCode);
                            if (!res.ok) {
                              setVoucherError(res.error || 'Code invalide.');
                              return;
                            }
                            setVoucherCode('');
                            setVoucherError('');
                            setSheet(null);
                            pushLog(res.message || 'Forfait rechargé', 'success');
                            addToast(res.message || 'Forfait rechargé');
                            return;
                          }
                          setVoucherCode('');
                          setSheet(null);
                          pushLog('Demande de réabonnement envoyée', 'success');
                          addToast('Code transmis');
                        }}
                        className="w-full min-h-[40px] rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold"
                      >
                        Valider le code
                      </button>
                    </div>
                  )}

                  {sheet === 'battery' && (
                    <div className="space-y-2 text-xs">
                      <p className="text-[#10B981] font-semibold">
                        ✓ Exemption d’optimisation batterie active
                      </p>
                      <p className="text-[#94A3B8] leading-relaxed">
                        Android est autorisé à maintenir KJVPN actif même lorsque l’écran est verrouillé ou en veille prolongée.
                      </p>
                    </div>
                  )}

                  {sheet === 'guide' && (
                    <div className="space-y-2 text-xs">
                      {[
                        'Désactiver l’économiseur de batterie pour KJVPN',
                        'Autoriser le démarrage automatique en arrière-plan',
                        'Verrouiller KJVPN dans les applications récentes',
                        'Activer « Reconnexion automatique » dans Profil',
                        'Désactiver la mise en veille des données mobiles',
                      ].map((step, idx) => {
                        const done = checkedSteps.includes(idx);
                        return (
                          <button
                            key={step}
                            type="button"
                            onClick={() =>
                              setCheckedSteps((prev) =>
                                prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                              )
                            }
                            className="w-full text-left rounded-lg bg-[#0D1219] border border-[#1E293B] p-2.5 flex items-center gap-2.5"
                          >
                            <span
                              className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                                done
                                  ? 'bg-[#10B981] border-[#10B981] text-[#04130E]'
                                  : 'border-[#334155]'
                              }`}
                            >
                              {done && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <span className={done ? 'text-[#F1F5F9]' : 'text-[#94A3B8]'}>
                              {idx + 1}. {step}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {sheet === 'brands' && (
                    <div className="space-y-3">
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {(
                          [
                            { id: 'tecno', label: 'Tecno/Infinix' },
                            { id: 'xiaomi', label: 'Xiaomi' },
                            { id: 'oppo', label: 'Oppo' },
                            { id: 'samsung', label: 'Samsung' },
                          ] as const
                        ).map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setBrandTab(b.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap border ${
                              brandTab === b.id
                                ? 'bg-[#10B981]/12 border-[#10B981]/40 text-[#10B981]'
                                : 'bg-[#0D1219] border-[#1E293B] text-[#94A3B8]'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                      <div className="rounded-xl bg-[#0D1219] border border-[#1E293B] p-3 space-y-2">
                        <div className="text-xs font-semibold text-[#F1F5F9]">
                          {BRAND_TIPS[brandTab].title}
                        </div>
                        <ol className="space-y-1.5 text-[11px] text-[#94A3B8] list-decimal list-inside leading-relaxed">
                          {BRAND_TIPS[brandTab].steps.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}

                  {sheet === 'confirmReset' && (
                    <div className="space-y-3">
                      <p className="text-xs text-[#94A3B8]">
                        Les préférences locales, l’historique d’activité et la session de démonstration seront réinitialisés.
                      </p>
                      <div className="flex gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => setSheet(null)}
                          className="min-h-[36px] px-3.5 rounded-lg border border-[#1E293B] text-xs text-[#CBD5E1]"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConnState('off');
                            setLang('fr');
                            setReducedMotion(false);
                            setAutoReconnect(true);
                            setSharePc(false);
                            setLoggedOut(true);
                            setSheet(null);
                            addToast('Données locales effacées');
                          }}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[#DC2626] text-white text-xs font-semibold"
                        >
                          Effacer
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Android gesture pill */}
            <div className="relative z-20 h-4 bg-[#0B0F14] flex items-center justify-center shrink-0">
              <span className="w-24 h-1 rounded-full bg-[#334155]" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>

      {/* Right-Hand Companion Controls & Feature Map */}
      <div className="lg:col-span-6 space-y-5">
        {/* Visual KJVPN Icon Gallery */}
        <section className="bg-[#121821] border border-[#1E293B] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                Propositions d’icône KJVPN
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Cliquez sur une icône pour la tester en direct sur l’écran de démarrage et la page d’activation.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {KJVPN_ICON_OPTIONS.map((opt) => {
              const active = selectedIcon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSelectedIcon(opt.id);
                    setLoggedOut(true);
                  }}
                  className={`group rounded-xl p-2 border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#10B981] bg-[#10B981]/10'
                      : 'border-[#1E293B] bg-[#0B0F14] hover:border-[#334155]'
                  }`}
                >
                  <div className="aspect-square rounded-xl overflow-hidden border border-[#1E293B]">
                    <img
                      src={opt.src}
                      alt={opt.label}
                      className={`w-full h-full object-cover transition-transform duration-200 ${
                        opt.id === 'minimal' ? 'scale-[1.12] group-hover:scale-[1.18]' : 'group-hover:scale-105'
                      }`}
                    />
                  </div>
                  <p className={`mt-2 text-xs font-semibold ${active ? 'text-[#10B981]' : 'text-[#F1F5F9]'}`}>
                    {opt.label}
                  </p>
                  <p className="text-[11px] text-[#64748B] leading-tight">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-[#121821] border border-[#1E293B] rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">
              Aperçu de l’app client KJVPN
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8] leading-relaxed">
              Interface alignée sur le design du panel (Obsidian & Émeraude). Le client dispose uniquement des fonctions de connexion, de suivi de quota/historique et d’assistance : aucun lien <code className="font-mono text-xs text-[#CBD5E1]">vless://</code> ni réglage serveur technique n’est accessible côté client — tout se gère exclusivement depuis les panels Admin et Revendeur.
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <span className="block text-xs font-medium text-[#94A3B8]">Accès rapide aux écrans</span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'home', label: 'Accueil' },
                  { id: 'history', label: 'Historique' },
                  { id: 'media', label: 'Médias & Services' },
                  { id: 'profile', label: 'Profil & Réglages' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setShowSplash(false);
                    setLoggedOut(false);
                    setTab(item.id);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                    !showSplash && !loggedOut && tab === item.id
                      ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                      : 'bg-[#0B0F14] border-[#1E293B] text-[#CBD5E1] hover:border-[#334155]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setShowSplash(false);
                  setConnState('off');
                  setLoggedOut(true);
                }}
                className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                  !showSplash && loggedOut
                    ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                    : 'bg-[#0B0F14] border-[#1E293B] text-[#CBD5E1] hover:border-[#334155]'
                }`}
              >
                Activation par jeton
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoggedOut(true);
                  replaySplash();
                }}
                className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                  showSplash
                    ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                    : 'bg-[#0B0F14] border-[#1E293B] text-[#CBD5E1] hover:border-[#334155]'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                Animation de démarrage
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={toggleConnection}
              className="min-h-[40px] px-4 rounded-lg bg-[#0D1219] hover:bg-[#171F2B] border border-[#1E293B] text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-2 transition-colors"
            >
              <Power className={`w-4 h-4 ${connState === 'on' ? 'text-[#10B981]' : 'text-[#94A3B8]'}`} />
              {connState === 'on' ? 'Simuler déconnexion' : 'Simuler connexion'}
            </button>
            <button
              type="button"
              onClick={() => setShowNotif((v) => !v)}
              className="min-h-[40px] px-4 rounded-lg bg-[#0D1219] hover:bg-[#171F2B] border border-[#1E293B] text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-2 transition-colors"
            >
              <Bell className="w-4 h-4 text-[#10B981]" />
              {showNotif ? 'Masquer la notification' : 'Notification Android'}
            </button>
            {onOpenCodeTab && (
              <button
                type="button"
                onClick={onOpenCodeTab}
                className="min-h-[40px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold transition-colors"
              >
                Voir le code Kotlin correspondant
              </button>
            )}
          </div>
        </section>

        {panelTokens && panelTokens.length > 0 && (
          <section className="bg-[#121821] border border-[#1E293B] rounded-2xl p-6 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F1F5F9]">
                Jetons du panel (synchronisés en direct)
              </h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Cliquez sur un jeton pour ouvrir instantanément le compte correspondant dans l’app (ou testez un appareil bloqué).
              </p>
            </div>
            <div className="divide-y divide-[#1E293B]">
              {panelTokens.map((item) => {
                const isCurrent = !loggedOut && item.token === meta.deviceId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTokenInput(item.token);
                      setLoggedOut(true);
                      handleActivateToken(item.token);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#171F2B] px-2 -mx-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F1F5F9] truncate flex items-center gap-2">
                        <span>{item.clientName}</span>
                        {isCurrent && (
                          <span className="text-[10px] font-semibold text-[#10B981]">Actif dans l’app</span>
                        )}
                        {item.blocked && (
                          <span className="text-[10px] font-semibold text-[#FCA5A5]">Bloqué / suspendu</span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#94A3B8] truncate">{item.token}</div>
                    </div>
                    <span className="text-[11px] font-medium text-[#10B981] shrink-0">
                      Tester
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="bg-[#121821] border border-[#1E293B] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">Rôle strictement client</h3>
          <div className="divide-y divide-[#1E293B] text-xs">
            <div className="py-2.5 flex items-start justify-between gap-4">
              <span className="font-medium text-[#E2E8F0] inline-flex items-center gap-2 shrink-0">
                <Home className="w-3.5 h-3.5 text-[#10B981]" />
                Accueil
              </span>
              <span className="text-[#94A3B8] text-right">
                Connexion 1 clic, mode automatique, quota, abonnement & journal
              </span>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <span className="font-medium text-[#E2E8F0] inline-flex items-center gap-2 shrink-0">
                <Activity className="w-3.5 h-3.5 text-[#10B981]" />
                Historique
              </span>
              <span className="text-[#94A3B8] text-right">
                Consommation des 30 derniers jours et temps connecté
              </span>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <span className="font-medium text-[#E2E8F0] inline-flex items-center gap-2 shrink-0">
                <Globe className="w-3.5 h-3.5 text-[#10B981]" />
                Médias & Services
              </span>
              <span className="text-[#94A3B8] text-right">
                Services inclus poussés par le panel (aucun lien VLESS exposé)
              </span>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <span className="font-medium text-[#E2E8F0] inline-flex items-center gap-2 shrink-0">
                <Smartphone className="w-3.5 h-3.5 text-[#10B981]" />
                Profil & Batterie
              </span>
              <span className="text-[#94A3B8] text-right">
                Langue FR/EN, reconnexion auto, PdaNet, guide anti-coupure par marque
              </span>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <span className="font-medium text-[#E2E8F0] inline-flex items-center gap-2 shrink-0">
                <MessageCircle className="w-3.5 h-3.5 text-[#10B981]" />
                Activation par jeton
              </span>
              <span className="text-[#94A3B8] text-right font-mono text-[11px]">
                POST /api/public/jetons/activer
              </span>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <span className="font-medium text-[#E2E8F0] inline-flex items-center gap-2 shrink-0">
                <Send className="w-3.5 h-3.5 text-[#10B981]" />
                Synchronisation panel
              </span>
              <span className="text-[#94A3B8] text-right font-mono text-[11px]">
                POST /api/public/appareil/statut
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

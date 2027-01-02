import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import type { KjvpnVlessAccount } from '../../types/kjvpn';
import {
  formatDataSmart,
  formatGo,
  formatSpeedKbps,
  loadKjvpnState,
  verifyPortalPassword,
} from '../../lib/kjvpnData';
import { isLiveKjvpnDomain, kjvpnFetchJson } from '../../lib/kjvpnApi';
import { KjvpnAnimatedBackdrop } from '../../components/KjvpnAnimatedBackdrop';

const DEFAULT_WHATSAPP_URL = 'https://chat.whatsapp.com/Gz0oHJ2n8YR88eX5WU6HoW';

interface KjvpnClientPortalViewProps {
  portalCode: string;
  accountOverride?: KjvpnVlessAccount;
  embeddedPreview?: boolean;
  onClosePreview?: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  return hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
}

function formatLongDateFr(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatTimeHHMM(date: Date): string {
  return date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatNumberFr(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function KjvpnClientPortalView({
  portalCode,
  accountOverride,
  embeddedPreview = false,
  onClosePreview,
}: KjvpnClientPortalViewProps) {
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());
  const [copiedId, setCopiedId] = useState(false);
  const [remoteAccount, setRemoteAccount] = useState<KjvpnVlessAccount | null>(null);
  const [remoteWhatsapp, setRemoteWhatsapp] = useState<string | null>(null);
  const [sessionCreds, setSessionCreds] = useState<{ login: string; password: string } | null>(null);

  const isRemoteMode = !embeddedPreview && isLiveKjvpnDomain();

  const { account: localAccount, whatsappUrl: localWhatsapp } = useMemo(() => {
    const state = loadKjvpnState();
    const wa = (state.whatsappGroupUrl || '').trim() || DEFAULT_WHATSAPP_URL;
    if (accountOverride) {
      const fresh = (state.vlessAccounts || []).find((a) => a.id === accountOverride.id);
      return { account: fresh || accountOverride, whatsappUrl: wa };
    }
    const clean = portalCode.trim().toUpperCase();
    const found =
      (state.vlessAccounts || []).find(
        (a) => (a.portalCode || '').trim().toUpperCase() === clean
      ) || null;
    return { account: found, whatsappUrl: wa };
    // refreshTick triggers intentional fresh read from localStorage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalCode, accountOverride, refreshTick]);

  const account = remoteAccount || localAccount;
  const whatsappUrl = remoteWhatsapp || localWhatsapp;

  const [login, setLogin] = useState(localAccount?.portalLogin || '');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const fetchRemotePortal = useCallback(
    async (userLogin: string, userPassword: string) => {
      const code = portalCode.trim().toUpperCase();
      const res = await kjvpnFetchJson<{
        succes?: boolean;
        compte?: {
          id?: string;
          nom?: string;
          clientNom?: string;
          quotaGo?: number;
          quotaUsedGo?: number;
          expiration?: string;
          statut?: 'actif' | 'suspendu';
          portalCode?: string;
          portalLogin?: string;
          online?: boolean;
          lastSeenAt?: string | null;
          speedKbps?: number;
          lines?: {
            id: string;
            label: string;
            usedGo?: number;
            online?: boolean;
            speedKbps?: number;
          }[];
        };
        whatsappUrl?: string;
        erreur?: string;
      }>(`/api/public/suivi/${encodeURIComponent(code)}`, {
        method: 'POST',
        body: JSON.stringify({
          identifiant: userLogin.trim(),
          mot_de_passe: userPassword,
        }),
      });
      if (res.ok && res.data?.succes && res.data.compte) {
        const c = res.data.compte;
        setRemoteAccount({
          id: c.id || code,
          nom: c.nom || 'Compte VLESS',
          clientNom: c.clientNom || c.nom || 'Client',
          serverNom: '',
          serverAdresse: '',
          port: 443,
          transport: 'ws',
          security: 'tls',
          host: '',
          sni: '',
          uuidMasked: '',
          quotaGo: Number(c.quotaGo) || 0,
          quotaUsedGo: Number(c.quotaUsedGo) || 0,
          online: Boolean(c.online),
          lastSeenAt: c.lastSeenAt || null,
          speedKbps: Number(c.speedKbps) || 0,
          expiration: c.expiration || '',
          statut: c.statut === 'suspendu' ? 'suspendu' : 'actif',
          ownerRole: 'admin',
          portalCode: c.portalCode || code,
          portalLogin: c.portalLogin || userLogin.trim(),
          lines: Array.isArray(c.lines)
            ? c.lines.map((l) => ({
                id: l.id,
                label: l.label,
                serverAdresse: '',
                port: 0,
                sni: '',
                uuidMasked: '',
                usedGo: Number(l.usedGo) || 0,
                online: Boolean(l.online),
                speedKbps: Number(l.speedKbps) || 0,
              }))
            : undefined,
          createdAt: '',
        });
        if (res.data.whatsappUrl) setRemoteWhatsapp(res.data.whatsappUrl);
        return { ok: true as const };
      }
      return {
        ok: false as const,
        status: res.status,
        error: res.error || res.data?.erreur || 'Identifiants incorrects.',
      };
    },
    [portalCode]
  );

  useEffect(() => {
    if (!unlocked || !isRemoteMode || !sessionCreds) return;
    const timer = window.setInterval(() => {
      void fetchRemotePortal(sessionCreds.login, sessionCreds.password).then((res) => {
        if (res.ok) setLastUpdated(new Date());
      });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [unlocked, isRemoteMode, sessionCreds, fetchRemotePortal]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setRefreshTick((t) => t + 1);
    setLastUpdated(new Date());
    if (isRemoteMode && sessionCreds) {
      void fetchRemotePortal(sessionCreds.login, sessionCreds.password).finally(() =>
        setRefreshing(false)
      );
      return;
    }
    window.setTimeout(() => setRefreshing(false), 500);
  }, [isRemoteMode, sessionCreds, fetchRemotePortal]);

  const handleCopyId = useCallback((value: string) => {
    navigator.clipboard?.writeText(value).then(
      () => {
        setCopiedId(true);
        window.setTimeout(() => setCopiedId(false), 2000);
      },
      () => undefined
    );
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setChecking(true);

    // Try live VPS backend first when on live domain (or if account isn't in localStorage)
    if (isRemoteMode || !localAccount) {
      const remote = await fetchRemotePortal(login, password);
      if (remote.ok) {
        setSessionCreds({ login: login.trim(), password });
        setUnlocked(true);
        setPassword('');
        setLastUpdated(new Date());
        setChecking(false);
        return;
      }
      if (
        remote.status === 401 ||
        remote.status === 403 ||
        remote.status === 429 ||
        (remote.status && remote.status !== 0 && !localAccount)
      ) {
        setError(remote.error);
        setChecking(false);
        return;
      }
      if (remote.status === 0 && !localAccount) {
        setError('Impossible de joindre le serveur KJVPN. Vérifiez votre connexion et réessayez.');
        setChecking(false);
        return;
      }
    }

    if (!localAccount) {
      setError('Aucun compte trouvé pour ce lien de suivi.');
      setChecking(false);
      return;
    }
    const cleanLogin = login.trim().toLowerCase();
    const expectedLogin = (localAccount.portalLogin || '').trim().toLowerCase();
    if (expectedLogin && cleanLogin !== expectedLogin) {
      setError('Identifiant incorrect.');
      setChecking(false);
      return;
    }
    if (!localAccount.portalSalt || !localAccount.portalHash) {
      setError('Aucun mot de passe actif pour ce compte. Demandez un nouveau lien à votre vendeur.');
      setChecking(false);
      return;
    }
    const ok = await verifyPortalPassword(password, localAccount.portalSalt, localAccount.portalHash);
    setChecking(false);
    if (!ok) {
      setError('Mot de passe incorrect.');
      return;
    }
    setUnlocked(true);
    setPassword('');
    setLastUpdated(new Date());
  };

  // Calculations (aggregate across operator lines when present)
  const accountLines =
    account && Array.isArray(account.lines) && account.lines.length > 0 ? account.lines : [];
  const rawUsedFromLines =
    accountLines.length > 0
      ? accountLines.reduce((sum, l) => sum + (Number(l.usedGo) || 0), 0)
      : Number(account?.quotaUsedGo) || 0;
  const quotaTotal = Math.max(0, Number(account?.quotaGo) || 0);
  const quotaUsed = Math.min(quotaTotal, Math.max(0, rawUsedFromLines));
  const quotaRemaining = Math.max(0, quotaTotal - quotaUsed);
  const remainingPct =
    quotaTotal > 0 ? Math.min(100, Math.max(0, (quotaRemaining / quotaTotal) * 100)) : 0;

  const msLeft = account ? new Date(account.expiration).getTime() - Date.now() : 0;
  const isExpired = account ? msLeft <= 0 : false;
  const daysLeft = account ? Math.max(0, Math.ceil(msLeft / 86400000)) : 0;
  const daysPct = Math.min(100, Math.max(4, Math.round((Math.min(daysLeft, 30) / 30) * 100)));

  const statusLabel = !account
    ? 'Introuvable'
    : account.statut === 'suspendu'
      ? 'Suspendu'
      : isExpired
        ? 'Expiré'
        : quotaTotal > 0 && quotaRemaining <= 0
          ? 'Épuisé'
          : 'Actif';

  const statusDotCls =
    statusLabel === 'Actif'
      ? 'bg-[#10B981]'
      : statusLabel === 'Suspendu'
        ? 'bg-[#F59E0B]'
        : 'bg-[#EF4444]';

  const statusBadgeCls =
    statusLabel === 'Actif'
      ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
      : statusLabel === 'Suspendu'
        ? 'bg-[#D97706]/15 text-[#FCD34D] border-[#D97706]/40'
        : 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/40';

  const displayName = account?.clientNom && account.clientNom !== 'Client libre (iPhone)'
    ? account.clientNom
    : account?.nom || 'Client';

  // Circular SVG Ring Geometry
  const size = 216;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (remainingPct / 100) * circumference;

  const wrapperCls = embeddedPreview
    ? 'relative rounded-2xl border border-[#223442] text-[#F1F5F9] p-4 max-h-[75vh] overflow-y-auto overflow-x-hidden'
    : 'relative min-h-screen text-[#F1F5F9] flex flex-col items-center px-4 py-6 sm:py-10 overflow-x-hidden';

  const gradientId = embeddedPreview ? 'kjvpn-ring-preview' : 'kjvpn-ring-main';

  return (
    <div className={wrapperCls}>
      <KjvpnAnimatedBackdrop variant="portal" fixed={!embeddedPreview} />
      <div className="relative z-10 w-full max-w-[420px] mx-auto space-y-4">
        {/* Top KJVPN Brand Header */}
        <header className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 flex items-center justify-center shrink-0">
                <span className="w-8 h-8 rounded-xl bg-[#10B981] text-[#04130E] font-black text-base flex items-center justify-center">
                  K
                </span>
              </div>
              <div>
                <div className="text-lg font-extrabold tracking-[0.14em] text-[#F1F5F9] leading-tight">
                  KJVPN
                </div>
                <div className="text-[11px] font-medium tracking-[0.18em] text-[#94A3B8] uppercase">
                  Mon compte
                </div>
              </div>
            </div>
            {embeddedPreview && onClosePreview && (
              <button
                type="button"
                onClick={onClosePreview}
                className="text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                Fermer
              </button>
            )}
          </div>
          <div className="border-b border-dotted border-[#1E293B]" />
        </header>

        {!account && !(isRemoteMode && portalCode.trim()) ? (
          <div className="rounded-3xl bg-[#101C25]/80 backdrop-blur-md border border-[#253B49]/80 p-6 text-center space-y-2 shadow-xl shadow-black/25">
            <div className="text-sm font-bold text-[#F1F5F9]">Lien de suivi introuvable</div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Vérifiez le lien reçu ou demandez à votre vendeur de vous renvoyer votre accès.
            </p>
          </div>
        ) : !unlocked || !account ? (
          /* Clean Client Sign-in Card */
          <form
            onSubmit={handleLogin}
            className="rounded-3xl bg-[#101C25]/80 backdrop-blur-md border border-[#253B49]/80 p-6 space-y-4 shadow-xl shadow-black/25"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#10B981]/15 text-[#10B981] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9]">Accéder à mon suivi</h2>
                <p className="text-[11px] font-mono text-[#64748B]">
                  {account?.portalCode || portalCode.trim().toUpperCase() || 'KJVPN-SUIVI'}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Identifiant</label>
              <input
                type="text"
                required
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="Ex : paul.iphone"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0D1219] border border-[#1E293B] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Mot de passe</label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Votre mot de passe client"
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#0D1219] border border-[#1E293B] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981]"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                  aria-label="Afficher ou masquer le mot de passe"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-xs text-[#FCA5A5] bg-[#DC2626]/10 border border-[#DC2626]/30 rounded-xl px-3 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={checking}
              className="w-full min-h-[46px] rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-bold transition-colors disabled:opacity-60"
            >
              {checking ? 'Vérification…' : 'Voir ma consommation'}
            </button>
          </form>
        ) : (
          /* Main Consumption Dashboard (matching requested structure in KJVPN Obsidian & Émeraude theme) */
          <>
            {/* 1. Hero Card: Greeting + Status + Circular Gauge + Utilisés / Forfait */}
            <section className="rounded-3xl bg-[#101C25]/80 backdrop-blur-md border border-[#253B49]/80 p-5 space-y-5 shadow-xl shadow-black/25">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-xl font-extrabold text-[#F1F5F9] truncate">
                  {getGreeting()}, {displayName}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${statusBadgeCls}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusDotCls}`} />
                  {statusLabel}
                </span>
              </div>

              {/* Circular Progress Ring */}
              <div className="flex items-center justify-center py-1">
                <div className="relative" style={{ width: size, height: size }}>
                  <svg
                    width={size}
                    height={size}
                    viewBox={`0 0 ${size} ${size}`}
                    className="-rotate-90"
                    aria-label={`${formatDataSmart(quotaRemaining)} restants sur ${formatDataSmart(quotaTotal)}`}
                  >
                    <defs>
                      <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#10B981" />
                        <stop offset="100%" stopColor="#38BDF8" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx={size / 2}
                      cy={size / 2}
                      r={radius}
                      fill="none"
                      stroke="#1E293B"
                      strokeWidth={strokeWidth}
                    />
                    <circle
                      cx={size / 2}
                      cy={size / 2}
                      r={radius}
                      fill="none"
                      stroke={`url(#${gradientId})`}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      className="transition-all duration-500"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    {quotaTotal <= 0 ? (
                      <>
                        <span className="text-3xl font-black tracking-tight text-[#F1F5F9]">
                          Illimité
                        </span>
                        <div className="text-xs text-[#94A3B8] mt-1">
                          {formatDataSmart(rawUsedFromLines)} utilisés
                        </div>
                      </>
                    ) : (
                      <>
                        {(() => {
                          const remStr = formatDataSmart(quotaRemaining);
                          const [numPart, unitPart] = remStr.split(' ');
                          return (
                            <div className="flex items-baseline gap-1">
                              <span className="text-4xl sm:text-5xl font-black tracking-tight text-[#F1F5F9] tabular-nums">
                                {numPart}
                              </span>
                              <span className="text-lg font-bold text-[#CBD5E1]">
                                {unitPart || 'Mo'}
                              </span>
                            </div>
                          );
                        })()}
                        <div className="text-xs text-[#94A3B8] mt-1">
                          restants sur {formatDataSmart(quotaTotal)}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Two stat sub-boxes: Utilisés & Forfait */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[#0D1219] border border-[#1E293B] p-3.5 space-y-1">
                  <div className="text-xs text-[#94A3B8]">Utilisés</div>
                  <div className="text-lg font-extrabold text-[#10B981] tabular-nums">
                    {formatDataSmart(quotaTotal > 0 ? quotaUsed : rawUsedFromLines)}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#0D1219] border border-[#1E293B] p-3.5 space-y-1">
                  <div className="text-xs text-[#94A3B8]">Forfait</div>
                  <div className="text-lg font-extrabold text-[#F1F5F9] tabular-nums">
                    {quotaTotal > 0 ? formatDataSmart(quotaTotal) : 'Illimité'}
                  </div>
                </div>
              </div>
              {account.statut === 'actif' && !isExpired && (
                <div className="rounded-2xl bg-[#0D1219] border border-[#1E293B] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-[#CBD5E1]">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        account.online ? 'bg-[#10B981] animate-pulse' : 'bg-[#64748B]'
                      }`}
                    />
                    {account.online ? 'Connecté en ligne' : 'Hors ligne'}
                  </span>
                  <span className="font-mono font-bold text-[#38BDF8]">
                    {account.online ? formatSpeedKbps(account.speedKbps) : '—'}
                  </span>
                </div>
              )}
            </section>

            {/* 1b. Per-line Usage Breakdown (ONLY safe labels + Go, zero server/SNI info) */}
            {accountLines.length > 1 && (
              <section className="rounded-3xl bg-[#101C25]/80 backdrop-blur-md border border-[#253B49]/80 p-5 space-y-3 shadow-xl shadow-black/25">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold tracking-[0.08em] text-[#94A3B8] uppercase">
                    Répartition par ligne
                  </div>
                  <div className="text-[11px] font-medium text-[#38BDF8]">
                    {accountLines.length} lignes actives
                  </div>
                </div>
                <div className="space-y-2.5">
                  {accountLines.map((line, idx) => {
                    const used = Math.max(0, Number(line.usedGo) || 0);
                    const pct =
                      quotaTotal > 0 ? Math.min(100, Math.round((used / quotaTotal) * 100)) : 0;
                    const barColor = idx === 0 ? '#10B981' : '#38BDF8';
                    return (
                      <div
                        key={line.id}
                        className="rounded-2xl bg-[#0D1219] border border-[#1E293B] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#F1F5F9] truncate">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                line.online ? 'bg-[#10B981] animate-pulse' : 'bg-[#475569]'
                              }`}
                            />
                            Ligne {idx + 1} · {line.label}
                          </span>
                          <span
                            className="font-mono font-bold tabular-nums shrink-0"
                            style={{ color: barColor }}
                          >
                            {formatDataSmart(used)} utilisés
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#1E293B] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${used > 0 ? Math.max(3, pct) : 0}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 2. Days Remaining Card */}
            <section className="rounded-3xl bg-[#101C25]/80 backdrop-blur-md border border-[#253B49]/80 p-5 space-y-3.5 shadow-xl shadow-black/25">
              <div className="flex items-start justify-between gap-3">
                <div className="text-2xl font-extrabold leading-tight text-[#F1F5F9]">
                  {isExpired ? (
                    'Forfait expiré'
                  ) : (
                    <>
                      {daysLeft} jour{daysLeft > 1 ? 's' : ''}
                      <br />
                      restant{daysLeft > 1 ? 's' : ''}
                    </>
                  )}
                </div>
                <div className="text-xs text-[#94A3B8] text-right pt-1">
                  jusqu’au {formatLongDateFr(account.expiration)}
                </div>
              </div>

              <div className="w-full h-2.5 rounded-full bg-[#1E293B] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                  style={{
                    width: `${isExpired ? 0 : daysPct}%`,
                    backgroundImage: 'linear-gradient(90deg, #10B981 0%, #38BDF8 100%)',
                  }}
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                <span className={`w-2 h-2 rounded-full ${statusDotCls}`} />
                <span>
                  {account.statut === 'suspendu'
                    ? 'Compte suspendu par votre vendeur'
                    : isExpired
                      ? 'Veuillez renouveler votre forfait'
                      : quotaUsed > 0
                        ? 'Consommation en cours'
                        : 'Prêt à se connecter'}
                </span>
              </div>
            </section>

            {/* 3. MON ID Card */}
            <section className="rounded-3xl bg-[#101C25]/80 backdrop-blur-md border border-[#253B49]/80 p-5 space-y-3 shadow-xl shadow-black/25">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold tracking-[0.14em] text-[#94A3B8] uppercase">
                    Mon ID
                  </div>
                  <div className="text-base font-extrabold font-mono text-[#F1F5F9] truncate mt-0.5">
                    {account.portalCode || account.portalLogin || account.uuidMasked}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyId(
                      account.portalCode || account.portalLogin || account.uuidMasked
                    )
                  }
                  className="min-h-[38px] px-4 rounded-full bg-[#18212D] hover:bg-[#1E293B] border border-[#334155] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  {copiedId ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copier
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                Donnez cet ID à votre vendeur pour renouveler votre forfait ou demander de l’aide.
              </p>
            </section>

            {/* 4. WhatsApp Community / Support Button */}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[50px] rounded-2xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Rejoindre la chaîne WhatsApp KJVPN
            </a>

            {/* 5. Updated Time + Refresh Button */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[#94A3B8]">
                Mis à jour à {formatTimeHHMM(lastUpdated)}
              </span>
              <button
                type="button"
                onClick={handleRefresh}
                className="min-h-[38px] px-4 rounded-full bg-[#121821] hover:bg-[#18212D] border border-[#1E293B] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#10B981] ${refreshing ? 'animate-spin' : ''}`}
                />
                Actualiser
              </button>
            </div>

            {/* 6. Switch Account */}
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setUnlocked(false)}
                className="text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] underline underline-offset-4 transition-colors"
              >
                Changer de compte
              </button>
            </div>
          </>
        )}

        {/* Footer note */}
        <p className="text-center text-[11px] text-[#64748B] pt-1 leading-relaxed">
          KJVPN · vos identifiants restent protégés sur votre téléphone
        </p>
      </div>
    </div>
  );
}

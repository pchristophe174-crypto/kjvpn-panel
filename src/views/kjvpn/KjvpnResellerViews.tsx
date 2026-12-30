import { useMemo, useState, type FormEvent } from 'react';
import { Copy, Download, Globe, RotateCcw, Server, Smartphone, Terminal, Wifi } from 'lucide-react';
import type { KjvpnRole, KjvpnState, ServerKind } from '../../types/kjvpn';
import {
  API_BASE_URL,
  daysFromNow,
  formatDateFr,
  formatGo,
  generateActivationToken,
  getServerKind,
  uid,
} from '../../lib/kjvpnData';
import {
  KJVPN_BACKEND_PATCH_FILES,
  downloadKjvpnBackendPatchZip,
} from '../../lib/kjvpnBackendPatch';

const inputCls =
  'w-full min-h-[42px] px-3.5 rounded-lg bg-[#0D1219] border border-[#1E293B] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981] transition-colors';
const btnPrimary =
  'min-h-[42px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors';
const btnGhost =
  'min-h-[38px] px-3.5 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors';

interface SharedProps {
  state: KjvpnState;
  role: KjvpnRole;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState, log?: { op: string; desc: string }) => void;
  onNotify: (msg: string) => void;
}

/* =========================== DISTRIBUTE GO (REVENDEUR) =========================== */

const PROTO_BADGE_LABEL: Record<ServerKind, string> = {
  vless: 'VLESS · Direct KJVPN',
  ssh: 'SSH · Direct KJVPN',
  payload: 'Payload · Direct KJVPN',
  udp: 'UDP · App ZiVPN',
};

export function KjvpnDistributeView({ state, onUpdate, onNotify }: SharedProps) {
  const reseller =
    state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0];
  const allowedProtocols = useMemo(
    () => new Set<ServerKind>(reseller?.allowedProtocols || ['vless']),
    [reseller]
  );

  const clients = useMemo(
    () =>
      reseller
        ? state.clients.filter((c) => c.resellerId === reseller.id && c.statut === 'actif')
        : [],
    [state.clients, reseller]
  );

  const availableServices = useMemo(
    () =>
      state.services.filter(
        (svc) => svc.actif && allowedProtocols.has(getServerKind(svc.protocole))
      ),
    [state.services, allowedProtocols]
  );

  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [deviceId, setDeviceId] = useState('');
  const [serviceId, setServiceId] = useState(availableServices[0]?.id || '');
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [goAmount, setGoAmount] = useState('10');
  const [daysAmount, setDaysAmount] = useState('30');
  const [lastResult, setLastResult] = useState<{
    token: string;
    serviceNom: string;
    modeLabel: string;
    volumeLabel: string;
    days: number;
    clientNom: string;
    isUdp: boolean;
  } | null>(null);

  const clientDevices = useMemo(
    () => state.devices.filter((d) => d.clientId === clientId && d.statut === 'autorise'),
    [state.devices, clientId]
  );

  const selectedService =
    availableServices.find((s) => s.id === serviceId) || availableServices[0] || null;
  const selectedKind: ServerKind = selectedService ? getServerKind(selectedService.protocole) : 'vless';
  const remaining = reseller ? Math.max(0, reseller.quotaTotalGo - reseller.quotaUtiliseGo) : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!reseller) return;
    const go = isUnlimited ? 0 : Number(goAmount) || 0;
    const days = Math.max(1, Number(daysAmount) || 30);
    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      onNotify('Sélectionnez un client actif.');
      return;
    }
    if (!selectedService) {
      onNotify('Aucun service autorisé n’est disponible pour votre compte revendeur.');
      return;
    }
    if (!isUnlimited && (go <= 0 || go > remaining)) {
      onNotify(`Quota insuffisant (disponible : ${formatGo(remaining)}).`);
      return;
    }

    const existingDevice = clientDevices.find((d) => d.id === deviceId);
    const token = existingDevice?.jetonActivation || generateActivationToken();
    const volumeLabel = isUnlimited ? 'Illimité' : formatGo(go);
    const planLabel = `${selectedService.nom} · ${volumeLabel}`;

    onUpdate(
      (prev) => {
        const existingSub = prev.subscriptions.find((s) => s.clientId === client.id);
        const updatedSubs = existingSub
          ? prev.subscriptions.map((s) => {
              if (s.id !== existingSub.id) return s;
              const base = Math.max(Date.now(), new Date(s.expiration).getTime());
              return {
                ...s,
                planNom: planLabel,
                serviceId: selectedService.id,
                serviceNom: selectedService.nom,
                protocole: selectedKind,
                illimite: isUnlimited,
                quotaRestantGo: isUnlimited
                  ? 0
                  : Math.round((s.quotaRestantGo + go) * 1000) / 1000,
                quotaInitialGo: isUnlimited ? 0 : s.quotaInitialGo + go,
                expiration: new Date(base + days * 86400000).toISOString(),
                statut: 'actif' as const,
              };
            })
          : [
              {
                id: uid('sub'),
                clientId: client.id,
                planId: null,
                planNom: planLabel,
                serviceId: selectedService.id,
                serviceNom: selectedService.nom,
                protocole: selectedKind,
                illimite: isUnlimited,
                quotaInitialGo: isUnlimited ? 0 : go,
                quotaRestantGo: isUnlimited ? 0 : go,
                expiration: daysFromNow(days),
                statut: 'actif' as const,
                resellerId: reseller.id,
              },
              ...prev.subscriptions,
            ];

        const updatedDevices = existingDevice
          ? prev.devices
          : [
              {
                id: uid('dev'),
                clientId: client.id,
                nom: `Activation ${client.nom}`,
                identifiant: `TOK-${Date.now().toString(36).toUpperCase()}`,
                jetonActivation: token,
                statut: 'autorise' as const,
                createdAt: new Date().toISOString(),
              },
              ...prev.devices,
            ];

        return {
          ...prev,
          resellers: prev.resellers.map((r) =>
            r.id === reseller.id && !isUnlimited
              ? { ...r, quotaUtiliseGo: Math.round((r.quotaUtiliseGo + go) * 1000) / 1000 }
              : r
          ),
          subscriptions: updatedSubs,
          devices: updatedDevices,
        };
      },
      {
        op: isUnlimited ? 'Allocation illimitée' : 'Distribution Go',
        desc: `${volumeLabel} · ${days} j · ${selectedService.nom} (${selectedKind.toUpperCase()}) → ${client.nom}`,
      }
    );

    setLastResult({
      token,
      serviceNom: selectedService.nom,
      modeLabel: PROTO_BADGE_LABEL[selectedKind],
      volumeLabel,
      days,
      clientNom: client.nom,
      isUdp: selectedKind === 'udp',
    });
    onNotify(`${volumeLabel} (${selectedService.nom}) attribué à ${client.nom}.`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="lg:col-span-7 rounded-2xl bg-[#121821] border border-[#1E293B] p-6">
        <h2 className="text-base font-semibold text-[#F1F5F9] mb-1">
          Distribuer un forfait par service
        </h2>
        <p className="text-xs text-[#94A3B8] mb-5">
          Solde disponible :{' '}
          <span className="font-mono tabular-nums text-[#10B981] font-semibold">
            {formatGo(remaining)}
          </span>{' '}
          sur {reseller ? formatGo(reseller.quotaTotalGo) : '0 Go'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">1. Client bénéficiaire</label>
              <select
                required
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  setDeviceId('');
                }}
                className={inputCls}
              >
                <option value="">Sélectionner un client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom} {c.telephone ? `(${c.telephone})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Appareil existant</label>
              <select
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className={inputCls}
              >
                <option value="">Créer un nouvel appareil / jeton</option>
                {clientDevices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom} ({d.jetonActivation || d.identifiant})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">
              2. Service VPN attribué (selon vos protocoles autorisés)
            </label>
            {availableServices.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#0D1219] border border-[#D97706]/40 text-xs text-[#FCD34D]">
                Aucun service actif ne correspond à vos protocoles autorisés. Contactez le Super
                Admin.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableServices.map((svc) => {
                  const kind = getServerKind(svc.protocole);
                  const active = selectedService?.id === svc.id;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => setServiceId(svc.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-[#10B981]/12 border-[#10B981]/45'
                          : 'bg-[#0D1219] border-[#1E293B] hover:border-[#334155]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#F1F5F9] truncate">
                          {svc.nom}
                        </span>
                        <span className="text-[10px] font-mono uppercase text-[#10B981] shrink-0">
                          {kind}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-1">
                        {PROTO_BADGE_LABEL[kind]}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-[#CBD5E1]">3. Volume & validité</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1219] border border-[#1E293B]">
              <button
                type="button"
                onClick={() => setIsUnlimited(false)}
                className={`min-h-[34px] rounded-md text-xs font-medium transition-colors ${
                  !isUnlimited
                    ? 'bg-[#1E293B] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Quota limité (Go)
              </button>
              <button
                type="button"
                onClick={() => setIsUnlimited(true)}
                className={`min-h-[34px] rounded-md text-xs font-medium transition-colors ${
                  isUnlimited
                    ? 'bg-[#10B981]/20 text-[#10B981]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Illimité
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isUnlimited ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Volume à distribuer (Go)</label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  value={goAmount}
                  onChange={(e) => setGoAmount(e.target.value)}
                  className={inputCls}
                />
              </div>
            ) : (
              <div className="rounded-lg bg-[#10B981]/8 border border-[#10B981]/25 px-3.5 py-2.5 flex items-center text-xs text-[#10B981]">
                Accès illimité pendant toute la durée choisie (aucun quota Go déduit).
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Validité ajoutée (jours)</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={daysAmount}
                onChange={(e) => setDaysAmount(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <button type="submit" disabled={availableServices.length === 0} className={btnPrimary}>
            Attribuer et générer le jeton KJVPN
          </button>
        </form>
      </section>

      <section className="lg:col-span-5 rounded-2xl bg-[#121821] border border-[#1E293B] p-6 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">Résumé & activation client</h3>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Pour <strong className="text-[#CBD5E1]">VLESS / SSH / Payload</strong>, le client se
            connecte directement dans l’app <strong className="text-[#CBD5E1]">KJVPN</strong>. Pour{' '}
            <strong className="text-[#CBD5E1]">UDP ZiVPN</strong>, il obtient un profil dédié
            compatible ZiVPN.
          </p>
        </div>

        {lastResult ? (
          <div className="p-4 rounded-xl bg-[#0D1219] border border-[#10B981]/40 space-y-3">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Client</span>
                <span className="font-medium text-[#F1F5F9]">{lastResult.clientNom}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Service</span>
                <span className="font-medium text-[#10B981]">{lastResult.serviceNom}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Volume / Durée</span>
                <span className="font-mono text-[#F1F5F9]">
                  {lastResult.volumeLabel} · {lastResult.days} j
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Connexion</span>
                <span className="text-[#CBD5E1]">{lastResult.modeLabel}</span>
              </div>
            </div>
            <div className="pt-2 border-t border-[#1E293B]">
              <div className="text-[10px] uppercase tracking-wider text-[#64748B] mb-1">
                {lastResult.isUdp ? 'Jeton profil ZiVPN' : 'Jeton d’activation KJVPN'}
              </div>
              <div className="font-mono text-base font-bold text-[#10B981] tracking-wide break-all">
                {lastResult.token}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(lastResult.token);
                  onNotify('Jeton copié.');
                } catch {
                  onNotify(lastResult.token);
                }
              }}
              className={btnGhost}
            >
              <Copy className="w-3.5 h-3.5" />
              Copier le jeton
            </button>
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-[#0D1219] border border-[#1E293B] text-center text-xs text-[#64748B]">
            Le récapitulatif et le jeton généré apparaîtront ici.
          </div>
        )}
      </section>
    </div>
  );
}

/* =========================== ALERTS (REVENDEUR) =========================== */

export function KjvpnAlertsView({ state }: { state: KjvpnState }) {
  const resellerSubs = state.subscriptions.filter((s) => s.resellerId === state.activeResellerId);

  const alerts = useMemo(() => {
    const list: { id: string; level: 'critique' | 'attention'; title: string; detail: string }[] = [];
    for (const s of resellerSubs) {
      const client = state.clients.find((c) => c.id === s.clientId);
      const daysLeft = Math.ceil((new Date(s.expiration).getTime() - Date.now()) / 86400000);
      if (!s.illimite && s.quotaRestantGo <= 2) {
        list.push({
          id: `q_${s.id}`,
          level: s.quotaRestantGo <= 0.5 ? 'critique' : 'attention',
          title: `Quota faible · ${client?.nom || 'Client'}`,
          detail: `Il ne reste que ${formatGo(s.quotaRestantGo)} sur ${s.planNom}.`,
        });
      }
      if (daysLeft <= 3) {
        list.push({
          id: `e_${s.id}`,
          level: daysLeft <= 1 ? 'critique' : 'attention',
          title: `Expiration proche · ${client?.nom || 'Client'}`,
          detail: `Expire le ${formatDateFr(s.expiration)} (${daysLeft <= 0 ? 'expiré' : `dans ${daysLeft} j`}).`,
        });
      }
    }
    return list;
  }, [resellerSubs, state.clients]);

  return (
    <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
      <div className="px-6 py-4 border-b border-[#1E293B]">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">
          Centre d’alertes ({alerts.length})
        </h2>
      </div>
      <div className="divide-y divide-[#1E293B]">
        {alerts.map((a) => (
          <div key={a.id} className="px-6 py-4 flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-[#F1F5F9]">{a.title}</div>
              <p className="text-xs text-[#94A3B8]">{a.detail}</p>
            </div>
            <span
              className={`text-xs font-medium shrink-0 ${
                a.level === 'critique' ? 'text-[#DC2626]' : 'text-[#D97706]'
              }`}
            >
              {a.level === 'critique' ? 'Critique' : 'À surveiller'}
            </span>
          </div>
        ))}
        {alerts.length === 0 && (
          <p className="p-8 text-center text-sm text-[#94A3B8]">
            Aucune alerte de quota ou d’expiration en cours.
          </p>
        )}
      </div>
    </section>
  );
}

/* =========================== HISTORY =========================== */

export function KjvpnHistoryView({ state, role }: { state: KjvpnState; role: KjvpnRole }) {
  const rows =
    role === 'reseller'
      ? state.history.filter((h) => h.resellerId === state.activeResellerId || !h.resellerId)
      : state.history;

  return (
    <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
              <th className="py-3 px-5">Opération</th>
              <th className="py-3 px-4">Description</th>
              <th className="py-3 px-4">Auteur</th>
              <th className="py-3 px-5 text-right">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] text-sm">
            {rows.map((h) => (
              <tr key={h.id} className="hover:bg-[#171F2B] transition-colors">
                <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{h.operation}</td>
                <td className="py-3 px-4 text-[#CBD5E1]">{h.description}</td>
                <td className="py-3 px-4 text-[#94A3B8] whitespace-nowrap">{h.acteur}</td>
                <td className="py-3 px-5 text-right tabular-nums text-[#94A3B8] whitespace-nowrap">
                  {formatDateFr(h.date)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* =========================== PANEL SETTINGS =========================== */

export function KjvpnSettingsView({
  state,
  onUpdate,
  onReset,
  onOpenVeltro,
  onNotify,
}: {
  state: KjvpnState;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState) => void;
  onReset: () => void;
  onOpenVeltro: () => void;
  onNotify: (msg: string) => void;
}) {
  const [domainInput, setDomainInput] = useState(state.authorizedDomains.join(', '));
  const [whatsappInput, setWhatsappInput] = useState(state.whatsappGroupUrl || '');
  const [activeFileId, setActiveFileId] = useState(KJVPN_BACKEND_PATCH_FILES[0].id);
  const [downloading, setDownloading] = useState(false);

  const activeFile =
    KJVPN_BACKEND_PATCH_FILES.find((f) => f.id === activeFileId) || KJVPN_BACKEND_PATCH_FILES[0];

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      await downloadKjvpnBackendPatchZip();
      onNotify('Pack backend KJVPN téléchargé (kjvpn-backend-patch.zip).');
    } catch {
      onNotify('Échec de la création du fichier ZIP.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      onNotify(`${activeFile.filename} copié.`);
    } catch {
      onNotify(`Impossible de copier ${activeFile.filename}.`);
    }
  };

  const saveDomains = (e: FormEvent) => {
    e.preventDefault();
    const list = domainInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) return;
    onUpdate((prev) => ({ ...prev, authorizedDomains: list }));
    onNotify('Domaines autorisés mis à jour.');
  };

  const saveWhatsapp = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = whatsappInput.trim();
    if (cleaned && !cleaned.startsWith('https://')) {
      onNotify('Le lien WhatsApp doit commencer par https://');
      return;
    }
    onUpdate((prev) => ({ ...prev, whatsappGroupUrl: cleaned }));
    onNotify(cleaned ? 'Lien du groupe WhatsApp enregistré (inclus dans le prochain export APK).' : 'Lien du groupe WhatsApp retiré.');
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Backend patch download & viewer */}
      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="p-6 border-b border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">
              Correctifs backend Express & API Android
            </h2>
            <p className="text-xs text-[#94A3B8] mt-1">
              Inclut <span className="font-mono text-[#CBD5E1]">server.js</span>,{' '}
              <span className="font-mono text-[#CBD5E1]">serveurs-avances.js</span> (gRPC + REALITY),{' '}
              <span className="font-mono text-[#CBD5E1]">api-mobile.js</span>,{' '}
              <span className="font-mono text-[#CBD5E1]">ws-to-ws-proxy/</span> (relais VLESS transparent),{' '}
              <span className="font-mono text-[#CBD5E1]">.env.example</span>, Nginx et guide PM2.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadZip}
            className={btnPrimary}
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Préparation…' : 'Télécharger le pack (.zip)'}
          </button>
        </div>

        <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0D1219] flex items-center gap-1.5 overflow-x-auto">
          {KJVPN_BACKEND_PATCH_FILES.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => setActiveFileId(file.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                activeFile.id === file.id
                  ? 'bg-[#1E293B] text-[#10B981]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {file.filename}
            </button>
          ))}
        </div>

        <div className="px-5 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#94A3B8]">{activeFile.description}</p>
          <button type="button" onClick={handleCopyFile} className={btnGhost}>
            <Copy className="w-3.5 h-3.5" />
            Copier {activeFile.filename}
          </button>
        </div>

        <div className="p-4 bg-[#0B0F14] overflow-x-auto max-h-[380px] overflow-y-auto">
          <pre className="text-[12px] leading-relaxed font-mono text-[#CBD5E1] whitespace-pre">
            {activeFile.content}
          </pre>
        </div>
      </section>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">Connexion au backend Express</h2>
          <p className="text-xs text-[#94A3B8] mt-1">
            Ce panel utilise une sauvegarde locale instantanée en mode aperçu. Pour le relier à
            votre serveur Node.js / SQLite, configurez la variable <span className="font-mono text-[#CBD5E1]">VITE_API_URL</span>.
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-[#0D1219] border border-[#1E293B] font-mono text-xs text-[#10B981]">
          VITE_API_URL={API_BASE_URL}
        </div>

        <form onSubmit={saveDomains} className="space-y-2 pt-2">
          <label className="text-xs font-medium text-[#CBD5E1]">
            Domaines de référence (optionnel — aucune restriction sur SNI ou Host WS)
          </label>
          <p className="text-[11px] text-[#64748B]">
            Tout SNI, tout Host WebSocket et toute adresse IP/domaine sont désormais acceptés dans les liens <span className="font-mono">vless://</span>.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              className={`${inputCls} font-mono`}
            />
            <button type="submit" className={btnPrimary}>
              Enregistrer
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] p-6 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F1F5F9]">Communauté · Groupe WhatsApp</h3>
          <p className="text-xs text-[#94A3B8] mt-1">
            Ce lien s’affichera tout en bas de l’écran d’accueil de l’APK Android pour permettre aux clients de rejoindre votre groupe en un clic.
          </p>
        </div>
        <form onSubmit={saveWhatsapp} className="flex flex-col sm:flex-row gap-2">
          <input
            value={whatsappInput}
            onChange={(e) => setWhatsappInput(e.target.value)}
            placeholder="https://chat.whatsapp.com/..."
            className={`${inputCls} font-mono`}
          />
          <button type="submit" className={btnPrimary}>
            Enregistrer
          </button>
        </form>
      </section>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">Outils Client Android / VLESS</h3>
          <p className="text-xs text-[#94A3B8]">
            Ouvrir l’espace Veltro (tunnel aperçu, QR codes, script VPS Xray et export Kotlin).
          </p>
        </div>
        <button type="button" onClick={onOpenVeltro} className={btnGhost}>
          <Smartphone className="w-3.5 h-3.5" />
          Ouvrir Veltro
        </button>
      </section>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">Données de démonstration</h3>
          <p className="text-xs text-[#94A3B8]">
            Restaurer l’état initial de démonstration KJVPN dans ce navigateur.
          </p>
        </div>
        <button type="button" onClick={onReset} className={btnGhost}>
          <RotateCcw className="w-3.5 h-3.5" />
          Réinitialiser
        </button>
      </section>
    </div>
  );
}

/* =========================== PROTOCOLES (REVENDEUR) =========================== */

const PROTOCOL_CARDS: {
  kind: ServerKind;
  eyebrow: string;
  title: string;
  description: string;
  transportHint: string;
  icon: typeof Globe;
}[] = [
  {
    kind: 'vless',
    eyebrow: 'VLESS',
    title: 'VLESS / V2Ray',
    description:
      'VLESS avec transport WebSocket, TCP ou gRPC. Chiffrement TLS ou REALITY selon les serveurs configurés.',
    transportHint: 'WS · /ws · TLS',
    icon: Globe,
  },
  {
    kind: 'ssh',
    eyebrow: 'SSH',
    title: 'SSH Tunnel',
    description:
      'Comptes SSH directs avec payload HTTP et WebSocket. Comptes restreints au tunnel sans accès shell.',
    transportHint: 'SSH · 22 / HTTP · 8080',
    icon: Server,
  },
  {
    kind: 'payload',
    eyebrow: 'PAYLOAD',
    title: 'Custom Payload',
    description:
      'Relais HTTP / WebSocket personnalisable pour les profils dédiés selon les réseaux mobiles configurés.',
    transportHint: 'HTTP / WS · 8080',
    icon: Terminal,
  },
  {
    kind: 'udp',
    eyebrow: 'ZiVPN',
    title: 'UDP / ZiVPN',
    description:
      'Connexion UDP compatible ZiVPN avec plage de ports dédiée et obfuscation configurée côté serveur.',
    transportHint: 'UDP · 5667 / 6000-19999',
    icon: Wifi,
  },
];

export function KjvpnResellerProtocolsView({ state }: { state: KjvpnState }) {
  const reseller =
    state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0];
  const allowed = new Set<ServerKind>(reseller?.allowedProtocols || ['vless']);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#F1F5F9]">Protocoles disponibles</h2>
          <p className="text-xs text-[#94A3B8] mt-1">
            Statut des serveurs KJVPN et autorisations actives pour{' '}
            <span className="text-[#CBD5E1] font-medium">{reseller?.nom || 'votre compte'}</span>.
            Aucun mot de passe ni lien technique n’est exposé.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[#10B981]">
          {allowed.size} / {PROTOCOL_CARDS.length} autorisés
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PROTOCOL_CARDS.map((card) => {
          const Icon = card.icon;
          const matchingServers = state.servers.filter((s) => {
            const k: ServerKind =
              s.kind ||
              (s.protocole === 'udp' || s.protocole === 'payload' || s.protocole === 'ssh'
                ? s.protocole
                : 'vless');
            return k === card.kind;
          });
          const active = matchingServers.some((s) => s.enLigne);
          const authorized = allowed.has(card.kind);

          return (
            <article
              key={card.kind}
              className="rounded-2xl bg-[#121821] border border-[#1E293B] p-6 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#10B981]/12 border border-[#10B981]/20 text-[#10B981] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                    active
                      ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                      : 'bg-[#0D1219] border-[#1E293B] text-[#64748B]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-[#10B981]' : 'bg-[#64748B]'
                    }`}
                  />
                  {active ? 'Activé' : 'Non activé'}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-wider text-[#10B981] uppercase">
                  {card.eyebrow}
                </div>
                <h3 className="text-xl font-bold text-[#F1F5F9] tracking-tight">{card.title}</h3>
                <p className="text-sm text-[#94A3B8] leading-relaxed">{card.description}</p>
              </div>

              <div className="pt-3 mt-auto border-t border-[#1E293B] space-y-2.5">
                <div className="font-mono text-xs text-[#64748B] flex items-center justify-between gap-2">
                  <span>{card.transportHint}</span>
                  {matchingServers.length > 0 && (
                    <span className="tabular-nums text-[#94A3B8]">
                      {matchingServers.length} serveur{matchingServers.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <div
                  className={`text-sm font-medium ${
                    authorized ? 'text-[#10B981]' : 'text-[#64748B]'
                  }`}
                >
                  {authorized
                    ? 'Autorisé pour vos comptes'
                    : 'Non autorisé pour vos comptes'}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}


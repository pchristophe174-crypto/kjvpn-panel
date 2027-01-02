import { useMemo, useState, type FormEvent } from 'react';
import { Copy, Download, ExternalLink, Eye, EyeOff, Globe, KeyRound, RotateCcw, Server, Smartphone, Terminal, Wifi } from 'lucide-react';
import type { KjvpnRole, KjvpnState, ServerKind } from '../../types/kjvpn';
import {
  API_BASE_URL,
  ZIVPN_OFFICIAL_URL,
  daysFromNow,
  downloadPlainTextFile,
  downloadZivpnPlainFile,
  formatDataSmart,
  formatDateFr,
  formatGo,
  formatRelayShareText,
  formatZivpnShareText,
  generateActivationToken,
  generateZivpnPassword,
  getServerKind,
  parseVlessDomainCheck,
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

export function KjvpnDistributeView({ state, role, onUpdate, onNotify }: SharedProps) {
  const activeReseller =
    state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0];
  const activeSubAdmin =
    state.subAdmins.find((s) => s.id === state.activeSubAdminId) || state.subAdmins[0];

  const isAdmin = role === 'admin';
  const isSubAdmin = role === 'subadmin';
  const isReseller = role === 'reseller';

  const canUseRelay =
    isAdmin ||
    (isSubAdmin && Boolean(activeSubAdmin?.permissions.relayServers)) ||
    (isReseller && Boolean(activeReseller?.allowRelayServers));

  const allowedProtocols = useMemo(
    () => new Set<ServerKind>(activeReseller?.allowedProtocols || ['vless']),
    [activeReseller]
  );

  const clients = useMemo(
    () =>
      isReseller
        ? activeReseller
          ? state.clients.filter((c) => c.resellerId === activeReseller.id && c.statut === 'actif')
          : []
        : state.clients.filter((c) => c.statut === 'actif'),
    [state.clients, isReseller, activeReseller]
  );

  const availableServices = useMemo(
    () =>
      state.services.filter((svc) =>
        isReseller
          ? svc.actif && allowedProtocols.has(getServerKind(svc.protocole))
          : svc.actif
      ),
    [state.services, isReseller, allowedProtocols]
  );

  const udpServers = useMemo(
    () =>
      state.servers.filter(
        (s) =>
          (getServerKind(s.protocole) === 'udp' || s.kind === 'udp') &&
          (canUseRelay || s.sourceMode !== 'relay')
      ),
    [state.servers, canUseRelay]
  );

  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [deviceId, setDeviceId] = useState('');
  const [serviceId, setServiceId] = useState(availableServices[0]?.id || '');
  const [sourceMode, setSourceMode] = useState<'own' | 'relay'>('own');
  const [relayServerId, setRelayServerId] = useState('');
  const [relayHost, setRelayHost] = useState('');
  const [relayPort, setRelayPort] = useState('5667');
  const [relayObfs, setRelayObfs] = useState('zivpn');
  const [relaySni, setRelaySni] = useState('');
  const [relayVlessUri, setRelayVlessUri] = useState('');
  const [relaySshUser, setRelaySshUser] = useState('');
  const [relaySshPassword, setRelaySshPassword] = useState('');
  const [relayPayload, setRelayPayload] = useState('');
  const [showRelaySecret, setShowRelaySecret] = useState(false);

  const [zivpnServerId, setZivpnServerId] = useState(udpServers[0]?.id || '');
  const [zivpnPasswordInput, setZivpnPasswordInput] = useState('');
  const [showZivpnInputPwd, setShowZivpnInputPwd] = useState(false);
  const [showZivpnResultPwd, setShowZivpnResultPwd] = useState(true);
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [quotaUnit, setQuotaUnit] = useState<'mo' | 'go'>('go');
  const [goAmount, setGoAmount] = useState('10');
  const [daysAmount, setDaysAmount] = useState('30');
  const [lastResult, setLastResult] = useState<{
    token: string;
    serviceNom: string;
    modeLabel: string;
    sourceMode: 'own' | 'relay';
    kind: ServerKind;
    volumeLabel: string;
    days: number;
    clientNom: string;
    isUdp: boolean;
    expirationIso: string;
    zivpn?: {
      host: string;
      port: string;
      obfs: string;
      password: string;
    };
    relay?: {
      kind: 'vless' | 'ssh' | 'payload';
      host: string;
      port: string;
      sni?: string;
      transport?: string;
      security?: string;
      vlessUri?: string;
      sshUsername?: string;
      sshPassword?: string;
      payload?: string;
    };
  } | null>(null);

  const clientDevices = useMemo(
    () => state.devices.filter((d) => d.clientId === clientId && d.statut === 'autorise'),
    [state.devices, clientId]
  );

  const selectedService =
    availableServices.find((s) => s.id === serviceId) || availableServices[0] || null;
  const selectedKind: ServerKind = selectedService ? getServerKind(selectedService.protocole) : 'vless';
  const selectedUdpServer =
    udpServers.find((s) => s.id === zivpnServerId) || udpServers[0] || null;
  const serversForKind = useMemo(
    () =>
      state.servers
        .filter((s) => (s.kind || getServerKind(s.protocole)) === selectedKind)
        .sort((a, b) => Number(b.sourceMode === 'relay') - Number(a.sourceMode === 'relay')),
    [state.servers, selectedKind]
  );
  const selectedClientObj = clients.find((c) => c.id === clientId) || null;
  const targetQuotaReseller = isReseller
    ? activeReseller || null
    : selectedClientObj?.resellerId
      ? state.resellers.find((r) => r.id === selectedClientObj.resellerId) || null
      : null;
  const effectiveSourceMode: 'own' | 'relay' = canUseRelay ? sourceMode : 'own';
  const remaining = targetQuotaReseller
    ? Math.max(0, targetQuotaReseller.quotaTotalGo - targetQuotaReseller.quotaUtiliseGo)
    : 0;

  const resetRelayInputs = (kind: ServerKind) => {
    setRelayServerId('');
    setRelayHost('');
    setRelayPort(kind === 'udp' ? '5667' : kind === 'payload' ? '8080' : '443');
    setRelayObfs('zivpn');
    setRelaySni('');
    setRelayVlessUri('');
    setRelaySshUser('');
    setRelaySshPassword('');
    setRelayPayload('');
    setZivpnPasswordInput('');
  };

  const applyRelayServerPreset = (id: string) => {
    setRelayServerId(id);
    if (!id) return;
    const srv = serversForKind.find((s) => s.id === id);
    if (!srv) return;
    setRelayHost(srv.domaine);
    setRelayPort(String(srv.port || (selectedKind === 'udp' ? 5667 : 443)));
    setRelayObfs(srv.udpObfs || 'zivpn');
    setRelaySni(srv.sni || srv.hostHeader || '');
    setRelaySshUser(srv.sshUsername || '');
    setRelayPayload(srv.customPayload || '');
  };

  const handleQuotaUnitSwitch = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === quotaUnit) return;
    const current = Number(goAmount);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextUnit === 'mo'
          ? Math.round(current * 1024 * 100) / 100
          : Math.round((current / 1024) * 10000) / 10000;
      setGoAmount(String(converted));
    }
    setQuotaUnit(nextUnit);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isReseller && !activeReseller) return;
    const rawAmount = Number(goAmount);
    const go = isUnlimited
      ? 0
      : Number.isFinite(rawAmount) && rawAmount > 0
        ? Math.round((quotaUnit === 'mo' ? rawAmount / 1024 : rawAmount) * 100000) / 100000
        : 0;
    const days = Math.max(1, Number(daysAmount) || 30);
    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      onNotify('Sélectionnez un client actif.');
      return;
    }
    if (!selectedService) {
      onNotify(
        isReseller
          ? 'Aucun service autorisé n’est disponible pour votre compte revendeur.'
          : 'Aucun service VPN actif n’est disponible.'
      );
      return;
    }
    const chargeReseller = isReseller
      ? activeReseller || null
      : isSubAdmin && client.resellerId
        ? state.resellers.find((r) => r.id === client.resellerId) || null
        : null;
    if (!isUnlimited && go <= 0) {
      onNotify(`Indiquez un volume valide en ${quotaUnit === 'mo' ? 'Mo' : 'Go'}.`);
      return;
    }
    if (!isUnlimited && chargeReseller) {
      const available = Math.max(0, chargeReseller.quotaTotalGo - chargeReseller.quotaUtiliseGo);
      if (go > available) {
        onNotify(`Quota insuffisant pour ${chargeReseller.nom} (disponible : ${formatDataSmart(available)}).`);
        return;
      }
    }

    const isUdp = selectedKind === 'udp';
    let zivpnInfo: { host: string; port: string; obfs: string; password: string } | undefined;
    let relayInfo:
      | {
          kind: 'vless' | 'ssh' | 'payload';
          host: string;
          port: string;
          sni?: string;
          transport?: string;
          security?: string;
          vlessUri?: string;
          sshUsername?: string;
          sshPassword?: string;
          payload?: string;
        }
      | undefined;
    let metaRelayHost: string | undefined;
    let metaRelayPort: string | undefined;

    if (isUdp) {
      if (effectiveSourceMode === 'relay') {
        const host = relayHost.trim();
        const portVal = relayPort.trim() || '5667';
        const obfs = relayObfs.trim() || 'zivpn';
        const chosenPwd = zivpnPasswordInput.trim();
        if (!host) {
          onNotify('Indiquez l’IP ou le domaine du serveur UDP ZiVPN existant.');
          return;
        }
        if (chosenPwd.length < 4) {
          onNotify('Saisissez le mot de passe ZiVPN existant (au moins 4 caractères).');
          return;
        }
        zivpnInfo = { host, port: portVal, obfs, password: chosenPwd };
        metaRelayHost = host;
        metaRelayPort = portVal;
      } else {
        const chosenPwd = zivpnPasswordInput.trim();
        if (chosenPwd && chosenPwd.length < 4) {
          onNotify('Le mot de passe ZiVPN doit contenir au moins 4 caractères.');
          return;
        }
        const finalPwd = chosenPwd || generateZivpnPassword(8);
        const host = selectedUdpServer?.domaine || selectedService.domaine || 'kjvpn.kjfbtech.xyz';
        const port = selectedUdpServer
          ? selectedUdpServer.udpPortRange
            ? `${selectedUdpServer.port} (plage ${selectedUdpServer.udpPortRange})`
            : String(selectedUdpServer.port)
          : '5667 (plage 6000-19999)';
        const obfs = selectedUdpServer?.udpObfs || 'zivpn';
        zivpnInfo = { host, port, obfs, password: finalPwd };
      }
    } else if (effectiveSourceMode === 'relay') {
      if (selectedKind === 'vless') {
        const trimmedUri = relayVlessUri.trim();
        if (trimmedUri) {
          const parsed = parseVlessDomainCheck(trimmedUri);
          if (parsed.error || !parsed.host) {
            onNotify(parsed.error || 'Lien vless:// invalide.');
            return;
          }
          metaRelayHost = parsed.host;
          metaRelayPort = String(parsed.port || 443);
          relayInfo = {
            kind: 'vless',
            host: parsed.host,
            port: metaRelayPort,
            sni: parsed.sni || parsed.hostHeader,
            transport: parsed.protocol,
            security: parsed.security,
            vlessUri: trimmedUri,
          };
        } else {
          const host = relayHost.trim();
          const portVal = relayPort.trim() || '443';
          if (!host) {
            onNotify('Collez un lien vless:// fonctionnel ou indiquez l’IP / domaine du serveur relais.');
            return;
          }
          metaRelayHost = host;
          metaRelayPort = portVal;
          relayInfo = {
            kind: 'vless',
            host,
            port: portVal,
            sni: relaySni.trim() || undefined,
          };
        }
      } else if (selectedKind === 'ssh') {
        const host = relayHost.trim();
        const portVal = relayPort.trim() || '443';
        const user = relaySshUser.trim();
        if (!host) {
          onNotify('Indiquez l’IP ou le domaine du serveur SSH existant.');
          return;
        }
        if (!user) {
          onNotify('Indiquez le nom d’utilisateur SSH.');
          return;
        }
        metaRelayHost = host;
        metaRelayPort = portVal;
        relayInfo = {
          kind: 'ssh',
          host,
          port: portVal,
          sni: relaySni.trim() || undefined,
          sshUsername: user,
          sshPassword: relaySshPassword.trim() || undefined,
        };
      } else {
        const host = relayHost.trim();
        const portVal = relayPort.trim() || '8080';
        const payload = relayPayload.trim();
        if (!host) {
          onNotify('Indiquez l’IP ou le domaine du serveur relais Payload.');
          return;
        }
        if (!payload) {
          onNotify('Renseignez le payload fonctionnel à envoyer au client.');
          return;
        }
        metaRelayHost = host;
        metaRelayPort = portVal;
        relayInfo = {
          kind: 'payload',
          host,
          port: portVal,
          sni: relaySni.trim() || undefined,
          payload,
        };
      }
    }

    const existingDevice = clientDevices.find((d) => d.id === deviceId);
    const token = existingDevice?.jetonActivation || generateActivationToken();
    const volumeLabel = isUnlimited ? 'Illimité' : formatDataSmart(go);
    const planLabel = `${selectedService.nom} · ${volumeLabel}`;
    const targetExpIso = (() => {
      const existingSub = state.subscriptions.find((s) => s.clientId === client.id);
      if (!existingSub) return daysFromNow(days);
      const base = Math.max(Date.now(), new Date(existingSub.expiration).getTime());
      return new Date(base + days * 86400000).toISOString();
    })();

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
                  : Math.round((s.quotaRestantGo + go) * 100000) / 100000,
                quotaInitialGo: isUnlimited ? 0 : Math.round((s.quotaInitialGo + go) * 100000) / 100000,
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
                resellerId: client.resellerId ?? (isReseller ? activeReseller?.id || null : null),
              },
              ...prev.subscriptions,
            ];

        // Jamais de mot de passe, payload ou lien vless:// en clair dans KjvpnState / localStorage
        const relayMeta = {
          sourceMode: effectiveSourceMode,
          ...(metaRelayHost ? { relayHost: metaRelayHost } : {}),
          ...(metaRelayPort ? { relayPort: metaRelayPort } : {}),
        };
        const updatedDevices = existingDevice
          ? prev.devices.map((d) =>
              d.id === existingDevice.id
                ? {
                    ...d,
                    ...relayMeta,
                    ...(zivpnInfo
                      ? {
                          zivpnHost: zivpnInfo.host,
                          zivpnPort: zivpnInfo.port,
                          zivpnObfs: zivpnInfo.obfs,
                          hasZivpnPassword: true,
                        }
                      : {}),
                  }
                : d
            )
          : [
              {
                id: uid('dev'),
                clientId: client.id,
                nom:
                  effectiveSourceMode === 'relay'
                    ? `Relais ${selectedKind.toUpperCase()} ${client.nom}`
                    : isUdp
                      ? `ZiVPN ${client.nom}`
                      : `Activation ${client.nom}`,
                identifiant: isUdp
                  ? `ZIV-${Date.now().toString(36).toUpperCase()}`
                  : effectiveSourceMode === 'relay'
                    ? `REL-${Date.now().toString(36).toUpperCase()}`
                    : `TOK-${Date.now().toString(36).toUpperCase()}`,
                jetonActivation: token,
                statut: 'autorise' as const,
                createdAt: new Date().toISOString(),
                ...relayMeta,
                ...(zivpnInfo
                  ? {
                      zivpnHost: zivpnInfo.host,
                      zivpnPort: zivpnInfo.port,
                      zivpnObfs: zivpnInfo.obfs,
                      hasZivpnPassword: true,
                    }
                  : {}),
              },
              ...prev.devices,
            ];

        return {
          ...prev,
          resellers: prev.resellers.map((r) =>
            chargeReseller && r.id === chargeReseller.id && !isUnlimited
              ? { ...r, quotaUtiliseGo: Math.round((r.quotaUtiliseGo + go) * 100000) / 100000 }
              : r
          ),
          subscriptions: updatedSubs,
          devices: updatedDevices,
        };
      },
      {
        op:
          effectiveSourceMode === 'relay'
            ? `Relais ${selectedKind.toUpperCase()} attribué`
            : isUdp
              ? 'Profil UDP ZiVPN généré'
              : isUnlimited
                ? 'Allocation illimitée'
                : 'Distribution data',
        desc: `${volumeLabel} · ${days} j · ${selectedService.nom} (${selectedKind.toUpperCase()}${effectiveSourceMode === 'relay' ? ' · relais' : ''}) → ${client.nom}`,
      }
    );

    setLastResult({
      token,
      serviceNom: selectedService.nom,
      modeLabel:
        effectiveSourceMode === 'relay'
          ? `${selectedKind.toUpperCase()} · Serveur relais`
          : PROTO_BADGE_LABEL[selectedKind],
      sourceMode: effectiveSourceMode,
      kind: selectedKind,
      volumeLabel,
      days,
      clientNom: client.nom,
      isUdp,
      expirationIso: targetExpIso,
      zivpn: zivpnInfo,
      relay: relayInfo,
    });
    setShowZivpnResultPwd(true);
    setZivpnPasswordInput('');
    setRelaySshPassword('');
    setRelayVlessUri('');
    setRelayPayload('');
    onNotify(
      isUdp
        ? `Fiche UDP ZiVPN (${effectiveSourceMode === 'relay' ? 'relais' : 'VPS principal'}) générée pour ${client.nom}.`
        : effectiveSourceMode === 'relay'
          ? `Configuration relais ${selectedKind.toUpperCase()} prête pour ${client.nom}.`
          : `${volumeLabel} (${selectedService.nom}) attribué à ${client.nom}.`
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="lg:col-span-7 rounded-2xl bg-[#121821] border border-[#1E293B] p-6">
        <h2 className="text-base font-semibold text-[#F1F5F9] mb-1">
          Distribuer un forfait par service
        </h2>
        <p className="text-xs text-[#94A3B8] mb-5">
          {isAdmin ? (
            'Distribution directe Super Admin — aucune limite revendeur appliquée.'
          ) : targetQuotaReseller ? (
            <>
              Solde disponible ({isReseller ? 'votre compte' : targetQuotaReseller.nom}) :{' '}
              <span className="font-mono tabular-nums text-[#10B981] font-semibold">
                {formatDataSmart(remaining)}
              </span>{' '}
              sur {formatDataSmart(targetQuotaReseller.quotaTotalGo)}
            </>
          ) : (
            'Sélectionnez un client de vos revendeurs pour vérifier le quota disponible.'
          )}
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
                {clients.map((c) => {
                  const owner = !isReseller && c.resellerId
                    ? state.resellers.find((r) => r.id === c.resellerId)
                    : null;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.nom}
                      {c.telephone ? ` (${c.telephone})` : ''}
                      {owner ? ` — ${owner.nom}` : isAdmin ? ' — Direct' : ''}
                    </option>
                  );
                })}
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
              {isReseller
                ? '2. Service VPN attribué (selon vos protocoles autorisés)'
                : '2. Service VPN attribué'}
            </label>
            {availableServices.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#0D1219] border border-[#D97706]/40 text-xs text-[#FCD34D]">
                {isReseller
                  ? 'Aucun service actif ne correspond à vos protocoles autorisés. Contactez le Super Admin.'
                  : 'Aucun service VPN actif. Activez-en un dans Services VPN.'}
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
                      onClick={() => {
                        setServiceId(svc.id);
                        resetRelayInputs(kind);
                      }}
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
                Quota limité (Mo / Go)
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
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[#CBD5E1]">
                    Volume à distribuer ({quotaUnit === 'mo' ? 'Mo' : 'Go'})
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
                  min={quotaUnit === 'mo' ? '1' : '0.01'}
                  step="any"
                  required
                  value={goAmount}
                  onChange={(e) => setGoAmount(e.target.value)}
                  placeholder={quotaUnit === 'mo' ? 'Ex : 700' : 'Ex : 10'}
                  className={inputCls}
                />
                {Number(goAmount) > 0 && (
                  <div className="text-[11px] text-[#64748B] font-mono">
                    ={' '}
                    {quotaUnit === 'mo'
                      ? formatGo(Number(goAmount) / 1024)
                      : `${Math.round(Number(goAmount) * 1024).toLocaleString('fr-FR')} Mo`}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg bg-[#10B981]/8 border border-[#10B981]/25 px-3.5 py-2.5 flex items-center text-xs text-[#10B981]">
                Accès illimité pendant toute la durée choisie (aucun quota déduit).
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

          {(canUseRelay || selectedKind === 'udp') && (
            <div className="p-4 rounded-xl bg-[#0D1219] border border-[#1E293B] space-y-3">
              {canUseRelay && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">
                    4. Source de la configuration ({selectedKind.toUpperCase()})
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#121821] border border-[#1E293B]">
                    <button
                      type="button"
                      onClick={() => setSourceMode('own')}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                        effectiveSourceMode === 'own'
                          ? 'bg-[#10B981]/15 text-[#10B981]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Mon VPS principal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMode('relay');
                        setRelayPort(
                          selectedKind === 'udp' ? '5667' : selectedKind === 'payload' ? '8080' : '443'
                        );
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                        effectiveSourceMode === 'relay'
                          ? 'bg-[#D97706]/20 text-[#FCD34D]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Utiliser un serveur existant (relais)
                    </button>
                  </div>
                </div>
              )}

            {effectiveSourceMode === 'own' && selectedKind === 'udp' && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981]">
                  <Wifi className="w-3.5 h-3.5" />
                  Nouveau profil UDP ZiVPN sur votre VPS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Serveur UDP ZiVPN</label>
                    <select
                      value={selectedUdpServer?.id || ''}
                      onChange={(e) => setZivpnServerId(e.target.value)}
                      className={inputCls}
                    >
                      {udpServers.length > 0 ? (
                        udpServers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nom} ({s.domaine}){s.sourceMode === 'relay' ? ' · Relais' : ''}
                          </option>
                        ))
                      ) : (
                        <option value="">Serveur par défaut (kjvpn.kjfbtech.xyz)</option>
                      )}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Mot de passe ZiVPN (optionnel)
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showZivpnInputPwd ? 'text' : 'password'}
                          value={zivpnPasswordInput}
                          onChange={(e) => setZivpnPasswordInput(e.target.value)}
                          placeholder="Vide = généré auto."
                          className={`${inputCls} pr-9 font-mono text-xs`}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowZivpnInputPwd((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                          aria-label="Afficher ou masquer le mot de passe"
                        >
                          {showZivpnInputPwd ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setZivpnPasswordInput(generateZivpnPassword(8));
                          setShowZivpnInputPwd(true);
                        }}
                        className={btnGhost}
                        title="Générer un mot de passe unique"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Générer
                      </button>
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  Un seul serveur UDP ZiVPN gère 100+ clients, chacun avec son mot de passe unique.
                  Ce mot de passe n’est jamais gardé en clair dans le navigateur.
                </p>
              </div>
            )}

            {canUseRelay && effectiveSourceMode === 'relay' && (
              <div className="space-y-3 pt-1">
                <div className="p-3 rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 text-[11px] text-[#FCD34D] leading-relaxed space-y-1">
                  <p className="font-medium">
                    Quota compté dans le panel, coupure technique à gérer sur le serveur relais.
                  </p>
                  <p className="text-[#FCD34D]/85">
                    Aucune restriction d’IP ou de domaine. Les mots de passe, payloads et liens ne
                    sont jamais enregistrés dans le navigateur.
                  </p>
                </div>

                {serversForKind.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Pré-remplir depuis un serveur enregistré (optionnel)
                    </label>
                    <select
                      value={relayServerId}
                      onChange={(e) => applyRelayServerPreset(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">Saisie manuelle…</option>
                      {serversForKind.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nom} ({s.domaine}:{s.port}){s.sourceMode === 'relay' ? ' · Relais' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {selectedKind === 'udp' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">IP ou domaine du serveur</label>
                      <input
                        value={relayHost}
                        onChange={(e) => setRelayHost(e.target.value)}
                        placeholder="203.0.113.10 ou relay.exemple.com"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#CBD5E1]">Port UDP</label>
                        <input
                          value={relayPort}
                          onChange={(e) => setRelayPort(e.target.value)}
                          placeholder="5667"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#CBD5E1]">Obfs</label>
                        <input
                          value={relayObfs}
                          onChange={(e) => setRelayObfs(e.target.value)}
                          placeholder="zivpn"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Mot de passe ZiVPN existant
                      </label>
                      <div className="relative">
                        <input
                          type={showZivpnInputPwd ? 'text' : 'password'}
                          value={zivpnPasswordInput}
                          onChange={(e) => setZivpnPasswordInput(e.target.value)}
                          placeholder="Mot de passe fonctionnel de ce serveur"
                          className={`${inputCls} pr-9 font-mono text-xs`}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowZivpnInputPwd((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                          aria-label="Afficher ou masquer le mot de passe"
                        >
                          {showZivpnInputPwd ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {selectedKind === 'vless' && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Coller un lien vless:// fonctionnel (recommandé)
                      </label>
                      <textarea
                        rows={2}
                        value={relayVlessUri}
                        onChange={(e) => setRelayVlessUri(e.target.value)}
                        placeholder="vless://uuid@ip-ou-domaine:443?type=ws&security=tls&sni=…"
                        className={`${inputCls} py-2.5 font-mono text-xs`}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="text-xs font-medium text-[#CBD5E1]">
                          Ou IP / domaine (si pas de lien)
                        </label>
                        <input
                          value={relayHost}
                          onChange={(e) => setRelayHost(e.target.value)}
                          placeholder="relay.exemple.com"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
                        <input
                          value={relayPort}
                          onChange={(e) => setRelayPort(e.target.value)}
                          placeholder="443"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {selectedKind === 'ssh' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">IP ou domaine SSH</label>
                      <input
                        value={relayHost}
                        onChange={(e) => setRelayHost(e.target.value)}
                        placeholder="203.0.113.10"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
                      <input
                        value={relayPort}
                        onChange={(e) => setRelayPort(e.target.value)}
                        placeholder="443"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">Utilisateur SSH</label>
                      <input
                        value={relaySshUser}
                        onChange={(e) => setRelaySshUser(e.target.value)}
                        placeholder="client01"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Mot de passe (optionnel)
                      </label>
                      <div className="relative">
                        <input
                          type={showRelaySecret ? 'text' : 'password'}
                          value={relaySshPassword}
                          onChange={(e) => setRelaySshPassword(e.target.value)}
                          placeholder="Laisser vide si déjà transmis"
                          className={`${inputCls} pr-9 font-mono text-xs`}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRelaySecret((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                          aria-label="Afficher ou masquer le mot de passe"
                        >
                          {showRelaySecret ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">SNI / Host (optionnel)</label>
                      <input
                        value={relaySni}
                        onChange={(e) => setRelaySni(e.target.value)}
                        placeholder="bug.operateur.cm"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                  </div>
                )}

                {selectedKind === 'payload' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="text-xs font-medium text-[#CBD5E1]">IP ou domaine relais</label>
                        <input
                          value={relayHost}
                          onChange={(e) => setRelayHost(e.target.value)}
                          placeholder="203.0.113.10"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
                        <input
                          value={relayPort}
                          onChange={(e) => setRelayPort(e.target.value)}
                          placeholder="8080"
                          className={`${inputCls} font-mono text-xs`}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">Payload fonctionnel</label>
                      <textarea
                        rows={2}
                        value={relayPayload}
                        onChange={(e) => setRelayPayload(e.target.value)}
                        placeholder="GET / HTTP/1.1[crlf]Host: ..."
                        className={`${inputCls} py-2.5 font-mono text-xs`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">SNI / Host (optionnel)</label>
                      <input
                        value={relaySni}
                        onChange={(e) => setRelaySni(e.target.value)}
                        placeholder="bug.operateur.cm"
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
          )}

          <button type="submit" disabled={availableServices.length === 0} className={btnPrimary}>
            {selectedKind === 'udp'
              ? effectiveSourceMode === 'relay'
                ? 'Générer la fiche UDP relais'
                : 'Générer la fiche UDP ZiVPN'
              : effectiveSourceMode === 'relay'
                ? `Générer la config relais ${selectedKind.toUpperCase()}`
                : 'Attribuer et générer le jeton KJVPN'}
          </button>
        </form>
      </section>

      <section className="lg:col-span-5 rounded-2xl bg-[#121821] border border-[#1E293B] p-6 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">Résumé & activation client</h3>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Pour <strong className="text-[#CBD5E1]">VLESS / SSH / Payload</strong>, le client se
            connecte directement dans l’app <strong className="text-[#CBD5E1]">KJVPN</strong>. Pour{' '}
            <strong className="text-[#CBD5E1]">UDP ZiVPN</strong>, une fiche complète prête à
            copier pour l’application ZiVPN est générée.
          </p>
        </div>

        {lastResult ? (
          <div className="p-4 rounded-xl bg-[#0D1219] border border-[#10B981]/40 space-y-3">
            <div className="space-y-1.5 text-xs">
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
                <span className="text-[#94A3B8]">Source</span>
                <span
                  className={`font-medium ${
                    lastResult.sourceMode === 'relay' ? 'text-[#FCD34D]' : 'text-[#10B981]'
                  }`}
                >
                  {lastResult.sourceMode === 'relay' ? 'Relais / serveur existant' : 'Mon VPS principal'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Valide jusqu’au</span>
                <span className="font-mono text-[#CBD5E1]">
                  {formatDateFr(lastResult.expirationIso)}
                </span>
              </div>
            </div>

            {lastResult.isUdp && lastResult.zivpn ? (
              <>
                <div className="pt-2.5 border-t border-[#1E293B] space-y-2 text-xs">
                  <div className="text-[10px] uppercase tracking-wider text-[#10B981] font-semibold">
                    Fiche à saisir dans l’app ZiVPN
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94A3B8]">Serveur</span>
                    <span className="font-mono text-[#F1F5F9] break-all text-right">
                      {lastResult.zivpn.host}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94A3B8]">Port / Plage</span>
                    <span className="font-mono text-[#CBD5E1] text-right">
                      {lastResult.zivpn.port}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94A3B8]">Obfuscation</span>
                    <span className="font-mono text-[#CBD5E1]">{lastResult.zivpn.obfs}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[#94A3B8]">Mot de passe</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-[#10B981]">
                        {showZivpnResultPwd ? lastResult.zivpn.password : '••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowZivpnResultPwd((v) => !v)}
                        className="text-[#64748B] hover:text-[#CBD5E1]"
                        aria-label="Afficher ou masquer"
                      >
                        {showZivpnResultPwd ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = formatZivpnShareText({
                        clientNom: lastResult.clientNom,
                        host: lastResult.zivpn!.host,
                        port: lastResult.zivpn!.port,
                        obfs: lastResult.zivpn!.obfs,
                        password: lastResult.zivpn!.password,
                        expirationIso: lastResult.expirationIso,
                      });
                      try {
                        await navigator.clipboard.writeText(txt);
                        onNotify('Fiche ZiVPN copiée pour WhatsApp.');
                      } catch {
                        onNotify('Copie impossible — sélectionnez le texte manuellement.');
                      }
                    }}
                    className={btnPrimary}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copier la fiche ZiVPN
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadZivpnPlainFile({
                        clientNom: lastResult.clientNom,
                        host: lastResult.zivpn!.host,
                        port: lastResult.zivpn!.port,
                        obfs: lastResult.zivpn!.obfs,
                        password: lastResult.zivpn!.password,
                        expirationIso: lastResult.expirationIso,
                      });
                      onNotify('Fiche ZiVPN (.txt) téléchargée.');
                    }}
                    className={btnGhost}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Télécharger (.txt)
                  </button>
                  <a
                    href={ZIVPN_OFFICIAL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={btnGhost}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Site ZiVPN
                  </a>
                </div>
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  La fiche <span className="font-mono text-[#CBD5E1]">.txt</span> reste ouverte et
                  lisible (serveur + mot de passe visibles). L’app ZiVPN utilisant un format{' '}
                  <span className="font-mono">.ziv</span> chiffré propriétaire, on ne génère pas de
                  faux <span className="font-mono">.ziv</span> incompatible.
                </p>
                {lastResult.sourceMode === 'relay' && (
                  <p className="text-[11px] text-[#FCD34D] leading-relaxed">
                    Rappel : quota compté dans le panel, coupure technique à gérer sur le serveur relais.
                  </p>
                )}
              </>
            ) : lastResult.relay ? (
              <>
                <div className="pt-2.5 border-t border-[#1E293B] space-y-2 text-xs">
                  <div className="text-[10px] uppercase tracking-wider text-[#FCD34D] font-semibold">
                    Configuration relais {lastResult.relay.kind.toUpperCase()}
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94A3B8]">Serveur</span>
                    <span className="font-mono text-[#F1F5F9] break-all text-right">
                      {lastResult.relay.host}:{lastResult.relay.port}
                    </span>
                  </div>
                  {lastResult.relay.transport && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Transport / Sécurité</span>
                      <span className="font-mono text-[#CBD5E1]">
                        {lastResult.relay.transport.toUpperCase()} ·{' '}
                        {(lastResult.relay.security || 'none').toUpperCase()}
                      </span>
                    </div>
                  )}
                  {lastResult.relay.sni && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">SNI / Host</span>
                      <span className="font-mono text-[#CBD5E1] break-all text-right">
                        {lastResult.relay.sni}
                      </span>
                    </div>
                  )}
                  {lastResult.relay.sshUsername && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Utilisateur SSH</span>
                      <span className="font-mono text-[#10B981]">
                        {lastResult.relay.sshUsername}
                      </span>
                    </div>
                  )}
                  {lastResult.relay.sshPassword && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Mot de passe SSH</span>
                      <span className="font-mono text-[#10B981]">
                        {showZivpnResultPwd ? lastResult.relay.sshPassword : '••••••••'}
                      </span>
                    </div>
                  )}
                  {lastResult.relay.payload && (
                    <div className="space-y-1 pt-1">
                      <span className="text-[#94A3B8]">Payload</span>
                      <pre className="p-2 rounded-lg bg-[#121821] border border-[#1E293B] font-mono text-[11px] text-[#CBD5E1] whitespace-pre-wrap break-all">
                        {lastResult.relay.payload}
                      </pre>
                    </div>
                  )}
                  {lastResult.relay.vlessUri && (
                    <div className="space-y-1 pt-1">
                      <span className="text-[#94A3B8]">Lien VLESS (en mémoire uniquement)</span>
                      <div className="p-2 rounded-lg bg-[#121821] border border-[#1E293B] font-mono text-[11px] text-[#10B981] break-all">
                        {lastResult.relay.vlessUri}
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = formatRelayShareText({
                        kind: lastResult.relay!.kind,
                        clientNom: lastResult.clientNom,
                        serviceNom: lastResult.serviceNom,
                        host: lastResult.relay!.host,
                        port: lastResult.relay!.port,
                        expirationIso: lastResult.expirationIso,
                        sni: lastResult.relay!.sni,
                        transport: lastResult.relay!.transport,
                        security: lastResult.relay!.security,
                        vlessUri: lastResult.relay!.vlessUri,
                        sshUsername: lastResult.relay!.sshUsername,
                        sshPassword: lastResult.relay!.sshPassword,
                        payload: lastResult.relay!.payload,
                      });
                      try {
                        await navigator.clipboard.writeText(txt);
                        onNotify('Configuration relais copiée.');
                      } catch {
                        onNotify('Copie impossible — sélectionnez le texte manuellement.');
                      }
                    }}
                    className={btnPrimary}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copier la config relais
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const txt = formatRelayShareText({
                        kind: lastResult.relay!.kind,
                        clientNom: lastResult.clientNom,
                        serviceNom: lastResult.serviceNom,
                        host: lastResult.relay!.host,
                        port: lastResult.relay!.port,
                        expirationIso: lastResult.expirationIso,
                        sni: lastResult.relay!.sni,
                        transport: lastResult.relay!.transport,
                        security: lastResult.relay!.security,
                        vlessUri: lastResult.relay!.vlessUri,
                        sshUsername: lastResult.relay!.sshUsername,
                        sshPassword: lastResult.relay!.sshPassword,
                        payload: lastResult.relay!.payload,
                      });
                      downloadPlainTextFile(
                        `relais-${lastResult.relay!.kind}-${lastResult.clientNom}`,
                        txt
                      );
                      onNotify('Fiche relais (.txt) téléchargée.');
                    }}
                    className={btnGhost}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Télécharger (.txt)
                  </button>
                </div>
                <p className="text-[11px] text-[#FCD34D] leading-relaxed">
                  Rappel : quota compté dans le panel, coupure technique à gérer sur le serveur relais.
                </p>
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  Cette configuration relais n’est pas conservée dans le navigateur : copiez-la ou
                  téléchargez-la avant de quitter la page.
                </p>
              </>
            ) : (
              <>
                <div className="pt-2 border-t border-[#1E293B]">
                  <div className="text-[10px] uppercase tracking-wider text-[#64748B] mb-1">
                    Jeton d’activation KJVPN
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
              </>
            )}
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-[#0D1219] border border-[#1E293B] text-center text-xs text-[#64748B]">
            Le récapitulatif et les identifiants générés apparaîtront ici.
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
          detail: `Il ne reste que ${formatDataSmart(s.quotaRestantGo)} sur ${s.planNom}.`,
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


import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Code2,
  Download,
  Power,
  QrCode,
  Shield,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionStatus,
  LogEntry,
  RoutingConfig,
  VlessProfile,
} from '../types/vpn';
import { ThroughputChart } from '../components/ThroughputChart';

interface ThroughputPoint {
  down: number;
  up: number;
}

interface TunnelViewProps {
  profiles: VlessProfile[];
  activeProfile: VlessProfile | null;
  status: ConnectionStatus;
  elapsedSeconds: number;
  throughputHistory: ThroughputPoint[];
  currentDown: number;
  currentUp: number;
  totalDownMb: number;
  totalUpMb: number;
  logs: LogEntry[];
  routing: RoutingConfig;
  settings: AppSettings;
  onToggleConnection: () => void;
  onSelectProfile: (id: string) => void;
  onOpenQr: (profile: VlessProfile) => void;
  onExportJson: (profile: VlessProfile) => void;
  onNavigateProfiles: () => void;
  onNavigateAndroid: () => void;
  onClearLogs: () => void;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function TunnelView({
  profiles,
  activeProfile,
  status,
  elapsedSeconds,
  throughputHistory,
  currentDown,
  currentUp,
  totalDownMb,
  totalUpMb,
  logs,
  routing,
  settings,
  onToggleConnection,
  onSelectProfile,
  onOpenQr,
  onExportJson,
  onNavigateProfiles,
  onNavigateAndroid,
  onClearLogs,
}: TunnelViewProps) {
  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || status === 'disconnecting';

  const statusLabel =
    status === 'connected'
      ? 'Tunnel VLESS actif'
      : status === 'connecting'
        ? 'Poignée de main en cours…'
        : status === 'disconnecting'
          ? 'Fermeture de l’interface TUN…'
          : 'Déconnecté';

  const routingModeLabel =
    routing.mode === 'global'
      ? 'Global'
      : routing.mode === 'bypass-lan'
        ? 'Contourner LAN'
        : 'Personnalisé';

  return (
    <div className="space-y-6">
      {/* Main 2-column balanced layout on desktop */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Primary Connection Anchor */}
        <section className="xl:col-span-5 bg-[#121821] border border-[#222D3D] rounded-2xl p-6 flex flex-col justify-between gap-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">
                {statusLabel}
              </h1>
              <p className="mt-1 text-xs text-[#94A3B8]">
                {isConnected ? (
                  <span className="inline-flex items-center gap-2 text-[#10B981] font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" aria-hidden="true" />
                    Chiffrement actif
                  </span>
                ) : (
                  'Prêt pour le service Android VpnService'
                )}
              </p>
            </div>
            <div className="text-right">
              <span className="block text-[11px] text-[#64748B]">Durée</span>
              <span className="text-sm font-mono tabular-nums text-[#E2E8F0]">
                {formatDuration(elapsedSeconds)}
              </span>
            </div>
          </div>

          {/* Central tactile VPN button */}
          <div className="py-4 flex flex-col items-center justify-center gap-5">
            <button
              type="button"
              onClick={onToggleConnection}
              disabled={!activeProfile || isBusy}
              aria-label={isConnected ? 'Déconnecter le VPN' : 'Connecter le VPN'}
              className={`relative w-44 h-44 rounded-full flex flex-col items-center justify-center gap-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#10B981]/40 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed ${
                isConnected
                  ? 'bg-[#10B981]/14 border-2 border-[#10B981] text-[#10B981] shadow-[0_0_48px_-12px_rgba(16,185,129,0.5)]'
                  : isBusy
                    ? 'bg-[#F59E0B]/10 border-2 border-[#F59E0B]/70 text-[#F59E0B]'
                    : 'bg-[#0B0F14] border-2 border-[#2A3749] text-[#E2E8F0] hover:border-[#10B981]/70 hover:text-[#10B981]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-3 rounded-full border transition-colors ${
                  isConnected
                    ? 'border-[#10B981]/35'
                    : isBusy
                      ? 'border-[#F59E0B]/35 animate-pulse'
                      : 'border-[#1E293B]'
                }`}
              />
              <Power className="w-10 h-10 relative z-10" strokeWidth={1.8} />
              <span className="text-xs font-semibold relative z-10 tracking-wide">
                {isConnected ? 'Déconnecter' : isBusy ? 'Patientez…' : 'Connecter'}
              </span>
            </button>

            <p className="text-xs text-center text-[#64748B] max-w-xs leading-relaxed">
              Simulation interactive côté navigateur. Pour router le trafic réel d’un smartphone Android, utilisez le QR code ou l’export Kotlin/Xray.
            </p>
          </div>

          {/* Active node summary & quick actions */}
          {activeProfile ? (
            <div className="pt-5 border-t border-[#222D3D] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                    {isConnected ? (
                      <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
                    ) : (
                      <Shield className="w-4 h-4 text-[#94A3B8] shrink-0" />
                    )}
                    <span className="truncate">{activeProfile.name}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#94A3B8] truncate font-mono">
                    {activeProfile.address}:{activeProfile.port}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onNavigateProfiles}
                  className="min-h-[40px] px-3 rounded-lg text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] hover:bg-[#18212D] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  Changer
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenQr(activeProfile)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B0F14] hover:bg-[#18212D] border border-[#222D3D] text-xs font-medium text-[#E2E8F0] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <QrCode className="w-4 h-4 text-[#94A3B8]" />
                  QR Code
                </button>
                <button
                  type="button"
                  onClick={() => onExportJson(activeProfile)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B0F14] hover:bg-[#18212D] border border-[#222D3D] text-xs font-medium text-[#E2E8F0] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Download className="w-4 h-4 text-[#94A3B8]" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={onNavigateAndroid}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B0F14] hover:bg-[#18212D] border border-[#222D3D] text-xs font-medium text-[#E2E8F0] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Code2 className="w-4 h-4 text-[#94A3B8]" />
                  Android
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-5 border-t border-[#222D3D] text-center">
              <p className="text-sm text-[#94A3B8]">Aucun profil VLESS sélectionné.</p>
              <button
                type="button"
                onClick={onNavigateProfiles}
                className="mt-3 min-h-[44px] px-4 rounded-xl bg-[#10B981] text-[#04130E] text-sm font-semibold"
              >
                Ajouter un profil
              </button>
            </div>
          )}
        </section>

        {/* Right: Throughput + Profile Metadata + Quick Server Switcher */}
        <div className="xl:col-span-7 flex flex-col gap-6">
          {/* Throughput card */}
          <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#F1F5F9]">Débit du tunnel</h2>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  Aperçu temps réel de la session · MTU {settings.mtu}
                </p>
              </div>
              <div className="flex items-center gap-6">
                <div className="flex items-center gap-2">
                  <ArrowDown className="w-4 h-4 text-[#10B981]" />
                  <div>
                    <span className="block text-sm font-mono tabular-nums font-semibold text-[#F1F5F9]">
                      {currentDown.toFixed(1)} Mbps
                    </span>
                    <span className="block text-[11px] font-mono tabular-nums text-[#64748B]">
                      {totalDownMb.toFixed(1)} Mo reçus
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <ArrowUp className="w-4 h-4 text-[#94A3B8]" />
                  <div>
                    <span className="block text-sm font-mono tabular-nums font-semibold text-[#F1F5F9]">
                      {currentUp.toFixed(1)} Mbps
                    </span>
                    <span className="block text-[11px] font-mono tabular-nums text-[#64748B]">
                      {totalUpMb.toFixed(1)} Mo envoyés
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <ThroughputChart history={throughputHistory} active={isConnected} />

            {/* Clean unboxed technical summary strip */}
            {activeProfile && (
              <div className="pt-4 border-t border-[#222D3D] grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <span className="block text-[11px] text-[#64748B]">Protocole</span>
                  <span className="mt-0.5 block text-sm font-medium text-[#F1F5F9]">
                    VLESS · {activeProfile.transport.toUpperCase()}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#64748B]">Sécurité</span>
                  <span className="mt-0.5 block text-sm font-medium text-[#F1F5F9]">
                    {activeProfile.security.toUpperCase()}
                    {activeProfile.fingerprint ? ` · ${activeProfile.fingerprint}` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#64748B]">Routage</span>
                  <span className="mt-0.5 block text-sm font-medium text-[#F1F5F9]">
                    {routingModeLabel}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#64748B]">Kill Switch</span>
                  <span className="mt-0.5 block text-sm font-medium text-[#F1F5F9]">
                    {settings.killSwitch ? 'Activé' : 'Désactivé'}
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Quick server selector */}
          <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 flex-1">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 className="text-base font-semibold text-[#F1F5F9]">Nœuds enregistrés</h2>
              <button
                type="button"
                onClick={onNavigateProfiles}
                className="text-xs font-medium text-[#10B981] hover:text-[#34D399] transition-colors whitespace-nowrap"
              >
                Gérer ({profiles.length})
              </button>
            </div>

            <div className="divide-y divide-[#1E293B]">
              {profiles.slice(0, 4).map((profile) => {
                const selected = activeProfile?.id === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => onSelectProfile(profile.id)}
                    className={`w-full min-h-[60px] py-3 px-3 -mx-3 rounded-xl flex items-center justify-between gap-4 text-left transition-colors ${
                      selected
                        ? 'bg-[#10B981]/10'
                        : 'hover:bg-[#18212D]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-mono font-semibold shrink-0 border ${
                          selected
                            ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                            : 'bg-[#0B0F14] border-[#222D3D] text-[#94A3B8]'
                        }`}
                      >
                        {profile.countryCode}
                      </span>
                      <div className="min-w-0">
                        <span className="block text-sm font-medium text-[#F1F5F9] truncate">
                          {profile.name}
                        </span>
                        <span className="block text-xs text-[#94A3B8] truncate">
                          {profile.transport.toUpperCase()}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {profile.security.toUpperCase()}
                          {profile.isDemo ? (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              Exemple
                            </>
                          ) : null}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`block text-xs font-medium ${
                          selected ? 'text-[#10B981]' : 'text-[#64748B]'
                        }`}
                      >
                        {selected ? (isConnected ? 'Actif' : 'Sélectionné') : 'Choisir'}
                      </span>
                      <span className="block text-[11px] font-mono tabular-nums text-[#64748B]">
                        :{profile.port}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Live session log */}
      <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">Journal du tunnel</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Événements de configuration VLESS, DNS et Android VpnService
            </p>
          </div>
          <button
            type="button"
            onClick={onClearLogs}
            className="min-h-[40px] px-3 rounded-lg text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#18212D] flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Effacer
          </button>
        </div>

        <div className="rounded-xl bg-[#0B0F14] border border-[#1E293B] p-4 max-h-52 overflow-y-auto font-mono text-xs space-y-1.5">
          {logs.length === 0 ? (
            <p className="text-[#64748B]">Aucun événement enregistré pour le moment.</p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3 leading-relaxed">
                <span className="text-[#64748B] tabular-nums shrink-0">{entry.timestamp}</span>
                <span
                  className={`shrink-0 ${
                    entry.level === 'ok'
                      ? 'text-[#10B981]'
                      : entry.level === 'warn'
                        ? 'text-[#F59E0B]'
                        : entry.level === 'error'
                          ? 'text-[#EF4444]'
                          : 'text-[#94A3B8]'
                  }`}
                >
                  [{entry.source}]
                </span>
                <span className="text-[#CBD5E1] break-words">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

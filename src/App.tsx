/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  GitBranch,
  LayoutDashboard,
  Plus,
  Server,
  Settings,
  Shield,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionStatus,
  LogEntry,
  NavSection,
  RoutingConfig,
  Subscription,
  VlessProfile,
} from './types/vpn';
import { buildXrayConfig } from './lib/vless';
import { DEFAULT_ROUTING, DEFAULT_SETTINGS, DEMO_PROFILES } from './lib/defaults';
import {
  createBackupJson,
  downloadTextFile,
  loadStoredState,
  parseBackupJson,
  saveStoredState,
} from './lib/storage';
import { TunnelView } from './views/TunnelView';
import { ProfilesView } from './views/ProfilesView';
import { RoutingView } from './views/RoutingView';
import { AndroidStudioView, type DeployTab } from './views/AndroidStudioView';
import { PanelMockupsView } from './views/PanelMockupsView';
import { SettingsView } from './views/SettingsView';
import { KjvpnPanel } from './components/KjvpnPanel';
import { KjvpnClientPortalView } from './views/kjvpn/KjvpnClientPortalView';
import { QrCodeModal } from './components/QrCodeModal';
import { ProfileFormModal } from './components/ProfileFormModal';
import { ImportModal, fetchAndParseSubscription } from './components/ImportModal';

interface ThroughputPoint {
  down: number;
  up: number;
}

const HISTORY_LENGTH = 28;
const EMPTY_HISTORY: ThroughputPoint[] = Array.from({ length: HISTORY_LENGTH }, () => ({
  down: 0,
  up: 0,
}));

function nowTimestamp(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

const NAV_ITEMS: { id: NavSection; label: string; shortLabel: string; icon: typeof Shield }[] = [
  { id: 'tunnel', label: 'Tunnel', shortLabel: 'Tunnel', icon: Shield },
  { id: 'profiles', label: 'Profils VLESS', shortLabel: 'Profils', icon: Server },
  { id: 'routing', label: 'Routage', shortLabel: 'Routage', icon: GitBranch },
  { id: 'android', label: 'Déploiement', shortLabel: 'Déployer', icon: Code2 },
  { id: 'mockups', label: 'Maquettes Panel', shortLabel: 'Panel', icon: LayoutDashboard },
  { id: 'settings', label: 'Paramètres', shortLabel: 'Réglages', icon: Settings },
];

export default function App() {
  const initialState = useMemo(() => loadStoredState(), []);
  const suiviCode = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('suivi')?.trim() || '';
    } catch {
      return '';
    }
  }, []);

  const [workspaceMode, setWorkspaceMode] = useState<'kjvpn' | 'veltro'>('kjvpn');
  const [section, setSection] = useState<NavSection>('tunnel');
  const [deployTab, setDeployTab] = useState<DeployTab>('preview');
  const [profiles, setProfiles] = useState<VlessProfile[]>(initialState.profiles);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(initialState.activeProfileId);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>(initialState.subscriptions);
  const [refreshingSubId, setRefreshingSubId] = useState<string | null>(null);
  const [routing, setRouting] = useState<RoutingConfig>(initialState.routing);
  const [settings, setSettings] = useState<AppSettings>(initialState.settings);

  // Connection simulation state
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [history, setHistory] = useState<ThroughputPoint[]>(EMPTY_HISTORY);
  const [currentDown, setCurrentDown] = useState(0);
  const [currentUp, setCurrentUp] = useState(0);
  const [totalDownMb, setTotalDownMb] = useState(0);
  const [totalUpMb, setTotalUpMb] = useState(0);

  // Modals & notifications
  const [qrProfile, setQrProfile] = useState<VlessProfile | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<VlessProfile | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [logs, setLogs] = useState<LogEntry[]>(() => [
    {
      id: 'init-1',
      timestamp: nowTimestamp(),
      level: 'info',
      source: 'veltro',
      message: `${initialState.profiles.length} profil(s) VLESS chargé(s) depuis le stockage local.`,
    },
    {
      id: 'init-2',
      timestamp: nowTimestamp(),
      level: 'info',
      source: 'android',
      message: 'Service VpnService prêt (aperçu interactif web + export Kotlin/Xray).',
    },
  ]);

  const connectTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || null,
    [profiles, activeProfileId]
  );

  const pushLog = useCallback((level: LogEntry['level'], source: string, message: string) => {
    setLogs((prev) => [
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimestamp(),
        level,
        source,
        message,
      },
      ...prev.slice(0, 79),
    ]);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    saveStoredState({ profiles, activeProfileId, subscriptions, routing, settings });
  }, [profiles, activeProfileId, subscriptions, routing, settings]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (connectTimerRef.current) window.clearTimeout(connectTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Live session timer & simulated preview throughput strictly when connected
  useEffect(() => {
    if (status !== 'connected') {
      if (status === 'disconnected') {
        setCurrentDown(0);
        setCurrentUp(0);
      }
      return;
    }

    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);

      const nextDown = Math.max(4, Number((22 + Math.random() * 58).toFixed(1)));
      const nextUp = Math.max(1.2, Number((5 + Math.random() * 19).toFixed(1)));

      setCurrentDown(nextDown);
      setCurrentUp(nextUp);
      setTotalDownMb((v) => v + nextDown / 8);
      setTotalUpMb((v) => v + nextUp / 8);
      setHistory((prev) => [...prev.slice(1), { down: nextDown, up: nextUp }]);
    }, 1000);

    return () => window.clearInterval(interval);
  }, [status]);

  const handleToggleConnection = () => {
    if (!activeProfile) return;

    if (connectTimerRef.current) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }

    if (status === 'disconnected') {
      setStatus('connecting');
      setElapsedSeconds(0);
      setTotalDownMb(0);
      setTotalUpMb(0);
      setHistory(EMPTY_HISTORY);

      pushLog(
        'info',
        'vpn',
        `Initialisation du tunnel VLESS vers ${activeProfile.address}:${activeProfile.port} (${activeProfile.transport.toUpperCase()} / ${activeProfile.security.toUpperCase()})…`
      );
      if (activeProfile.sni) {
        pushLog(
          'info',
          'tls',
          `Configuration SNI=${activeProfile.sni} · empreinte uTLS=${activeProfile.fingerprint}.`
        );
      }
      pushLog(
        'info',
        'dns',
        `Résolveur distant : ${routing.remoteDns || routing.localDns} · mode=${routing.mode}.`
      );

      connectTimerRef.current = window.setTimeout(() => {
        setStatus('connected');
        const splitCount =
          routing.splitTunnelMode === 'off' ? 0 : routing.apps.filter((a) => a.selected).length;
        pushLog(
          'ok',
          'xray',
          `Tunnel aperçu établi (SOCKS5 127.0.0.1:${settings.socksPort}, MTU ${settings.mtu}, split tunneling: ${routing.splitTunnelMode} / ${splitCount} appli(s)).`
        );
      }, 950);
    } else if (status === 'connected') {
      setStatus('disconnecting');
      pushLog('info', 'vpn', 'Arrêt du service et fermeture de l’interface TUN…');
      connectTimerRef.current = window.setTimeout(() => {
        setStatus('disconnected');
        setCurrentDown(0);
        setCurrentUp(0);
        pushLog('warn', 'vpn', 'Tunnel déconnecté.');
      }, 500);
    }
  };

  const handleSelectProfile = (id: string) => {
    setActiveProfileId(id);
    const chosen = profiles.find((p) => p.id === id);
    if (chosen) {
      pushLog('info', 'profil', `Profil actif : ${chosen.name} (${chosen.transport.toUpperCase()} · ${chosen.security.toUpperCase()}).`);
      if (status === 'connected') {
        showToast(`Profil modifié : reconnectez le tunnel pour appliquer « ${chosen.name} ».`);
      }
    }
  };

  const handleSaveProfile = (saved: VlessProfile) => {
    setProfiles((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) {
        return prev.map((p) => (p.id === saved.id ? saved : p));
      }
      return [saved, ...prev];
    });
    setActiveProfileId(saved.id);
    pushLog('ok', 'profil', `Profil VLESS enregistré : ${saved.name}.`);
    showToast(`Profil « ${saved.name} » enregistré.`);
  };

  const handleDuplicateProfile = (profile: VlessProfile) => {
    const copy: VlessProfile = {
      ...profile,
      id: `vless_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${profile.name} (copie)`,
      isDemo: false,
      createdAt: Date.now(),
    };
    setProfiles((prev) => [copy, ...prev]);
    pushLog('info', 'profil', `Profil dupliqué : ${copy.name}.`);
    showToast('Profil dupliqué.');
  };

  const handleDeleteProfile = (id: string) => {
    if (profiles.length <= 1) return;
    const target = profiles.find((p) => p.id === id);
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);
    if (activeProfileId === id) {
      setActiveProfileId(remaining[0].id);
    }
    if (target) {
      pushLog('warn', 'profil', `Profil supprimé : ${target.name}.`);
      showToast(`Profil « ${target.name} » supprimé.`);
    }
  };

  const handleImportProfiles = (imported: VlessProfile[], subscription?: Subscription) => {
    setProfiles((prev) => [...imported, ...prev]);
    setActiveProfileId(imported[0].id);
    if (subscription) {
      setSubscriptions((prev) => [subscription, ...prev]);
      pushLog(
        'ok',
        'abonnement',
        `Abonnement « ${subscription.name} » ajouté (${imported.length} nœud(s)).`
      );
    } else {
      pushLog('ok', 'import', `${imported.length} profil(s) VLESS importé(s).`);
    }
    showToast(`${imported.length} profil${imported.length > 1 ? 's' : ''} importé${imported.length > 1 ? 's' : ''}.`);
    setSection('profiles');
  };

  const handleRefreshSubscription = async (subId: string) => {
    const sub = subscriptions.find((s) => s.id === subId);
    if (!sub) return;
    setRefreshingSubId(subId);
    const res = await fetchAndParseSubscription(sub.url, sub.id);
    setRefreshingSubId(null);

    if (res.error || !res.profiles) {
      setSubscriptions((prev) =>
        prev.map((s) => (s.id === subId ? { ...s, lastError: res.error || 'Échec de mise à jour.' } : s))
      );
      pushLog('error', 'abonnement', `Échec d'actualisation « ${sub.name} » : ${res.error}`);
      return;
    }

    setProfiles((prev) => {
      const kept = prev.filter((p) => p.subscriptionId !== subId);
      return [...res.profiles!, ...kept];
    });
    setSubscriptions((prev) =>
      prev.map((s) =>
        s.id === subId
          ? { ...s, nodeCount: res.profiles!.length, lastUpdated: Date.now(), lastError: null }
          : s
      )
    );
    pushLog('ok', 'abonnement', `Abonnement « ${sub.name} » actualisé (${res.profiles.length} nœuds).`);
    showToast(`« ${sub.name} » actualisé (${res.profiles.length} nœuds).`);
  };

  const handleDeleteSubscription = (subId: string) => {
    const sub = subscriptions.find((s) => s.id === subId);
    setSubscriptions((prev) => prev.filter((s) => s.id !== subId));
    setProfiles((prev) => {
      const remaining = prev.filter((p) => p.subscriptionId !== subId);
      return remaining.length > 0 ? remaining : DEMO_PROFILES;
    });
    if (sub) {
      pushLog('warn', 'abonnement', `Abonnement « ${sub.name} » supprimé.`);
      showToast(`Abonnement « ${sub.name} » supprimé.`);
    }
  };

  const handleExportJson = (profile: VlessProfile) => {
    const config = buildXrayConfig(profile, routing, settings);
    const slug = profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    downloadTextFile(`veltro-${slug || 'config'}.json`, JSON.stringify(config, null, 2), 'application/json');
    pushLog('ok', 'export', `Configuration Xray JSON exportée pour « ${profile.name} ».`);
    showToast('Fichier Xray JSON téléchargé.');
  };

  const handleExportBackup = () => {
    const json = createBackupJson({ profiles, activeProfileId, subscriptions, routing, settings });
    downloadTextFile(`veltro-backup-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json');
    showToast('Sauvegarde locale exportée.');
  };

  const handleImportBackup = (raw: string): { error?: string } => {
    const res = parseBackupJson(raw);
    if (res.error || !res.state) return { error: res.error || 'Import impossible.' };
    setProfiles(res.state.profiles);
    setActiveProfileId(res.state.activeProfileId);
    setSubscriptions(res.state.subscriptions);
    setRouting(res.state.routing);
    setSettings(res.state.settings);
    pushLog('ok', 'backup', `Sauvegarde restaurée (${res.state.profiles.length} profils).`);
    return {};
  };

  const handleResetDefaults = () => {
    setProfiles(DEMO_PROFILES);
    setActiveProfileId(DEMO_PROFILES[0].id);
    setSubscriptions([]);
    setRouting(DEFAULT_ROUTING);
    setSettings(DEFAULT_SETTINGS);
    setStatus('disconnected');
    setElapsedSeconds(0);
    setHistory(EMPTY_HISTORY);
    pushLog('info', 'veltro', 'Données et paramètres réinitialisés.');
  };

  const currentNavItem = NAV_ITEMS.find((i) => i.id === section) || NAV_ITEMS[0];

  if (suiviCode) {
    return <KjvpnClientPortalView portalCode={suiviCode} />;
  }

  if (workspaceMode === 'kjvpn') {
    return (
      <>
        <KjvpnPanel
          onOpenVeltro={() => setWorkspaceMode('veltro')}
          onOpenKotlinCode={() => {
            setWorkspaceMode('veltro');
            setSection('android');
            setDeployTab('android');
          }}
          onNotify={showToast}
          profiles={profiles}
          activeProfile={activeProfile}
          routing={routing}
          settings={settings}
          onSelectProfile={(id) => setActiveProfileId(id)}
          onDeleteProfile={handleDeleteProfile}
          onSaveProfile={handleSaveProfile}
          onChangeRouting={setRouting}
        />
        {toast && (
          <div
            role="status"
            className="fixed bottom-5 right-4 sm:right-6 z-50 bg-[#18212D] border border-[#2A3749] text-[#F1F5F9] text-xs font-medium px-4 py-3 rounded-xl shadow-xl max-w-sm"
          >
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F14] text-[#F1F5F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col border-r border-[#1E293B] bg-[#0D1219] fixed inset-y-0 left-0 z-30">
        <div className="h-16 px-6 flex items-center border-b border-[#1E293B]">
          <button
            type="button"
            onClick={() => setSection('tunnel')}
            className="text-lg font-extrabold tracking-tight text-[#F1F5F9] whitespace-nowrap focus-visible:outline-none"
          >
            Veltro
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#10B981]/12 text-[#10B981]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#151D28]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1E293B] space-y-2.5">
          <button
            type="button"
            onClick={() => setWorkspaceMode('kjvpn')}
            className="w-full min-h-[38px] px-3 rounded-lg bg-[#10B981]/12 hover:bg-[#10B981]/20 text-xs font-semibold text-[#10B981] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
            <span>Panel KJVPN</span>
          </button>
          <div>
            <p className="text-[11px] font-medium text-[#64748B]">Profil actif</p>
            <p className="text-xs font-medium text-[#E2E8F0] truncate">
              {activeProfile ? activeProfile.name : 'Aucun profil'}
            </p>
            <p className="text-[11px] font-mono text-[#64748B] truncate">
              {status === 'connected' ? 'Connecté (aperçu)' : 'Déconnecté'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-[248px] flex flex-col min-w-0">
        {/* Top Bar (strictly 3-zone single line) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-[#0B0F14]/90 backdrop-blur-md border-b border-[#1E293B] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden text-base font-extrabold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0">
              Veltro
            </span>
            <span className="hidden lg:inline text-sm font-medium text-[#94A3B8] whitespace-nowrap truncate">
              {currentNavItem.label}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A3B8] whitespace-nowrap shrink-0">
            {activeProfile && (
              <>
                <span className="truncate max-w-[200px] text-[#CBD5E1]">{activeProfile.name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{activeProfile.security.toUpperCase()}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWorkspaceMode('kjvpn')}
              className="lg:hidden min-h-[36px] px-2.5 rounded-lg bg-[#10B981]/12 hover:bg-[#10B981]/20 text-xs font-semibold text-[#10B981] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>Panel</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="hidden sm:inline-flex min-h-[38px] px-3 rounded-lg text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] hover:bg-[#18212D] items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Importer
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingProfile(null);
                setFormOpen(true);
              }}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Nouveau profil
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {section === 'tunnel' && (
            <TunnelView
              profiles={profiles}
              activeProfile={activeProfile}
              status={status}
              elapsedSeconds={elapsedSeconds}
              throughputHistory={history}
              currentDown={currentDown}
              currentUp={currentUp}
              totalDownMb={totalDownMb}
              totalUpMb={totalUpMb}
              logs={logs}
              routing={routing}
              settings={settings}
              onToggleConnection={handleToggleConnection}
              onSelectProfile={handleSelectProfile}
              onOpenQr={(p) => setQrProfile(p)}
              onExportJson={handleExportJson}
              onNavigateProfiles={() => setSection('profiles')}
              onNavigateAndroid={() => {
                setDeployTab('preview');
                setSection('android');
              }}
              onClearLogs={() => setLogs([])}
            />
          )}

          {section === 'profiles' && (
            <ProfilesView
              profiles={profiles}
              subscriptions={subscriptions}
              refreshingSubId={refreshingSubId}
              activeProfileId={activeProfile?.id || null}
              onSelectProfile={handleSelectProfile}
              onCreateProfile={() => {
                setEditingProfile(null);
                setFormOpen(true);
              }}
              onEditProfile={(p) => {
                setEditingProfile(p);
                setFormOpen(true);
              }}
              onDuplicateProfile={handleDuplicateProfile}
              onDeleteProfile={handleDeleteProfile}
              onOpenImport={() => setImportOpen(true)}
              onOpenQr={(p) => setQrProfile(p)}
              onRefreshSubscription={handleRefreshSubscription}
              onDeleteSubscription={handleDeleteSubscription}
            />
          )}

          {section === 'routing' && (
            <RoutingView routing={routing} onChange={setRouting} />
          )}

          {section === 'android' && (
            <AndroidStudioView
              profiles={profiles}
              activeProfile={activeProfile}
              routing={routing}
              settings={settings}
              defaultTab={deployTab}
              onOpenImport={() => setImportOpen(true)}
              onSelectProfile={handleSelectProfile}
              onDeleteProfile={handleDeleteProfile}
              onSaveProfile={handleSaveProfile}
              onChangeRouting={setRouting}
            />
          )}

          {section === 'mockups' && (
            <PanelMockupsView onNotify={showToast} />
          )}

          {section === 'settings' && (
            <SettingsView
              settings={settings}
              onChange={setSettings}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onResetDefaults={handleResetDefaults}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0D1219]/95 backdrop-blur-md border-t border-[#1E293B] grid grid-cols-6 items-center pt-1.5 pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-[#10B981]' : 'text-[#64748B] hover:text-[#CBD5E1]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.8} />
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <QrCodeModal
        profile={qrProfile}
        routing={routing}
        settings={settings}
        onClose={() => setQrProfile(null)}
      />

      <ProfileFormModal
        open={formOpen}
        editingProfile={editingProfile}
        onClose={() => {
          setFormOpen(false);
          setEditingProfile(null);
        }}
        onSave={handleSaveProfile}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImportProfiles}
      />

      {/* Transient toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 bg-[#18212D] border border-[#2A3749] text-[#F1F5F9] text-xs font-medium px-4 py-3 rounded-xl shadow-xl max-w-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

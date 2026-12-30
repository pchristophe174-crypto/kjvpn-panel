import { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Copy, Download } from 'lucide-react';
import type { AppSettings, RoutingConfig, VlessProfile } from '../types/vpn';
import { downloadAndroidProjectZip, generateAndroidProjectFiles } from '../lib/androidCodegen';
import { downloadTextFile } from '../lib/storage';
import { VpsScriptView } from './VpsScriptView';
import { AndroidAppPreview } from '../components/AndroidAppPreview';

export type DeployTab = 'preview' | 'vps' | 'android';

interface AndroidStudioViewProps {
  profiles: VlessProfile[];
  activeProfile: VlessProfile | null;
  routing: RoutingConfig;
  settings: AppSettings;
  defaultTab?: DeployTab;
  onOpenImport: () => void;
  onSelectProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onSaveProfile: (profile: VlessProfile) => void;
  onChangeRouting: (next: RoutingConfig) => void;
}

export function AndroidStudioView({
  profiles,
  activeProfile,
  routing,
  settings,
  defaultTab = 'preview',
  onOpenImport,
  onSelectProfile,
  onDeleteProfile,
  onSaveProfile,
  onChangeRouting,
}: AndroidStudioViewProps) {
  const [tab, setTab] = useState<DeployTab>(defaultTab);
  const [selectedFileId, setSelectedFileId] = useState('main-activity');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const files = useMemo(() => {
    if (!activeProfile) return [];
    return generateAndroidProjectFiles(activeProfile, routing, settings);
  }, [activeProfile, routing, settings]);

  const currentFile = files.find((f) => f.id === selectedFileId) || files[0] || null;

  const handleCopy = async () => {
    if (!currentFile) return;
    try {
      await navigator.clipboard.writeText(currentFile.content);
      setCopiedId(currentFile.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownload = () => {
    if (!currentFile) return;
    const mime =
      currentFile.language === 'json'
        ? 'application/json'
        : currentFile.language === 'xml'
          ? 'application/xml'
          : currentFile.language === 'markdown'
            ? 'text/markdown;charset=utf-8'
            : 'text/plain;charset=utf-8';
    downloadTextFile(currentFile.filename.replace(/\//g, '-'), currentFile.content, mime);
  };

  const handleDownloadZip = async () => {
    if (!activeProfile || zipping) return;
    setZipping(true);
    try {
      await downloadAndroidProjectZip(activeProfile, routing, settings);
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F1F5F9] tracking-tight">
            {tab === 'preview'
              ? 'Aperçu de l’app Android'
              : tab === 'vps'
                ? 'Serveur VPS (Xray-core)'
                : 'Code Android (Kotlin & Xray)'}
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            {tab === 'preview'
              ? 'Simulation visuelle interactive des écrans Jetpack Compose (Material 3) connectée à vos profils.'
              : tab === 'vps'
                ? 'Générez votre script d’installation VLESS (Reality ou WebSocket) prêt à exécuter sur votre VPS Ubuntu ou Debian.'
                : activeProfile
                  ? (
                    <>
                      Généré dynamiquement pour <span className="text-[#E2E8F0] font-medium">{activeProfile.name}</span> avec votre DNS, vos règles de routage et votre Split Tunneling.
                    </>
                  )
                  : 'Sélectionnez un profil VLESS pour générer les fichiers Android.'}
          </p>
        </div>

        {/* Clean 3-tab segmented switcher */}
        <div className="flex items-center gap-1 p-1 bg-[#121821] border border-[#222D3D] rounded-xl shrink-0 self-start sm:self-auto overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('preview')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'preview'
                ? 'bg-[#18212D] text-[#10B981]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Aperçu Android
          </button>
          <button
            type="button"
            onClick={() => setTab('android')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'android'
                ? 'bg-[#18212D] text-[#10B981]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Code Kotlin
          </button>
          <button
            type="button"
            onClick={() => setTab('vps')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'vps'
                ? 'bg-[#18212D] text-[#10B981]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Serveur VPS
          </button>
        </div>
      </div>

      {tab === 'preview' ? (
        <AndroidAppPreview
          profiles={profiles}
          activeProfile={activeProfile}
          routing={routing}
          settings={settings}
          onSelectProfile={onSelectProfile}
          onDeleteProfile={onDeleteProfile}
          onImportProfile={onSaveProfile}
          onChangeRouting={onChangeRouting}
          onOpenCodeTab={() => setTab('android')}
        />
      ) : tab === 'vps' ? (
        <VpsScriptView onOpenImport={onOpenImport} />
      ) : !activeProfile || !currentFile ? (
        <div className="bg-[#121821] border border-[#222D3D] rounded-2xl p-10 text-center">
          <p className="text-base font-semibold text-[#F1F5F9]">Aucun profil VLESS actif</p>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Sélectionnez ou créez un profil VLESS pour générer les fichiers Android Kotlin et Xray-core.
          </p>
        </div>
      ) : (
        <>
          {/* Bundle ZIP export banner */}
          <div className="bg-[#121821] border border-[#222D3D] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F1F5F9]">
                Projet Android Studio KJVPN complet ({files.length} fichiers)
              </p>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Inclut les 4 onglets Obsidian & Émeraude, l’activation par jeton HTTPS (<span className="font-mono">KjvpnApiClient.kt</span>), le stockage chiffré (<span className="font-mono">EncryptedSharedPreferences</span>), aucun champ <span className="font-mono">vless://</span> côté client et le guide <span className="font-mono">DEPLOY-KJVPN.md</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={zipping}
              className="min-h-[44px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              {zipping ? 'Création du ZIP…' : 'Télécharger le projet .ZIP'}
            </button>
          </div>

          {/* File tabs + Code viewport */}
          <section className="bg-[#121821] border border-[#222D3D] rounded-2xl overflow-hidden">
            <div className="flex items-center gap-1 p-2 border-b border-[#222D3D] overflow-x-auto bg-[#0F151D]">
              {files.map((file) => {
                const active = file.id === currentFile.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFileId(file.id)}
                    className={`min-h-[40px] px-3.5 rounded-lg text-xs font-mono whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#18212D] text-[#10B981] font-medium'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {file.filename}
                  </button>
                );
              })}
            </div>

            <div className="px-6 py-4 border-b border-[#222D3D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-mono text-[#64748B] truncate">{currentFile.path}</p>
                <p className="mt-1 text-sm text-[#CBD5E1]">{currentFile.summary}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-xs font-medium text-[#F1F5F9] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  {copiedId === currentFile.id ? (
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedId === currentFile.id ? 'Copié' : 'Copier'}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Télécharger
                </button>
              </div>
            </div>

            <div className="bg-[#0B0F14] p-5 overflow-x-auto max-h-[540px] overflow-y-auto">
              <pre className="text-xs font-mono text-[#CBD5E1] leading-relaxed">
                <code>{currentFile.content}</code>
              </pre>
            </div>
          </section>

          {/* Integration guide */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '01. Compiler libv2ray.aar',
                text: 'Utilisez AndroidLibXrayLite (gomobile) pour générer le binaire Xray-core ARM64/ARMv7 et placez-le dans app/libs/libv2ray.aar.',
              },
              {
                step: '02. Relier TUN à SOCKS5',
                text: `Ajoutez hev-socks5-tunnel (tun2socks) pour transférer les paquets de l'interface Android TUN vers 127.0.0.1:${settings.socksPort}.`,
              },
              {
                step: '03. Autoriser VpnService',
                text: 'Avant de démarrer le service, appelez VpnService.prepare(context) dans votre Activity et demandez la permission POST_NOTIFICATIONS.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-[#121821] border border-[#222D3D] rounded-2xl p-5 space-y-2"
              >
                <h2 className="text-sm font-semibold text-[#F1F5F9]">{item.step}</h2>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{item.text}</p>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

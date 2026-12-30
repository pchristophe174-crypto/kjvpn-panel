import { useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import type { AppSettings } from '../types/vpn';

interface SettingsViewProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onExportBackup: () => void;
  onImportBackup: (raw: string) => { error?: string };
  onResetDefaults: () => void;
}

export function SettingsView({
  settings,
  onChange,
  onExportBackup,
  onImportBackup,
  onResetDefaults,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = onImportBackup(text);
    if (res.error) {
      setMessage({ type: 'error', text: res.error });
    } else {
      setMessage({ type: 'ok', text: 'Sauvegarde importée avec succès.' });
    }
    e.target.value = '';
  };

  const inputClass =
    'w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-sm font-mono tabular-nums text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F1F5F9] tracking-tight">Paramètres</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Options avancées du cœur Xray, de l’interface Android TUN et gestion de vos sauvegardes locales.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sécurité & Connexion */}
        <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#F1F5F9]">Sécurité & Résilience</h2>

          <div className="divide-y divide-[#1E293B]">
            {[
              {
                key: 'killSwitch' as const,
                title: 'Kill Switch',
                desc: 'Bloquer le trafic hors VPN en cas de coupure (Always-on Android)',
              },
              {
                key: 'autoReconnect' as const,
                title: 'Reconnexion automatique',
                desc: 'Relancer le tunnel VLESS lors d’un changement Wi-Fi / 4G-5G',
              },
              {
                key: 'sniffingEnabled' as const,
                title: 'Sniffing HTTP / TLS / QUIC',
                desc: 'Permet le routage par nom de domaine même sans FakeDNS',
              },
              {
                key: 'ipv6Enabled' as const,
                title: 'IPv6 dans le tunnel',
                desc: 'Active la route ::/0 et l’adresse fd00:1::2 dans VpnService',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4 cursor-pointer"
              >
                <div>
                  <span className="block text-sm font-medium text-[#F1F5F9]">{item.title}</span>
                  <span className="block mt-0.5 text-xs text-[#94A3B8]">{item.desc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings[item.key]}
                  onChange={(e) => update(item.key, e.target.checked)}
                  className="w-5 h-5 accent-[#10B981] shrink-0"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Contournement DPI & Mux */}
        <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-[#F1F5F9]">Optimisation VLESS & Anti-DPI</h2>

          <div className="space-y-4">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <span className="block text-sm font-medium text-[#F1F5F9]">Fragmentation TLS (ClientHello)</span>
                <span className="block mt-0.5 text-xs text-[#94A3B8]">
                  Contourne certains filtres SNI. Utilise un dialerProxy fragment.
                </span>
              </div>
              <input
                type="checkbox"
                checked={settings.enableFragment}
                onChange={(e) => update('enableFragment', e.target.checked)}
                className="w-5 h-5 accent-[#10B981] shrink-0"
              />
            </label>

            {settings.enableFragment && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="frag-len" className="block text-xs text-[#94A3B8] mb-1">
                    Longueur (octets)
                  </label>
                  <input
                    id="frag-len"
                    type="text"
                    value={settings.fragmentLength}
                    onChange={(e) => update('fragmentLength', e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="frag-int" className="block text-xs text-[#94A3B8] mb-1">
                    Intervalle (ms)
                  </label>
                  <input
                    id="frag-int"
                    type="text"
                    value={settings.fragmentInterval}
                    onChange={(e) => update('fragmentInterval', e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#1E293B]">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <span className="block text-sm font-medium text-[#F1F5F9]">Multiplexage (Mux)</span>
                  <span className="block mt-0.5 text-xs text-[#94A3B8]">
                    Ignoré automatiquement lorsque le flux XTLS-Vision est actif.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.enableMux}
                  onChange={(e) => update('enableMux', e.target.checked)}
                  className="w-5 h-5 accent-[#10B981] shrink-0"
                />
              </label>

              {settings.enableMux && (
                <div className="mt-3 max-w-[180px]">
                  <label htmlFor="mux-conc" className="block text-xs text-[#94A3B8] mb-1">
                    Concurrence Mux
                  </label>
                  <input
                    id="mux-conc"
                    type="number"
                    min={1}
                    max={64}
                    value={settings.muxConcurrency}
                    onChange={(e) => update('muxConcurrency', Number(e.target.value) || 8)}
                    className={inputClass}
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Ports & Xray Core */}
      <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-[#F1F5F9]">Réseau local & Interface TUN</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="set-mtu" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              MTU Android TUN
            </label>
            <input
              id="set-mtu"
              type="number"
              min={1280}
              max={1500}
              value={settings.mtu}
              onChange={(e) => update('mtu', Number(e.target.value) || 1500)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="set-socks" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Port SOCKS5 local
            </label>
            <input
              id="set-socks"
              type="number"
              min={1024}
              max={65535}
              value={settings.socksPort}
              onChange={(e) => update('socksPort', Number(e.target.value) || 10808)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="set-http" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Port HTTP local
            </label>
            <input
              id="set-http"
              type="number"
              min={1024}
              max={65535}
              value={settings.httpPort}
              onChange={(e) => update('httpPort', Number(e.target.value) || 10809)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="set-log" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Niveau de journaux Xray
            </label>
            <select
              id="set-log"
              value={settings.logLevel}
              onChange={(e) => update('logLevel', e.target.value as AppSettings['logLevel'])}
              className="w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-sm text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50"
            >
              <option value="error">error</option>
              <option value="warning">warning</option>
              <option value="info">info</option>
              <option value="debug">debug</option>
            </select>
          </div>
        </div>
      </section>

      {/* Local Backup & Reset */}
      <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">Données locales</h2>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Vos profils et clés Reality sont enregistrés uniquement dans le navigateur (<code className="font-mono">localStorage</code>) — rien n’est envoyé vers un serveur distant.
          </p>
        </div>

        {message && (
          <p
            className={`text-xs rounded-xl px-4 py-2.5 border ${
              message.type === 'ok'
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FCA5A5]'
            }`}
          >
            {message.text}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="min-h-[44px] px-4 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-sm font-medium text-[#F1F5F9] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4" />
            Exporter la sauvegarde
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-sm font-medium text-[#F1F5F9] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Upload className="w-4 h-4" />
            Importer une sauvegarde
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileChange}
          />

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetDefaults();
                  setConfirmReset(false);
                  setMessage({ type: 'ok', text: 'Paramètres et exemples réinitialisés.' });
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] text-white text-sm font-semibold whitespace-nowrap"
              >
                Confirmer la réinitialisation
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] px-3 rounded-xl text-sm text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                Annuler
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Réinitialiser
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

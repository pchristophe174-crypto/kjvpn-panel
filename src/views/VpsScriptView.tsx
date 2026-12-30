import { useMemo, useState } from 'react';
import { Check, Copy, Download, Terminal, Upload } from 'lucide-react';
import {
  DEFAULT_VPS_OPTIONS,
  SNI_PRESETS,
  generateXrayServerScript,
  type VpsScriptOptions,
} from '../lib/xrayServerScript';
import {
  DEFAULT_PAYLOAD_VPS_OPTIONS,
  DEFAULT_SSH_VPS_OPTIONS,
  DEFAULT_UDP_VPS_OPTIONS,
  generateCustomPayloadScript,
  generateCustomSshScript,
  generateUdpZivpnScript,
  type PayloadVpsOptions,
  type SshVpsOptions,
  type UdpVpsOptions,
  type VpsProtocolTab,
} from '../lib/multiProtocolScripts';
import { downloadTextFile } from '../lib/storage';

interface VpsScriptViewProps {
  onOpenImport: () => void;
}

export function VpsScriptView({ onOpenImport }: VpsScriptViewProps) {
  const [protocolTab, setProtocolTab] = useState<VpsProtocolTab>('vless');
  const [options, setOptions] = useState<VpsScriptOptions>(DEFAULT_VPS_OPTIONS);
  const [udpOpts, setUdpOpts] = useState<UdpVpsOptions>(DEFAULT_UDP_VPS_OPTIONS);
  const [payloadOpts, setPayloadOpts] = useState<PayloadVpsOptions>(DEFAULT_PAYLOAD_VPS_OPTIONS);
  const [sshOpts, setSshOpts] = useState<SshVpsOptions>(DEFAULT_SSH_VPS_OPTIONS);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const scriptMeta = useMemo(() => {
    if (protocolTab === 'udp') {
      return {
        filename: 'install-udp-zivpn.sh',
        subtitle: `UDP (ZiVPN) · Port ${udpOpts.port} · Plage ${udpOpts.portRangeStart}-${udpOpts.portRangeEnd}`,
        content: generateUdpZivpnScript(udpOpts),
      };
    }
    if (protocolTab === 'payload') {
      return {
        filename: 'install-custom-payload.sh',
        subtitle: `Custom Payload · Port ${payloadOpts.port} · ${payloadOpts.useTls ? 'TLS' : 'HTTP'} -> ${payloadOpts.forwardHost}:${payloadOpts.forwardPort}`,
        content: generateCustomPayloadScript(payloadOpts),
      };
    }
    if (protocolTab === 'ssh') {
      return {
        filename: 'install-custom-ssh.sh',
        subtitle: `Custom SSH · Port ${sshOpts.port} · ${sshOpts.useTls ? 'TLS' : 'HTTP/WS'} -> 127.0.0.1:${sshOpts.sshBackendPort}`,
        content: generateCustomSshScript(sshOpts),
      };
    }
    return {
      filename: 'install-xray-vless.sh',
      subtitle: `${
        options.transport === 'tcp'
          ? 'VLESS TCP Reality · xtls-rprx-vision'
          : options.transport === 'grpc'
            ? `VLESS gRPC Reality · ${options.grpcServiceName || 'veltro-grpc'}`
            : `VLESS WS ${options.wsSecurity === 'tls' ? 'TLS' : 'HTTP'} · Host ${options.wsHost || 'aucun'}${options.wsSecurity === 'tls' ? ` · SNI ${options.sni || options.wsHost || 'auto'}` : ''} · ${options.wsPath || '/vless-ws'}`
      } · Port ${options.port}`,
      content: generateXrayServerScript(options),
    };
  }, [protocolTab, options, udpOpts, payloadOpts, sshOpts]);

  const script = scriptMeta.content;

  const update = <K extends keyof VpsScriptOptions>(key: K, value: VpsScriptOptions[K]) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const runCommand = `chmod +x ${scriptMeta.filename} && sudo bash ${scriptMeta.filename}`;

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(runCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadScript = () => {
    downloadTextFile(scriptMeta.filename, script, 'text/x-shellscript;charset=utf-8');
  };

  const inputClass =
    'w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]';
  const labelClass = 'block text-xs font-medium text-[#94A3B8] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Quick 3-step VPS guide */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: '01. Personnaliser',
            desc: 'Choisissez le port (443 recommandé), le SNI Reality et les options pare-feu / BBR pour votre VPS Ubuntu ou Debian.',
          },
          {
            title: '02. Exécuter en SSH',
            desc: 'Téléchargez ou copiez install-xray-vless.sh sur votre VPS puis lancez-le en root. Les clés x25519 et l’UUID sont générés sur place.',
          },
          {
            title: '03. Importer dans Veltro',
            desc: 'Récupérez le lien vless:// affiché en fin de script (ou scannez le QR code dans le terminal) pour créer votre profil.',
          },
        ].map((step) => (
          <div
            key={step.title}
            className="bg-[#121821] border border-[#222D3D] rounded-2xl p-5 space-y-1.5"
          >
            <h2 className="text-sm font-semibold text-[#F1F5F9]">{step.title}</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">{step.desc}</p>
          </div>
        ))}
      </section>

      {/* Main 2-column configurator + script preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Options panel */}
        <section className="xl:col-span-5 bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
          <div className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[#F1F5F9]">Paramètres du serveur VPS</h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Compatible Ubuntu 22.04 / 24.04 et Debian 12+. Aucun mot de passe n’est inscrit en dur.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0B0F14] border border-[#222D3D]">
              {(
                [
                  { id: 'vless', label: 'VLESS' },
                  { id: 'udp', label: 'UDP ZiVPN' },
                  { id: 'payload', label: 'Payload' },
                  { id: 'ssh', label: 'Custom SSH' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProtocolTab(tab.id)}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    protocolTab === tab.id
                      ? 'bg-[#10B981] text-[#04130E] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {protocolTab === 'udp' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Port principal UDP</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={udpOpts.port}
                    onChange={(e) => setUdpOpts((p) => ({ ...p, port: Number(e.target.value) || 5667 }))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Mode obfuscation</label>
                  <input
                    type="text"
                    value={udpOpts.obfs}
                    onChange={(e) => setUdpOpts((p) => ({ ...p, obfs: e.target.value }))}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Plage UDP début</label>
                  <input
                    type="number"
                    min={1024}
                    max={65534}
                    value={udpOpts.portRangeStart}
                    onChange={(e) =>
                      setUdpOpts((p) => ({ ...p, portRangeStart: Number(e.target.value) || 6000 }))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Plage UDP fin</label>
                  <input
                    type="number"
                    min={1024}
                    max={65535}
                    value={udpOpts.portRangeEnd}
                    onChange={(e) =>
                      setUdpOpts((p) => ({ ...p, portRangeEnd: Number(e.target.value) || 19999 }))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Le script demande le mot de passe ZiVPN de façon masquée directement dans le terminal VPS (ou le génère aléatoirement) puis l’enregistre avec des permissions strictes (<span className="font-mono">chmod 600</span>).
              </p>
              <div className="pt-2 border-t border-[#1E293B] divide-y divide-[#1E293B]">
                {[
                  { key: 'enableBbr' as const, title: 'Optimiser buffers UDP & BBR', desc: 'Améliore le débit et la stabilité sur mobile' },
                  { key: 'configureUfw' as const, title: 'Configurer UFW (pare-feu)', desc: `Ouvre SSH + UDP ${udpOpts.port} et ${udpOpts.portRangeStart}-${udpOpts.portRangeEnd}` },
                ].map((item) => (
                  <label key={item.key} className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <span className="block text-sm font-medium text-[#F1F5F9]">{item.title}</span>
                      <span className="block text-xs text-[#94A3B8]">{item.desc}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={udpOpts[item.key]}
                      onChange={(e) => setUdpOpts((p) => ({ ...p, [item.key]: e.target.checked }))}
                      className="w-4 h-4 accent-[#10B981] shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {protocolTab === 'payload' && (
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Port d’écoute public</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={payloadOpts.port}
                    onChange={(e) =>
                      setPayloadOpts((p) => ({ ...p, port: Number(e.target.value) || 8080 }))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                  {[80, 443, 8080].map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() =>
                        setPayloadOpts((p) => ({ ...p, port: qp, useTls: qp === 443 ? true : p.useTls }))
                      }
                      className={`px-3 rounded-xl border text-xs font-mono shrink-0 transition-colors ${
                        payloadOpts.port === qp
                          ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                          : 'bg-[#0B0F14] border-[#222D3D] text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Cible relais (hôte)</label>
                  <input
                    type="text"
                    value={payloadOpts.forwardHost}
                    onChange={(e) => setPayloadOpts((p) => ({ ...p, forwardHost: e.target.value }))}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Cible relais (port)</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={payloadOpts.forwardPort}
                    onChange={(e) =>
                      setPayloadOpts((p) => ({ ...p, forwardPort: Number(e.target.value) || 22 }))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Réponse HTTP du proxy</label>
                <input
                  type="text"
                  value={payloadOpts.responseBanner}
                  onChange={(e) => setPayloadOpts((p) => ({ ...p, responseBanner: e.target.value }))}
                  className={`${inputClass} font-mono text-xs`}
                />
              </div>
              {payloadOpts.useTls && (
                <div>
                  <label className={labelClass}>SNI certificat TLS</label>
                  <input
                    type="text"
                    value={payloadOpts.sni}
                    onChange={(e) => setPayloadOpts((p) => ({ ...p, sni: e.target.value }))}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
              )}
              <div className="pt-2 border-t border-[#1E293B] divide-y divide-[#1E293B]">
                {[
                  { key: 'useTls' as const, title: 'Activer TLS (stunnel4)', desc: 'Encapsule le proxy payload en SSL/TLS sur le port public' },
                  { key: 'enableBbr' as const, title: 'Activer TCP BBR', desc: 'Réduit la latence sur réseau mobile' },
                  { key: 'configureUfw' as const, title: 'Configurer UFW (pare-feu)', desc: `Ouvre SSH + ${payloadOpts.port}/tcp` },
                ].map((item) => (
                  <label key={item.key} className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <span className="block text-sm font-medium text-[#F1F5F9]">{item.title}</span>
                      <span className="block text-xs text-[#94A3B8]">{item.desc}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={payloadOpts[item.key]}
                      onChange={(e) => setPayloadOpts((p) => ({ ...p, [item.key]: e.target.checked }))}
                      className="w-4 h-4 accent-[#10B981] shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {protocolTab === 'ssh' && (
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Port public SSH / Payload</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={sshOpts.port}
                    onChange={(e) => setSshOpts((p) => ({ ...p, port: Number(e.target.value) || 443 }))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                  {[80, 443, 8080].map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() =>
                        setSshOpts((p) => ({ ...p, port: qp, useTls: qp === 443 ? true : p.useTls }))
                      }
                      className={`px-3 rounded-xl border text-xs font-mono shrink-0 transition-colors ${
                        sshOpts.port === qp
                          ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                          : 'bg-[#0B0F14] border-[#222D3D] text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Utilisateur SSH initial</label>
                  <input
                    type="text"
                    value={sshOpts.initialUser}
                    onChange={(e) => setSshOpts((p) => ({ ...p, initialUser: e.target.value }))}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Port OpenSSH local</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={sshOpts.sshBackendPort}
                    onChange={(e) =>
                      setSshOpts((p) => ({ ...p, sshBackendPort: Number(e.target.value) || 22 }))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>
              {sshOpts.useTls && (
                <div>
                  <label className={labelClass}>SNI certificat TLS</label>
                  <input
                    type="text"
                    value={sshOpts.sni}
                    onChange={(e) => setSshOpts((p) => ({ ...p, sni: e.target.value }))}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
              )}
              <div className="pt-2 border-t border-[#1E293B] divide-y divide-[#1E293B]">
                {[
                  { key: 'useTls' as const, title: 'Activer TLS (stunnel4)', desc: 'Chiffre la connexion SSH/Payload sur le port public' },
                  { key: 'createTunnelOnlyUser' as const, title: 'Proposer un compte tunnel-only', desc: 'Crée un utilisateur sans shell (/usr/sbin/nologin) avec saisie masquée du mot de passe' },
                  { key: 'enableBbr' as const, title: 'Activer TCP BBR', desc: 'Optimise la fluidité du tunnel SSH' },
                  { key: 'configureUfw' as const, title: 'Configurer UFW (pare-feu)', desc: `Ouvre SSH + ${sshOpts.port}/tcp` },
                ].map((item) => (
                  <label key={item.key} className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <span className="block text-sm font-medium text-[#F1F5F9]">{item.title}</span>
                      <span className="block text-xs text-[#94A3B8]">{item.desc}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={sshOpts[item.key]}
                      onChange={(e) => setSshOpts((p) => ({ ...p, [item.key]: e.target.checked }))}
                      className="w-4 h-4 accent-[#10B981] shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {protocolTab === 'vless' && (
          <>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="vps-host" className={labelClass}>
                Domaine ou IP (optionnel)
              </label>
              <input
                id="vps-host"
                type="text"
                value={options.hostOverride}
                onChange={(e) => update('hostOverride', e.target.value)}
                placeholder="Auto-détecté sur le VPS"
                className={`${inputClass} font-mono text-xs`}
              />
            </div>
            <div>
              <label htmlFor="vps-port" className={labelClass}>Port TCP</label>
              <input
                id="vps-port"
                type="number"
                min={1}
                max={65535}
                value={options.port}
                onChange={(e) => update('port', Number(e.target.value) || 443)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="vps-name" className={labelClass}>Nom du profil généré</label>
              <input
                id="vps-name"
                type="text"
                value={options.profileName}
                onChange={(e) => update('profileName', e.target.value)}
                placeholder="Mon-VPS-Reality"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="vps-fp" className={labelClass}>Empreinte uTLS client</label>
              <select
                id="vps-fp"
                value={options.fingerprint}
                onChange={(e) =>
                  update('fingerprint', e.target.value as VpsScriptOptions['fingerprint'])
                }
                className={inputClass}
              >
                <option value="chrome">chrome (Recommandé)</option>
                <option value="firefox">firefox</option>
                <option value="safari">safari</option>
                <option value="ios">ios</option>
                <option value="android">android</option>
                <option value="edge">edge</option>
              </select>
            </div>
          </div>

          {/* Transport selector */}
          <div className="space-y-2">
            <span className={labelClass}>Mode de transport</span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => update('transport', 'tcp')}
                className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-medium text-center whitespace-nowrap transition-colors ${
                  options.transport === 'tcp'
                    ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                    : 'bg-[#0B0F14] border-[#222D3D] text-[#CBD5E1] hover:border-[#334155]'
                }`}
              >
                TCP Reality
              </button>
              <button
                type="button"
                onClick={() => update('transport', 'grpc')}
                className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-medium text-center whitespace-nowrap transition-colors ${
                  options.transport === 'grpc'
                    ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                    : 'bg-[#0B0F14] border-[#222D3D] text-[#CBD5E1] hover:border-[#334155]'
                }`}
              >
                gRPC Reality
              </button>
              <button
                type="button"
                onClick={() => update('transport', 'ws')}
                className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-medium text-center whitespace-nowrap transition-colors ${
                  options.transport === 'ws'
                    ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                    : 'bg-[#0B0F14] border-[#222D3D] text-[#CBD5E1] hover:border-[#334155]'
                }`}
              >
                WebSocket
              </button>
            </div>
          </div>

          {options.transport === 'grpc' && (
            <div>
              <label htmlFor="vps-grpc" className={labelClass}>Service Name gRPC</label>
              <input
                id="vps-grpc"
                type="text"
                value={options.grpcServiceName}
                onChange={(e) => update('grpcServiceName', e.target.value)}
                placeholder="veltro-grpc"
                className={`${inputClass} font-mono text-xs`}
              />
            </div>
          )}

          {options.transport === 'ws' && (
            <div className="space-y-3 pt-2 border-t border-[#1E293B]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="vps-ws-host" className={labelClass}>En-tête Host WebSocket</label>
                  <input
                    id="vps-ws-host"
                    type="text"
                    value={options.wsHost}
                    onChange={(e) => update('wsHost', e.target.value)}
                    placeholder="ex. funtones.orange.cm"
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label htmlFor="vps-ws-path" className={labelClass}>Chemin WebSocket (Path)</label>
                  <input
                    id="vps-ws-path"
                    type="text"
                    value={options.wsPath}
                    onChange={(e) => update('wsPath', e.target.value)}
                    placeholder="/vless-ws"
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
              </div>

              <div>
                <span className={labelClass}>Sécurité WebSocket</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      update('wsSecurity', 'none');
                      if (options.port === 443) update('port', 80);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium text-center transition-colors ${
                      options.wsSecurity === 'none'
                        ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                        : 'bg-[#0B0F14] border-[#222D3D] text-[#CBD5E1] hover:border-[#334155]'
                    }`}
                  >
                    Aucune (HTTP / CDN)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      update('wsSecurity', 'tls');
                      if (options.port === 80) update('port', 443);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium text-center transition-colors ${
                      options.wsSecurity === 'tls'
                        ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#10B981]'
                        : 'bg-[#0B0F14] border-[#222D3D] text-[#CBD5E1] hover:border-[#334155]'
                    }`}
                  >
                    TLS (Certificat)
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#64748B] leading-relaxed">
                  {options.wsSecurity === 'tls'
                    ? 'Génère un certificat auto-signé dans /etc/ssl/veltro/ (remplaçable par Let’s Encrypt). Le SNI ci-dessous est libre et indépendant du Host WS.'
                    : 'Mode compatible HTTP / Cloudflare / port 80 ou 8080. Xray Reality n’utilise pas WebSocket en serveur standard.'}
                </p>
              </div>

              {options.wsSecurity === 'tls' && (
                <div>
                  <label htmlFor="vps-ws-sni" className={labelClass}>
                    SNI TLS <span className="text-[#64748B] font-normal">(libre, indépendant du Host WS)</span>
                  </label>
                  <input
                    id="vps-ws-sni"
                    type="text"
                    value={options.sni}
                    onChange={(e) => update('sni', e.target.value)}
                    placeholder="ex. ws.batch.com"
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
              )}
            </div>
          )}

          {/* SNI Reality (only for tcp / grpc Reality) */}
          {options.transport !== 'ws' && (
            <div className="space-y-2.5 pt-2 border-t border-[#1E293B]">
              <label htmlFor="vps-sni" className={labelClass}>Cible SNI Reality (TLS 1.3)</label>
              <input
                id="vps-sni"
                type="text"
                value={options.sni}
                onChange={(e) => update('sni', e.target.value)}
                placeholder="www.cloudflare.com"
                className={`${inputClass} font-mono text-xs`}
              />
              <div className="flex flex-wrap gap-1.5">
                {SNI_PRESETS.map((preset) => {
                  const active = options.sni.trim() === preset.host;
                  return (
                    <button
                      key={preset.host}
                      type="button"
                      onClick={() => update('sni', preset.host)}
                      title={preset.note}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#18212D] border-[#10B981]/50 text-[#10B981]'
                          : 'bg-[#0B0F14] border-[#222D3D] text-[#94A3B8] hover:text-[#E2E8F0]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Toggles */}
          <div className="pt-2 border-t border-[#1E293B] divide-y divide-[#1E293B]">
            {[
              {
                key: 'enableBbr' as const,
                title: 'Activer TCP BBR',
                desc: 'Optimise la vitesse et la stabilité sur réseau mobile',
              },
              {
                key: 'configureUfw' as const,
                title: 'Configurer UFW (pare-feu)',
                desc: `Ouvre le port SSH actuel et ${options.port}/tcp`,
              },
              {
                key: 'blockBitTorrent' as const,
                title: 'Bloquer le trafic BitTorrent',
                desc: 'Protège l’adresse IP du VPS contre les abus DMCA',
              },
              {
                key: 'blockPrivateIps' as const,
                title: 'Bloquer les IP privées',
                desc: 'Évite l’accès au réseau interne du serveur (geoip:private)',
              },
              {
                key: 'includeQrTerminal' as const,
                title: 'Afficher le QR code en terminal',
                desc: 'Installe qrencode pour scanner depuis votre téléphone',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4 cursor-pointer"
              >
                <div>
                  <span className="block text-sm font-medium text-[#F1F5F9]">{item.title}</span>
                  <span className="block text-xs text-[#94A3B8]">{item.desc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={options[item.key]}
                  onChange={(e) => update(item.key, e.target.checked)}
                  className="w-4 h-4 accent-[#10B981] shrink-0"
                />
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenImport}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-sm font-medium text-[#F1F5F9] flex items-center justify-center gap-2 transition-colors"
          >
            <Upload className="w-4 h-4 text-[#10B981]" />
            J’ai mon lien vless:// — Importer
          </button>
          </>
          )}
        </section>

        {/* Script viewer */}
        <section className="xl:col-span-7 bg-[#121821] border border-[#222D3D] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#222D3D] flex flex-wrap items-center justify-between gap-3 bg-[#0F151D]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Terminal className="w-4 h-4 text-[#10B981] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-mono font-medium text-[#F1F5F9] truncate">
                  {scriptMeta.filename}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  {scriptMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyScript}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-xs font-medium text-[#F1F5F9] flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {copiedScript ? (
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedScript ? 'Copié' : 'Copier'}
              </button>
              <button
                type="button"
                onClick={handleDownloadScript}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger .sh
              </button>
            </div>
          </div>

          {/* Launch command hint */}
          <div className="px-5 py-3 border-b border-[#1E293B] bg-[#0B0F14]/70 flex items-center justify-between gap-3">
            <code className="text-xs font-mono text-[#CBD5E1] truncate">
              {runCommand}
            </code>
            <button
              type="button"
              onClick={handleCopyCommand}
              className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#18212D] shrink-0 whitespace-nowrap transition-colors"
            >
              {copiedCmd ? 'Copié' : 'Copier la commande'}
            </button>
          </div>

          <div className="bg-[#0B0F14] p-5 overflow-x-auto max-h-[580px] overflow-y-auto">
            <pre className="text-xs font-mono text-[#CBD5E1] leading-relaxed">
              <code>{script}</code>
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}

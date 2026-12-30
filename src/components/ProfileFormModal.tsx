import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { UtlsFingerprint, VlessFlow, VlessProfile, VlessSecurity, VlessTransport } from '../types/vpn';
import { buildVlessUri, generateUuidV4, inferCountryCode, validateProfile } from '../lib/vless';

interface ProfileFormModalProps {
  open: boolean;
  editingProfile: VlessProfile | null;
  onClose: () => void;
  onSave: (profile: VlessProfile) => void;
}

const TRANSPORTS: { value: VlessTransport; label: string }[] = [
  { value: 'tcp', label: 'TCP (RAW)' },
  { value: 'ws', label: 'WebSocket' },
  { value: 'grpc', label: 'gRPC' },
  { value: 'httpupgrade', label: 'HTTPUpgrade' },
  { value: 'xhttp', label: 'XHTTP' },
];

const SECURITIES: { value: VlessSecurity; label: string }[] = [
  { value: 'reality', label: 'Reality (Recommandé)' },
  { value: 'tls', label: 'TLS standard' },
  { value: 'none', label: 'Aucune (Non chiffré)' },
];

const FLOWS: { value: VlessFlow; label: string }[] = [
  { value: 'xtls-rprx-vision', label: 'xtls-rprx-vision' },
  { value: 'xtls-rprx-vision-udp443', label: 'xtls-rprx-vision-udp443' },
  { value: '', label: 'Aucun' },
];

const FINGERPRINTS: UtlsFingerprint[] = [
  'chrome',
  'firefox',
  'safari',
  'ios',
  'android',
  'edge',
  'random',
  'randomized',
];

function createEmptyProfile(): VlessProfile {
  return {
    id: `vless_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    countryCode: 'FR',
    location: 'France',
    address: '',
    port: 443,
    uuid: generateUuidV4(),
    encryption: 'none',
    flow: 'xtls-rprx-vision',
    transport: 'tcp',
    security: 'reality',
    sni: 'www.cloudflare.com',
    fingerprint: 'chrome',
    alpn: 'h2,http/1.1',
    allowInsecure: false,
    publicKey: '',
    shortId: '',
    spiderX: '/',
    path: '/',
    host: '',
    serviceName: '',
    headerType: 'none',
    mode: 'gun',
    isDemo: false,
    lastLatencyMs: null,
    lastTestedAt: null,
    createdAt: Date.now(),
  };
}

export function ProfileFormModal({ open, editingProfile, onClose, onSave }: ProfileFormModalProps) {
  const [form, setForm] = useState<VlessProfile>(createEmptyProfile);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setForm(editingProfile ? { ...editingProfile } : createEmptyProfile());
      setErrors([]);
    }
  }, [open, editingProfile]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = <K extends keyof VlessProfile>(key: K, value: VlessProfile[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'transport' && value !== 'tcp' && next.flow) {
        next.flow = '';
      }
      if (key === 'security' && value === 'none') {
        next.flow = '';
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validateProfile(form);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }
    const inferred = inferCountryCode(form.name, form.address);
    onSave({
      ...form,
      name: form.name.trim(),
      address: form.address.trim(),
      port: Number(form.port),
      uuid: form.uuid.trim(),
      sni: form.sni.trim(),
      publicKey: form.publicKey.trim(),
      shortId: form.shortId.trim(),
      spiderX: form.spiderX.trim(),
      path: form.path.trim() || '/',
      host: form.host.trim(),
      serviceName: form.serviceName.trim(),
      countryCode: form.countryCode || inferred.code,
      location: form.location || inferred.location,
      isDemo: false,
    });
    onClose();
  };

  const previewUri = buildVlessUri({
    ...form,
    name: form.name || 'Nouveau serveur',
    address: form.address || 'serveur.exemple.net',
  });

  const inputClass =
    'w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981] transition-colors';
  const labelClass = 'block text-xs font-medium text-[#94A3B8] mb-1.5';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-form-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-2xl max-h-[92vh] bg-[#121821] border border-[#222D3D] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#334155] rounded-full mx-auto mt-3 shrink-0" />

        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#222D3D] shrink-0">
          <h2 id="profile-form-title" className="text-lg font-semibold text-[#F1F5F9]">
            {editingProfile ? 'Modifier le profil VLESS' : 'Nouveau profil VLESS'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#18212D] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {errors.length > 0 && (
            <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 space-y-1">
              {errors.map((err) => (
                <p key={err} className="text-xs text-[#FCA5A5]">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Identité & Serveur */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-6">
              <label htmlFor="pf-name" className={labelClass}>Nom du profil</label>
              <input
                id="pf-name"
                type="text"
                placeholder="ex. Paris — VPS Principal"
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="pf-address" className={labelClass}>Adresse (domaine / IP)</label>
              <input
                id="pf-address"
                type="text"
                placeholder="vpn.domaine.fr"
                value={form.address}
                onChange={(e) => update('address', e.target.value)}
                className={`${inputClass} font-mono text-xs`}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pf-port" className={labelClass}>Port</label>
              <input
                id="pf-port"
                type="number"
                min={1}
                max={65535}
                value={form.port}
                onChange={(e) => update('port', Number(e.target.value))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* UUID */}
          <div>
            <label htmlFor="pf-uuid" className={labelClass}>Identifiant UUID VLESS</label>
            <div className="flex gap-2">
              <input
                id="pf-uuid"
                type="text"
                value={form.uuid}
                onChange={(e) => update('uuid', e.target.value)}
                className={`${inputClass} font-mono text-xs`}
              />
              <button
                type="button"
                onClick={() => update('uuid', generateUuidV4())}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#222D3D] text-xs font-medium text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                title="Générer un UUID v4"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Générer
              </button>
            </div>
          </div>

          {/* Protocole & Transport */}
          <div className="pt-2 border-t border-[#222D3D] grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pf-transport" className={labelClass}>Transport</label>
              <select
                id="pf-transport"
                value={form.transport}
                onChange={(e) => update('transport', e.target.value as VlessTransport)}
                className={inputClass}
              >
                {TRANSPORTS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pf-security" className={labelClass}>Sécurité</label>
              <select
                id="pf-security"
                value={form.security}
                onChange={(e) => update('security', e.target.value as VlessSecurity)}
                className={inputClass}
              >
                {SECURITIES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pf-flow" className={labelClass}>Flux XTLS</label>
              <select
                id="pf-flow"
                value={form.flow}
                disabled={form.transport !== 'tcp' || form.security === 'none'}
                onChange={(e) => update('flow', e.target.value as VlessFlow)}
                className={`${inputClass} disabled:opacity-45`}
              >
                {FLOWS.map((f) => (
                  <option key={f.value || 'none'} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Champs TLS / Reality */}
          {form.security !== 'none' && (
            <div className="pt-2 border-t border-[#222D3D] space-y-4">
              <h3 className="text-sm font-semibold text-[#F1F5F9]">
                Paramètres {form.security === 'reality' ? 'Reality' : 'TLS'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="pf-sni" className={labelClass}>SNI (Server Name)</label>
                  <input
                    id="pf-sni"
                    type="text"
                    placeholder="www.cloudflare.com"
                    value={form.sni}
                    onChange={(e) => update('sni', e.target.value)}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label htmlFor="pf-fp" className={labelClass}>Empreinte uTLS (Fingerprint)</label>
                  <select
                    id="pf-fp"
                    value={form.fingerprint}
                    onChange={(e) => update('fingerprint', e.target.value as UtlsFingerprint)}
                    className={inputClass}
                  >
                    {FINGERPRINTS.map((fp) => (
                      <option key={fp} value={fp}>
                        {fp}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {form.security === 'reality' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label htmlFor="pf-pbk" className={labelClass}>Clé publique Reality (pbk)</label>
                    <input
                      id="pf-pbk"
                      type="text"
                      placeholder="Base64 public key"
                      value={form.publicKey}
                      onChange={(e) => update('publicKey', e.target.value)}
                      className={`${inputClass} font-mono text-xs`}
                    />
                  </div>
                  <div>
                    <label htmlFor="pf-sid" className={labelClass}>Short ID (sid)</label>
                    <input
                      id="pf-sid"
                      type="text"
                      placeholder="ex. 6ba85179"
                      value={form.shortId}
                      onChange={(e) => update('shortId', e.target.value)}
                      className={`${inputClass} font-mono text-xs`}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="pf-spx" className={labelClass}>SpiderX (spx, optionnel)</label>
                    <input
                      id="pf-spx"
                      type="text"
                      placeholder="/"
                      value={form.spiderX}
                      onChange={(e) => update('spiderX', e.target.value)}
                      className={`${inputClass} font-mono text-xs`}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label htmlFor="pf-alpn" className={labelClass}>ALPN</label>
                    <input
                      id="pf-alpn"
                      type="text"
                      placeholder="h2,http/1.1"
                      value={form.alpn}
                      onChange={(e) => update('alpn', e.target.value)}
                      className={`${inputClass} font-mono text-xs`}
                    />
                  </div>
                  <label className="min-h-[42px] flex items-center gap-3 text-sm text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.allowInsecure}
                      onChange={(e) => update('allowInsecure', e.target.checked)}
                      className="w-4 h-4 rounded accent-[#10B981]"
                    />
                    Autoriser certificat auto-signé
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Paramètres transport additionnels */}
          {(form.transport === 'ws' || form.transport === 'httpupgrade' || form.transport === 'xhttp') && (
            <div className="pt-2 border-t border-[#222D3D] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pf-host" className={labelClass}>En-tête Host</label>
                <input
                  id="pf-host"
                  type="text"
                  placeholder="cdn.domaine.fr"
                  value={form.host}
                  onChange={(e) => update('host', e.target.value)}
                  className={`${inputClass} font-mono text-xs`}
                />
              </div>
              <div>
                <label htmlFor="pf-path" className={labelClass}>Chemin (Path)</label>
                <input
                  id="pf-path"
                  type="text"
                  placeholder="/vless-ws"
                  value={form.path}
                  onChange={(e) => update('path', e.target.value)}
                  className={`${inputClass} font-mono text-xs`}
                />
              </div>
            </div>
          )}

          {form.transport === 'grpc' && (
            <div className="pt-2 border-t border-[#222D3D] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pf-service" className={labelClass}>Service Name gRPC</label>
                <input
                  id="pf-service"
                  type="text"
                  placeholder="grpc-stream"
                  value={form.serviceName}
                  onChange={(e) => update('serviceName', e.target.value)}
                  className={`${inputClass} font-mono text-xs`}
                />
              </div>
              <div>
                <label htmlFor="pf-mode" className={labelClass}>Mode gRPC</label>
                <select
                  id="pf-mode"
                  value={form.mode}
                  onChange={(e) => update('mode', e.target.value)}
                  className={inputClass}
                >
                  <option value="gun">gun (Standard)</option>
                  <option value="multi">multi (Multiplexé)</option>
                </select>
              </div>
            </div>
          )}

          {/* Aperçu URI temps réel */}
          <div className="pt-2 border-t border-[#222D3D]">
            <span className="block text-xs font-medium text-[#94A3B8] mb-1.5">Aperçu de l’URI</span>
            <p className="rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2.5 text-[11px] font-mono text-[#94A3B8] break-all leading-relaxed">
              {previewUri}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#222D3D] bg-[#0F151D] shrink-0 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-[#CBD5E1] hover:bg-[#18212D] transition-colors whitespace-nowrap"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-semibold transition-colors whitespace-nowrap"
          >
            {editingProfile ? 'Enregistrer' : 'Créer le profil'}
          </button>
        </div>
      </form>
    </div>
  );
}

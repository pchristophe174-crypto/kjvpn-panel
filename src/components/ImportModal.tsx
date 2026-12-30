import { useEffect, useState } from 'react';
import { Link2, Upload, X } from 'lucide-react';
import type { Subscription, VlessProfile } from '../types/vpn';
import { parseSubscriptionInput } from '../lib/vless';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (profiles: VlessProfile[], subscription?: Subscription) => void;
}

export async function fetchAndParseSubscription(
  url: string,
  subId: string
): Promise<{ profiles?: VlessProfile[]; error?: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url.trim());
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { error: "L'URL doit commencer par https:// ou http://." };
    }
  } catch {
    return { error: "URL d'abonnement invalide." };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(parsedUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) {
      return { error: `Le serveur a répondu avec le code HTTP ${response.status}.` };
    }
    const text = await response.text();
    const res = parseSubscriptionInput(text);
    if (res.profiles.length === 0) {
      return {
        error: res.errors[0] || 'Aucun lien vless:// valide trouvé dans la réponse.',
      };
    }
    return {
      profiles: res.profiles.map((p) => ({ ...p, subscriptionId: subId })),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { error: 'Délai dépassé (10 s) lors du chargement de l’abonnement.' };
    }
    return {
      error:
        'Impossible de lire cette URL depuis le navigateur (souvent bloqué par CORS). Téléchargez son contenu et collez-le dans l’onglet « Liens / Base64 ».',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function ImportModal({ open, onClose, onImport }: ImportModalProps) {
  const [mode, setMode] = useState<'paste' | 'url'>('paste');
  const [raw, setRaw] = useState('');
  const [subName, setSubName] = useState('');
  const [subUrl, setSubUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setRaw('');
      setSubName('');
      setSubUrl('');
      setErrors([]);
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors([]);

    if (mode === 'paste') {
      const res = parseSubscriptionInput(raw);
      if (res.profiles.length === 0) {
        setErrors(res.errors);
        return;
      }
      onImport(res.profiles);
      onClose();
      return;
    }

    const url = subUrl.trim();
    if (!url) {
      setErrors(["Renseignez l'URL d'abonnement (https://...)."]);
      return;
    }

    const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setLoading(true);
    const result = await fetchAndParseSubscription(url, subId);
    setLoading(false);

    if (result.error || !result.profiles) {
      setErrors([result.error || "Impossible d'importer cet abonnement."]);
      return;
    }

    let fallbackName = 'Abonnement VLESS';
    try {
      fallbackName = new URL(url).hostname;
    } catch {
      // keep default
    }

    const subscription: Subscription = {
      id: subId,
      name: subName.trim() || fallbackName,
      url,
      nodeCount: result.profiles.length,
      lastUpdated: Date.now(),
      lastError: null,
    };

    onImport(result.profiles, subscription);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-xl bg-[#121821] border border-[#222D3D] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#334155] rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#222D3D]">
          <h2 id="import-modal-title" className="text-lg font-semibold text-[#F1F5F9]">
            Importer des profils VLESS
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

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F14] border border-[#222D3D] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('paste');
                setErrors([]);
              }}
              className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                mode === 'paste'
                  ? 'bg-[#18212D] text-[#10B981]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Liens / Base64
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('url');
                setErrors([]);
              }}
              className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                mode === 'url'
                  ? 'bg-[#18212D] text-[#10B981]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              URL d’abonnement
            </button>
          </div>

          {mode === 'paste' ? (
            <>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Collez un ou plusieurs liens <code className="font-mono text-[#E2E8F0]">vless://</code> (un par ligne) ou le contenu Base64 d’un abonnement. Les paramètres Reality, TLS, WS (Host/Path), gRPC et XTLS-Vision sont reconnus automatiquement.
              </p>

              <div>
                <label htmlFor="import-textarea" className="sr-only">
                  Liens VLESS ou abonnement Base64
                </label>
                <textarea
                  id="import-textarea"
                  rows={6}
                  value={raw}
                  onChange={(e) => {
                    setRaw(e.target.value);
                    if (errors.length) setErrors([]);
                  }}
                  placeholder="vless://uuid@serveur.exemple.net:443?security=reality&pbk=...&sni=www.cloudflare.com&fp=chrome&type=tcp&flow=xtls-rprx-vision#Mon-Serveur"
                  className="w-full rounded-xl bg-[#0B0F14] border border-[#222D3D] p-3.5 text-xs font-mono text-[#F1F5F9] placeholder-[#475569] resize-y focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]"
                />
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Ajoutez une URL d’abonnement Xray/v2ray (liste de liens <code className="font-mono text-[#E2E8F0]">vless://</code> ou texte Base64) pour l’enregistrer et la mettre à jour depuis <strong className="text-[#E2E8F0] font-medium">Profils VLESS</strong>.
              </p>
              <div>
                <label htmlFor="sub-name" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Nom (optionnel)
                </label>
                <input
                  id="sub-name"
                  type="text"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="ex. Mon serveur perso"
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder-[#475569] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]"
                />
              </div>
              <div>
                <label htmlFor="sub-url" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  URL d’abonnement
                </label>
                <input
                  id="sub-url"
                  type="url"
                  value={subUrl}
                  onChange={(e) => {
                    setSubUrl(e.target.value);
                    if (errors.length) setErrors([]);
                  }}
                  placeholder="https://exemple.net/sub/vless.txt"
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-xs font-mono text-[#F1F5F9] placeholder-[#475569] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]"
                />
              </div>
            </div>
          )}

          {errors.length > 0 && (
            <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 space-y-1">
              {errors.map((err) => (
                <p key={err} className="text-xs text-[#FCA5A5] leading-relaxed">
                  {err}
                </p>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-[#CBD5E1] hover:bg-[#18212D] transition-colors whitespace-nowrap"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {mode === 'paste' ? <Upload className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              {loading ? 'Chargement…' : mode === 'paste' ? 'Importer' : 'Enregistrer & importer'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

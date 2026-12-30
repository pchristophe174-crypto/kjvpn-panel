import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, X } from 'lucide-react';
import type { AppSettings, RoutingConfig, VlessProfile } from '../types/vpn';
import { buildVlessUri, buildXrayConfig } from '../lib/vless';
import { downloadTextFile } from '../lib/storage';

interface QrCodeModalProps {
  profile: VlessProfile | null;
  routing: RoutingConfig;
  settings: AppSettings;
  onClose: () => void;
}

export function QrCodeModal({ profile, routing, settings, onClose }: QrCodeModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const uri = profile ? buildVlessUri(profile) : '';

  useEffect(() => {
    if (!profile || !canvasRef.current) return;
    setQrError(null);
    QRCode.toCanvas(
      canvasRef.current,
      uri,
      {
        width: 248,
        margin: 2,
        color: {
          dark: '#0B0F14',
          light: '#F8FAFC',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        if (err) {
          setQrError("Impossible de générer le QR code pour cette configuration (URI trop longue).");
        }
      }
    );
  }, [profile, uri]);

  useEffect(() => {
    if (!profile) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [profile, onClose]);

  if (!profile) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadJson = () => {
    const config = buildXrayConfig(profile, routing, settings);
    const slug = profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    downloadTextFile(`veltro-${slug || 'profile'}.json`, JSON.stringify(config, null, 2), 'application/json');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#121821] border border-[#222D3D] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#334155] rounded-full mx-auto mt-3" />

        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[#222D3D]">
          <div className="min-w-0">
            <h2 id="qr-modal-title" className="text-lg font-semibold text-[#F1F5F9] truncate">
              {profile.name}
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              {profile.transport.toUpperCase()}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {profile.security.toUpperCase()}
              {profile.flow ? (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {profile.flow}
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#18212D] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center gap-5">
          {qrError ? (
            <div className="w-60 h-60 rounded-2xl bg-[#0B0F14] border border-[#222D3D] p-5 flex items-center justify-center text-center text-xs text-[#F59E0B]">
              {qrError}
            </div>
          ) : (
            <div className="p-3 bg-[#F8FAFC] rounded-2xl">
              <canvas ref={canvasRef} className="block w-[224px] h-[224px]" />
            </div>
          )}

          <p className="text-xs text-center text-[#94A3B8] max-w-sm leading-relaxed">
            Scannez ce QR code depuis v2rayNG, NekoBox, Happ ou Hiddify sur Android pour importer immédiatement ce nœud VLESS.
          </p>

          <div className="w-full">
            <label htmlFor="vless-uri-preview" className="block text-xs font-medium text-[#94A3B8] mb-2">
              Lien VLESS généré
            </label>
            <textarea
              id="vless-uri-preview"
              readOnly
              value={uri}
              rows={3}
              className="w-full rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2.5 text-xs font-mono text-[#CBD5E1] resize-none focus:outline-none focus:ring-2 focus:ring-[#10B981]/50"
            />
          </div>

          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 pb-safe">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              {copiedUri ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedUri ? 'Lien copié' : 'Copier le lien'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-[#F1F5F9] font-medium text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              <Download className="w-4 h-4" />
              Export Xray JSON
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

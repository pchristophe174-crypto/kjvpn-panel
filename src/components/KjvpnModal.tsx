import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface KjvpnModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}

export function KjvpnModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: KjvpnModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[100] bg-[#05080C]/80 backdrop-blur-sm overflow-y-auto p-3 sm:p-5 flex"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} m-auto rounded-2xl bg-[#121821] border border-[#1E293B] shadow-2xl overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[#1E293B] flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-base font-semibold text-[#F1F5F9] truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#94A3B8]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[36px] min-w-[36px] rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E293B] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
}

interface KjvpnConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function KjvpnConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  danger = true,
  onConfirm,
  onCancel,
}: KjvpnConfirmModalProps) {
  return (
    <KjvpnModal open={open} title={title} onClose={onCancel} maxWidthClass="max-w-md">
      <div className="space-y-5">
        <p className="text-sm text-[#CBD5E1] leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] px-4 rounded-lg border border-[#1E293B] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] hover:bg-[#1A222E] whitespace-nowrap transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onCancel();
            }}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              danger
                ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                : 'bg-[#10B981] hover:bg-[#059669] text-[#04130E]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </KjvpnModal>
  );
}

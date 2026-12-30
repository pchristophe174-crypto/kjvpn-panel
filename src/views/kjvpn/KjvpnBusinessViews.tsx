import { useMemo, useState, type FormEvent } from 'react';
import { Copy, Plus, Send, Trash2 } from 'lucide-react';
import type {
  KjvpnCampaign,
  KjvpnReseller,
  KjvpnRole,
  KjvpnService,
  KjvpnState,
  KjvpnTicket,
  KjvpnVoucher,
  ServerKind,
  ServerProtocol,
} from '../../types/kjvpn';
import {
  daysFromNow,
  formatDateFr,
  formatFcfa,
  formatGo,
  generateCode,
  uid,
} from '../../lib/kjvpnData';
import { KjvpnConfirmModal, KjvpnModal } from '../../components/KjvpnModal';

const inputCls =
  'w-full min-h-[42px] px-3.5 rounded-lg bg-[#0D1219] border border-[#1E293B] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981] transition-colors';
const btnPrimary =
  'min-h-[40px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors';
const btnGhost =
  'min-h-[34px] px-2.5 rounded-lg border border-[#1E293B] hover:border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors';
const btnDanger =
  'min-h-[34px] px-2.5 rounded-lg border border-[#1E293B] hover:border-[#DC2626]/60 text-xs font-medium text-[#FCA5A5] hover:bg-[#DC2626]/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors';

interface SharedProps {
  state: KjvpnState;
  role: KjvpnRole;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState, log?: { op: string; desc: string }) => void;
  onNotify: (msg: string) => void;
}

/* =========================== RESELLERS =========================== */

const RESELLER_PROTOCOL_OPTIONS: { kind: ServerKind; label: string; hint: string }[] = [
  { kind: 'vless', label: 'VLESS / V2Ray', hint: 'WS / TCP / gRPC' },
  { kind: 'ssh', label: 'SSH Tunnel', hint: 'SSH / HTTP Payload' },
  { kind: 'payload', label: 'Custom Payload', hint: 'Relais HTTP / WS' },
  { kind: 'udp', label: 'UDP / ZiVPN', hint: 'UDP 5667 · plage dédiée' },
];

export function KjvpnResellersView({ state, onUpdate, onNotify }: SharedProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [creditTarget, setCreditTarget] = useState<KjvpnReseller | null>(null);
  const [protoTarget, setProtoTarget] = useState<KjvpnReseller | null>(null);
  const [creditGo, setCreditGo] = useState('100');
  const [creditDays, setCreditDays] = useState('30');

  const [nom, setNom] = useState('');
  const [identifiant, setIdentifiant] = useState('');
  const [telephone, setTelephone] = useState('');
  const [quotaGo, setQuotaGo] = useState('200');
  const [newAllowed, setNewAllowed] = useState<ServerKind[]>(['vless']);

  const toggleNewProto = (kind: ServerKind) => {
    setNewAllowed((prev) =>
      prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]
    );
  };

  const toggleResellerProto = (resellerId: string, kind: ServerKind) => {
    onUpdate(
      (prev) => ({
        ...prev,
        resellers: prev.resellers.map((r) => {
          if (r.id !== resellerId) return r;
          const current = new Set<ServerKind>(r.allowedProtocols || ['vless']);
          if (current.has(kind)) current.delete(kind);
          else current.add(kind);
          return { ...r, allowedProtocols: Array.from(current) };
        }),
      }),
      { op: 'Autorisations protocoles', desc: `Mise à jour ${kind.toUpperCase()} (${resellerId})` }
    );
    setProtoTarget((prev) => {
      if (!prev || prev.id !== resellerId) return prev;
      const current = new Set<ServerKind>(prev.allowedProtocols || ['vless']);
      if (current.has(kind)) current.delete(kind);
      else current.add(kind);
      return { ...prev, allowedProtocols: Array.from(current) };
    });
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim() || !identifiant.trim()) return;
    const res: KjvpnReseller = {
      id: uid('res'),
      nom: nom.trim(),
      identifiant: identifiant.trim().toLowerCase(),
      telephone: telephone.trim(),
      quotaTotalGo: Number(quotaGo) || 100,
      quotaUtiliseGo: 0,
      statut: 'actif',
      expiration: daysFromNow(30),
      allowedProtocols: newAllowed.length > 0 ? newAllowed : ['vless'],
    };
    onUpdate(
      (prev) => ({ ...prev, resellers: [res, ...prev.resellers] }),
      { op: 'Revendeur créé', desc: `${res.nom} (${formatGo(res.quotaTotalGo)})` }
    );
    onNotify(`Revendeur « ${res.nom} » créé.`);
    setModalOpen(false);
    setNom('');
    setIdentifiant('');
    setTelephone('');
    setNewAllowed(['vless']);
  };

  const handleCredit = (e: FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    const g = Number(creditGo) || 0;
    const d = Number(creditDays) || 0;
    onUpdate(
      (prev) => ({
        ...prev,
        resellers: prev.resellers.map((r) => {
          if (r.id !== creditTarget.id) return r;
          const baseExp = Math.max(Date.now(), new Date(r.expiration).getTime());
          return {
            ...r,
            quotaTotalGo: r.quotaTotalGo + g,
            expiration: d > 0 ? new Date(baseExp + d * 86400000).toISOString() : r.expiration,
          };
        }),
      }),
      { op: 'Recharge revendeur', desc: `${creditTarget.nom} (+${formatGo(g)} · +${d} j)` }
    );
    onNotify(`Solde de « ${creditTarget.nom} » rechargé (+${formatGo(g)}).`);
    setCreditTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          {state.resellers.length} compte(s) revendeurs actifs sur la plateforme.
        </p>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Nouveau revendeur
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Revendeur</th>
                <th className="py-3 px-4">Identifiant</th>
                <th className="py-3 px-4 text-right">Quota utilisé</th>
                <th className="py-3 px-4 text-right">Clients</th>
                <th className="py-3 px-4">Expiration</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {state.resellers.map((r) => {
                const count = state.clients.filter((c) => c.resellerId === r.id).length;
                const pct =
                  r.quotaTotalGo > 0
                    ? Math.min(100, Math.round((r.quotaUtiliseGo / r.quotaTotalGo) * 100))
                    : 0;
                return (
                  <tr key={r.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{r.nom}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                      {r.identifiant}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums text-xs text-[#CBD5E1]">
                        {formatGo(r.quotaUtiliseGo)} / {formatGo(r.quotaTotalGo)} ({pct} %)
                      </div>
                      <div className="w-28 ml-auto mt-1 h-1 rounded-full bg-[#1E293B] overflow-hidden">
                        <div
                          className={`h-full ${pct >= 90 ? 'bg-[#D97706]' : 'bg-[#10B981]'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {count}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatDateFr(r.expiration)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          r.statut === 'actif' ? 'text-[#10B981]' : 'text-[#D97706]'
                        }`}
                      >
                        {r.statut === 'actif' ? 'Actif' : 'Suspendu'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProtoTarget(r)}
                          className={btnGhost}
                        >
                          Protocoles ({(r.allowedProtocols || ['vless']).length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreditTarget(r);
                            setCreditGo('100');
                            setCreditDays('30');
                          }}
                          className={btnGhost}
                        >
                          Recharger
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdate(
                              (prev) => ({
                                ...prev,
                                resellers: prev.resellers.map((x) =>
                                  x.id === r.id
                                    ? { ...x, statut: x.statut === 'actif' ? 'suspendu' : 'actif' }
                                    : x
                                ),
                              }),
                              {
                                op: r.statut === 'actif' ? 'Revendeur suspendu' : 'Revendeur réactivé',
                                desc: r.nom,
                              }
                            )
                          }
                          className={btnGhost}
                        >
                          {r.statut === 'actif' ? 'Suspendre' : 'Activer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Nouveau compte revendeur" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom / Boutique</label>
            <input required value={nom} onChange={(e) => setNom(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Identifiant</label>
              <input
                required
                value={identifiant}
                onChange={(e) => setIdentifiant(e.target.value)}
                placeholder="ex : kayes.vpn"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Quota initial (Go)</label>
              <input
                type="number"
                min="10"
                value={quotaGo}
                onChange={(e) => setQuotaGo(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Téléphone</label>
            <input value={telephone} onChange={(e) => setTelephone(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-[#CBD5E1]">Protocoles autorisés</label>
            <div className="grid grid-cols-2 gap-2">
              {RESELLER_PROTOCOL_OPTIONS.map((opt) => {
                const checked = newAllowed.includes(opt.kind);
                return (
                  <button
                    key={opt.kind}
                    type="button"
                    onClick={() => toggleNewProto(opt.kind)}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      checked
                        ? 'bg-[#10B981]/12 border-[#10B981]/40 text-[#F1F5F9]'
                        : 'bg-[#0D1219] border-[#1E293B] text-[#94A3B8]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[10px] opacity-75">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Créer le revendeur
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(protoTarget)}
        title={`Protocoles autorisés · ${protoTarget?.nom || ''}`}
        onClose={() => setProtoTarget(null)}
      >
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8]">
            Choisissez les protocoles affichés comme « Autorisé pour vos comptes » dans l’espace
            de ce revendeur.
          </p>
          <div className="space-y-2">
            {RESELLER_PROTOCOL_OPTIONS.map((opt) => {
              const allowed = (protoTarget?.allowedProtocols || ['vless']).includes(opt.kind);
              return (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => protoTarget && toggleResellerProto(protoTarget.id, opt.kind)}
                  className={`w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                    allowed
                      ? 'bg-[#10B981]/10 border-[#10B981]/35'
                      : 'bg-[#0D1219] border-[#1E293B] hover:border-[#334155]'
                  }`}
                >
                  <div className="text-left">
                    <div className="text-sm font-semibold text-[#F1F5F9]">{opt.label}</div>
                    <div className="text-xs text-[#94A3B8]">{opt.hint}</div>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      allowed ? 'text-[#10B981]' : 'text-[#64748B]'
                    }`}
                  >
                    {allowed ? 'Autorisé' : 'Refusé'}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end pt-2">
            <button type="button" onClick={() => setProtoTarget(null)} className={btnPrimary}>
              Terminé
            </button>
          </div>
        </div>
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(creditTarget)}
        title={`Recharger ${creditTarget?.nom || ''}`}
        onClose={() => setCreditTarget(null)}
      >
        <form onSubmit={handleCredit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Go à ajouter</label>
              <input
                type="number"
                min="1"
                value={creditGo}
                onChange={(e) => setCreditGo(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Jours à ajouter</label>
              <input
                type="number"
                min="0"
                value={creditDays}
                onChange={(e) => setCreditDays(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreditTarget(null)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Confirmer la recharge
            </button>
          </div>
        </form>
      </KjvpnModal>
    </div>
  );
}

/* =========================== VOUCHERS =========================== */

export function KjvpnVouchersView({ state, onUpdate, onNotify }: SharedProps) {
  const [filterType, setFilterType] = useState<'all' | 'standard' | 'essai'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<KjvpnVoucher | null>(null);

  const [vType, setVType] = useState<'standard' | 'essai'>('standard');
  const [planId, setPlanId] = useState(state.plans[1]?.id || state.plans[0]?.id || '');
  const [qty, setQty] = useState('3');

  const filtered = useMemo(
    () => state.vouchers.filter((v) => filterType === 'all' || v.type === filterType),
    [state.vouchers, filterType]
  );

  const handleGenerate = (e: FormEvent) => {
    e.preventDefault();
    const count = Math.min(25, Math.max(1, Number(qty) || 1));
    const plan = state.plans.find((p) => p.id === planId);
    const created: KjvpnVoucher[] = Array.from({ length: count }, () => ({
      id: uid('vch'),
      code: generateCode(vType === 'essai' ? 'TRY' : 'KJ'),
      type: vType,
      planNom: vType === 'essai' ? 'Essai 24h' : plan?.nom || 'Forfait Standard',
      volumeGo: vType === 'essai' ? 2 : plan?.volumeGo || 30,
      dureeJours: vType === 'essai' ? 1 : plan?.dureeJours || 30,
      prixFcfa: vType === 'essai' ? 0 : plan?.prixFcfa || 3500,
      statut: 'disponible',
      createdAt: new Date().toISOString(),
    }));
    onUpdate(
      (prev) => ({ ...prev, vouchers: [...created, ...prev.vouchers] }),
      { op: 'Génération vouchers', desc: `${count} voucher(s) ${vType}` }
    );
    onNotify(`${count} voucher(s) généré(s).`);
    setModalOpen(false);
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`Code ${code} copié.`);
    } catch {
      onNotify(`Code : ${code}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121821] border border-[#1E293B]">
          {(['all', 'standard', 'essai'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                filterType === t
                  ? 'bg-[#1E293B] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {t === 'all' ? 'Tous' : t === 'standard' ? 'Standards' : 'Essais'}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Générer des vouchers
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Code</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Forfait</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Prix</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-mono text-xs font-semibold text-[#F1F5F9] whitespace-nowrap">
                    {v.code}
                  </td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">
                    {v.type === 'essai' ? 'Essai' : 'Standard'}
                  </td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{v.planNom}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatGo(v.volumeGo)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                    {v.prixFcfa === 0 ? 'Gratuit' : formatFcfa(v.prixFcfa)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`text-xs font-medium ${
                        v.statut === 'disponible'
                          ? 'text-[#10B981]'
                          : v.statut === 'utilise'
                          ? 'text-[#94A3B8]'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {v.statut === 'disponible'
                        ? 'Disponible'
                        : v.statut === 'utilise'
                        ? 'Utilisé'
                        : 'Révoqué'}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => copyCode(v.code)} className={btnGhost}>
                        <Copy className="w-3 h-3" />
                        Copier
                      </button>
                      <button type="button" onClick={() => setConfirmDel(v)} className={btnDanger}>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Générer un lot de vouchers" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Type</label>
              <select
                value={vType}
                onChange={(e) => setVType(e.target.value as 'standard' | 'essai')}
                className={inputCls}
              >
                <option value="standard">Standard</option>
                <option value="essai">Essai (2 Go · 24h)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Quantité</label>
              <input
                type="number"
                min="1"
                max="25"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          {vType === 'standard' && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Forfait associé</label>
              <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls}>
                {state.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom} — {formatGo(p.volumeGo)} · {formatFcfa(p.prixFcfa)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Générer
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce voucher ?"
        message={`Le code ${confirmDel?.code || ''} sera définitivement supprimé.`}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({ ...prev, vouchers: prev.vouchers.filter((v) => v.id !== confirmDel.id) }),
            { op: 'Voucher supprimé', desc: confirmDel.code }
          );
          onNotify('Voucher supprimé.');
        }}
      />
    </div>
  );
}

/* =========================== CAMPAIGNS =========================== */

export function KjvpnCampaignsView({ state, onUpdate, onNotify }: SharedProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [nom, setNom] = useState('');
  const [volumeGo, setVolumeGo] = useState('2');
  const [dureeJours, setDureeJours] = useState('2');
  const [maxUses, setMaxUses] = useState('100');

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim()) return;
    const cmp: KjvpnCampaign = {
      id: uid('cmp'),
      nom: nom.trim(),
      volumeGo: Number(volumeGo) || 2,
      dureeJours: Number(dureeJours) || 1,
      maxUtilisations: Number(maxUses) || 50,
      utilisations: 0,
      actif: true,
      expiration: daysFromNow(14),
    };
    onUpdate(
      (prev) => ({ ...prev, campaigns: [cmp, ...prev.campaigns] }),
      { op: 'Campagne créée', desc: `${cmp.nom} (${formatGo(cmp.volumeGo)})` }
    );
    onNotify(`Campagne « ${cmp.nom} » lancée.`);
    setModalOpen(false);
    setNom('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          Campagnes publiques d’activation d’essai reliées à <span className="font-mono text-[#CBD5E1]">/api/public/essai/activer</span>.
        </p>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Nouvelle campagne
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Campagne</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Durée</th>
                <th className="py-3 px-4 text-right">Activations</th>
                <th className="py-3 px-4">Fin</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {state.campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{c.nom}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatGo(c.volumeGo)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {c.dureeJours} j
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {c.utilisations} / {c.maxUtilisations}
                  </td>
                  <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                    {formatDateFr(c.expiration)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className={`text-xs font-medium ${c.actif ? 'text-[#10B981]' : 'text-[#94A3B8]'}`}>
                      {c.actif ? 'Active' : 'Terminée'}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(
                          (prev) => ({
                            ...prev,
                            campaigns: prev.campaigns.map((x) =>
                              x.id === c.id ? { ...x, actif: !x.actif } : x
                            ),
                          }),
                          { op: c.actif ? 'Campagne mise en pause' : 'Campagne réactivée', desc: c.nom }
                        )
                      }
                      className={btnGhost}
                    >
                      {c.actif ? 'Pause' : 'Activer'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Nouvelle campagne d’essai" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom</label>
            <input required value={nom} onChange={(e) => setNom(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Volume (Go)</label>
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={volumeGo}
                onChange={(e) => setVolumeGo(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Durée (j)</label>
              <input
                type="number"
                min="1"
                value={dureeJours}
                onChange={(e) => setDureeJours(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Limite</label>
              <input
                type="number"
                min="1"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Lancer la campagne
            </button>
          </div>
        </form>
      </KjvpnModal>
    </div>
  );
}

/* =========================== VPN SERVICES =========================== */

export function KjvpnServicesView({ state, role, onUpdate, onNotify }: SharedProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [nom, setNom] = useState('');
  const [categorie, setCategorie] = useState('Général');
  const [domaine, setDomaine] = useState('eu1.kjfbtech.xyz');
  const [port, setPort] = useState('443');
  const [protocole, setProtocole] = useState<ServerProtocol>('tcp');

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim() || !domaine.trim()) return;
    const svc: KjvpnService = {
      id: uid('svc'),
      nom: nom.trim(),
      categorie: categorie.trim() || 'Général',
      domaine: domaine.trim(),
      port: Number(port) || 443,
      protocole,
      actif: true,
    };
    onUpdate(
      (prev) => ({ ...prev, services: [svc, ...prev.services] }),
      { op: 'Service VPN créé', desc: svc.nom }
    );
    onNotify(`Service « ${svc.nom} » ajouté.`);
    setModalOpen(false);
    setNom('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          Profils de services VPN exposés aux revendeurs et à l’application Android.
        </p>
        {role === 'admin' && (
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
            <Plus className="w-3.5 h-3.5" />
            Ajouter un service
          </button>
        )}
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Service</th>
                <th className="py-3 px-4">Catégorie</th>
                <th className="py-3 px-4">Hôte</th>
                <th className="py-3 px-4 text-right">Port</th>
                <th className="py-3 px-4">Transport</th>
                <th className="py-3 px-5 text-right">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {state.services.map((s) => (
                <tr key={s.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{s.nom}</td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{s.categorie}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                    {s.domaine}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                    {s.port}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] uppercase whitespace-nowrap">
                    {s.protocole}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    {role === 'admin' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate((prev) => ({
                            ...prev,
                            services: prev.services.map((x) =>
                              x.id === s.id ? { ...x, actif: !x.actif } : x
                            ),
                          }))
                        }
                        className={`text-xs font-medium ${
                          s.actif ? 'text-[#10B981]' : 'text-[#94A3B8]'
                        }`}
                      >
                        {s.actif ? 'Actif' : 'Inactif'}
                      </button>
                    ) : (
                      <span
                        className={`text-xs font-medium ${
                          s.actif ? 'text-[#10B981]' : 'text-[#94A3B8]'
                        }`}
                      >
                        {s.actif ? 'Disponible' : 'Indisponible'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal open={modalOpen} title="Nouveau service VPN" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom du service</label>
            <input required value={nom} onChange={(e) => setNom(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Catégorie</label>
              <input value={categorie} onChange={(e) => setCategorie(e.target.value)} className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Transport</label>
              <select
                value={protocole}
                onChange={(e) => setProtocole(e.target.value as ServerProtocol)}
                className={inputCls}
              >
                <option value="tcp">VLESS TCP</option>
                <option value="ws">VLESS WebSocket</option>
                <option value="grpc">VLESS gRPC</option>
                <option value="udp">UDP (ZiVPN)</option>
                <option value="payload">Custom Payload</option>
                <option value="ssh">Custom SSH</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Domaine</label>
              <input required value={domaine} onChange={(e) => setDomaine(e.target.value)} className={`${inputCls} font-mono`} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
              <input type="number" value={port} onChange={(e) => setPort(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Ajouter
            </button>
          </div>
        </form>
      </KjvpnModal>
    </div>
  );
}

/* =========================== SUPPORT =========================== */

export function KjvpnSupportView({ state, role, onUpdate, onNotify }: SharedProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [sujet, setSujet] = useState('');
  const [cat, setCat] = useState<KjvpnTicket['categorie']>('reabonnement');
  const [msgInit, setMsgInit] = useState('');

  const scopedTickets = useMemo(
    () =>
      role === 'reseller'
        ? state.tickets.filter((t) => t.resellerId === state.activeResellerId)
        : state.tickets,
    [state.tickets, state.activeResellerId, role]
  );

  const activeTicket = scopedTickets.find((t) => t.id === selectedId) || scopedTickets[0] || null;

  const handleSendReply = (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !reply.trim()) return;
    onUpdate((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === activeTicket.id
          ? {
              ...t,
              updatedAt: new Date().toISOString(),
              nonLuAdmin: role === 'reseller',
              nonLuReseller: role === 'admin',
              messages: [
                ...t.messages,
                {
                  id: uid('msg'),
                  auteur: role,
                  texte: reply.trim(),
                  date: new Date().toISOString(),
                },
              ],
            }
          : t
      ),
    }));
    setReply('');
    onNotify('Réponse envoyée.');
  };

  const handleNewTicket = (e: FormEvent) => {
    e.preventDefault();
    if (!sujet.trim() || !msgInit.trim()) return;
    const reseller =
      state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0];
    const tkt: KjvpnTicket = {
      id: uid('tkt'),
      sujet: sujet.trim(),
      categorie: cat,
      resellerId: reseller?.id || 'res_1',
      resellerNom: reseller?.nom || 'Revendeur',
      statut: 'ouvert',
      nonLuAdmin: true,
      nonLuReseller: false,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: uid('msg'),
          auteur: 'reseller',
          texte: msgInit.trim(),
          date: new Date().toISOString(),
        },
      ],
    };
    onUpdate(
      (prev) => ({ ...prev, tickets: [tkt, ...prev.tickets] }),
      { op: 'Ticket support', desc: tkt.sujet }
    );
    setSelectedId(tkt.id);
    setNewOpen(false);
    setSujet('');
    setMsgInit('');
    onNotify('Demande envoyée au support.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="lg:col-span-5 rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[#1E293B] flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Tickets ({scopedTickets.length})</h2>
          {role === 'reseller' && (
            <button type="button" onClick={() => setNewOpen(true)} className={btnPrimary}>
              <Plus className="w-3.5 h-3.5" />
              Ouvrir
            </button>
          )}
        </div>

        <div className="divide-y divide-[#1E293B]">
          {scopedTickets.map((t) => {
            const selected = activeTicket?.id === t.id;
            const unread = role === 'admin' ? t.nonLuAdmin : t.nonLuReseller;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedId(t.id);
                  if (unread) {
                    onUpdate((prev) => ({
                      ...prev,
                      tickets: prev.tickets.map((x) =>
                        x.id === t.id
                          ? {
                              ...x,
                              nonLuAdmin: role === 'admin' ? false : x.nonLuAdmin,
                              nonLuReseller: role === 'reseller' ? false : x.nonLuReseller,
                            }
                          : x
                      ),
                    }));
                  }
                }}
                className={`w-full text-left px-5 py-4 transition-colors ${
                  selected ? 'bg-[#171F2B]' : 'hover:bg-[#151C26]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-sm font-medium text-[#F1F5F9] truncate">{t.sujet}</span>
                  {unread && (
                    <span className="text-[11px] font-semibold text-[#10B981] shrink-0">Nouveau</span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <span>{t.resellerNom}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{t.categorie}</span>
                  <span aria-hidden="true">·</span>
                  <span className={t.statut === 'ouvert' ? 'text-[#D97706]' : 'text-[#10B981]'}>
                    {t.statut === 'ouvert' ? 'Ouvert' : 'Résolu'}
                  </span>
                </div>
              </button>
            );
          })}
          {scopedTickets.length === 0 && (
            <p className="p-6 text-sm text-[#94A3B8] text-center">Aucun ticket pour le moment.</p>
          )}
        </div>
      </section>

      <section className="lg:col-span-7 rounded-2xl bg-[#121821] border border-[#1E293B] flex flex-col min-h-[380px]">
        {activeTicket ? (
          <>
            <div className="px-5 py-4 border-b border-[#1E293B] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">{activeTicket.sujet}</h3>
                <p className="text-xs text-[#94A3B8]">
                  {activeTicket.resellerNom} · mis à jour le {formatDateFr(activeTicket.updatedAt)}
                </p>
              </div>
              {role === 'admin' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate((prev) => ({
                      ...prev,
                      tickets: prev.tickets.map((t) =>
                        t.id === activeTicket.id
                          ? { ...t, statut: t.statut === 'ouvert' ? 'resolu' : 'ouvert' }
                          : t
                      ),
                    }))
                  }
                  className={btnGhost}
                >
                  {activeTicket.statut === 'ouvert' ? 'Marquer résolu' : 'Rouvrir'}
                </button>
              )}
            </div>

            <div className="flex-1 p-5 space-y-3 overflow-y-auto">
              {activeTicket.messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-xl border text-sm max-w-[85%] ${
                    m.auteur === role
                      ? 'ml-auto bg-[#10B981]/10 border-[#10B981]/30 text-[#F1F5F9]'
                      : 'bg-[#0D1219] border-[#1E293B] text-[#CBD5E1]'
                  }`}
                >
                  <div className="text-[11px] text-[#94A3B8] mb-1">
                    {m.auteur === 'admin' ? 'Super Admin' : activeTicket.resellerNom} ·{' '}
                    {formatDateFr(m.date)}
                  </div>
                  <p className="leading-relaxed">{m.texte}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendReply} className="p-4 border-t border-[#1E293B] flex gap-2">
              <input
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Écrire une réponse…"
                className={inputCls}
              />
              <button type="submit" className={btnPrimary}>
                <Send className="w-3.5 h-3.5" />
                Envoyer
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6 text-sm text-[#94A3B8]">
            Sélectionnez un ticket pour consulter l’échange.
          </div>
        )}
      </section>

      <KjvpnModal open={newOpen} title="Contacter le support" onClose={() => setNewOpen(false)}>
        <form onSubmit={handleNewTicket} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Sujet</label>
            <input required value={sujet} onChange={(e) => setSujet(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Catégorie</label>
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value as KjvpnTicket['categorie'])}
              className={inputCls}
            >
              <option value="reabonnement">Réabonnement</option>
              <option value="technique">Technique</option>
              <option value="facturation">Facturation</option>
              <option value="autre">Autre</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Message</label>
            <textarea
              required
              rows={4}
              value={msgInit}
              onChange={(e) => setMsgInit(e.target.value)}
              className={`${inputCls} py-2.5`}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Envoyer
            </button>
          </div>
        </form>
      </KjvpnModal>
    </div>
  );
}

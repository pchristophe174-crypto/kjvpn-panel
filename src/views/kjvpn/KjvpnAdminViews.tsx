import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type {
  KjvpnClient,
  KjvpnDevice,
  KjvpnPlan,
  KjvpnRole,
  KjvpnServer,
  KjvpnState,
  KjvpnSubscription,
  ServerKind,
  ServerProtocol,
  ServerSecurity,
} from '../../types/kjvpn';
import {
  daysFromNow,
  formatDateFr,
  formatFcfa,
  formatGo,
  getSubscriptionStatus,
  parseVlessDomainCheck,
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

interface SharedViewProps {
  state: KjvpnState;
  role: KjvpnRole;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState, log?: { op: string; desc: string }) => void;
  onNotify: (msg: string) => void;
}

/* =========================== CLIENTS =========================== */

export function KjvpnClientsView({ state, role, onUpdate, onNotify }: SharedViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'actif' | 'suspendu'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KjvpnClient | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnClient | null>(null);

  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [statut, setStatut] = useState<'actif' | 'suspendu'>('actif');

  const scopedClients = useMemo(() => {
    const base =
      role === 'reseller'
        ? state.clients.filter((c) => c.resellerId === state.activeResellerId)
        : state.clients;
    return base.filter((c) => {
      if (filter !== 'all' && c.statut !== filter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return c.nom.toLowerCase().includes(q) || c.telephone.toLowerCase().includes(q);
    });
  }, [state.clients, state.activeResellerId, role, search, filter]);

  const openCreate = () => {
    setEditing(null);
    setNom('');
    setTelephone('');
    setStatut('actif');
    setModalOpen(true);
  };

  const openEdit = (c: KjvpnClient) => {
    setEditing(c);
    setNom(c.nom);
    setTelephone(c.telephone);
    setStatut(c.statut);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim()) return;
    if (editing) {
      onUpdate(
        (prev) => ({
          ...prev,
          clients: prev.clients.map((c) =>
            c.id === editing.id ? { ...c, nom: nom.trim(), telephone: telephone.trim(), statut } : c
          ),
        }),
        { op: 'Client modifié', desc: `Mise à jour du compte ${nom.trim()}` }
      );
      onNotify(`Client « ${nom.trim()} » mis à jour.`);
    } else {
      const created: KjvpnClient = {
        id: uid('cli'),
        nom: nom.trim(),
        telephone: telephone.trim(),
        statut,
        resellerId: role === 'reseller' ? state.activeResellerId : null,
        createdAt: new Date().toISOString(),
      };
      onUpdate(
        (prev) => ({ ...prev, clients: [created, ...prev.clients] }),
        { op: 'Client créé', desc: `Nouveau client ajouté : ${created.nom}` }
      );
      onNotify(`Client « ${created.nom} » créé.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un nom ou téléphone…"
            className={`${inputCls} pl-9`}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121821] border border-[#1E293B]">
            {(['all', 'actif', 'suspendu'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  filter === tab
                    ? 'bg-[#1E293B] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tab === 'all' ? 'Tous' : tab === 'actif' ? 'Actifs' : 'Suspendus'}
              </button>
            ))}
          </div>

          <button type="button" onClick={openCreate} className={btnPrimary}>
            <Plus className="w-3.5 h-3.5" />
            Ajouter un client
          </button>
        </div>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Client</th>
                <th className="py-3 px-4">Téléphone</th>
                {role === 'admin' && <th className="py-3 px-4">Revendeur</th>}
                <th className="py-3 px-4">Créé le</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {scopedClients.map((c) => {
                const reseller = state.resellers.find((r) => r.id === c.resellerId);
                return (
                  <tr key={c.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{c.nom}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                      {c.telephone || '—'}
                    </td>
                    {role === 'admin' && (
                      <td className="py-3 px-4 text-[#94A3B8] whitespace-nowrap">
                        {reseller?.nom || 'Direct'}
                      </td>
                    )}
                    <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatDateFr(c.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          c.statut === 'actif' ? 'text-[#10B981]' : 'text-[#D97706]'
                        }`}
                      >
                        {c.statut === 'actif' ? 'Actif' : 'Suspendu'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => openEdit(c)} className={btnGhost}>
                          <Pencil className="w-3 h-3" />
                          Modifier
                        </button>
                        <button type="button" onClick={() => setConfirmDel(c)} className={btnDanger}>
                          <Trash2 className="w-3 h-3" />
                          Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {scopedClients.length === 0 && (
                <tr>
                  <td colSpan={role === 'admin' ? 6 : 5} className="py-10 px-6 text-center text-sm text-[#94A3B8]">
                    Aucun client ne correspond à vos critères.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal
        open={modalOpen}
        title={editing ? 'Modifier le client' : 'Nouveau client'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom complet</label>
            <input
              required
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder="Ex : Amadou Diallo"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Téléphone</label>
            <input
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              placeholder="+223 70 00 00 00"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Statut</label>
            <select
              value={statut}
              onChange={(e) => setStatut(e.target.value as 'actif' | 'suspendu')}
              className={inputCls}
            >
              <option value="actif">Actif</option>
              <option value="suspendu">Suspendu</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Enregistrer' : 'Créer le client'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce client ?"
        message={`Le compte « ${confirmDel?.nom || ''} » ainsi que ses abonnements associés seront retirés.`}
        confirmLabel="Supprimer"
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({
              ...prev,
              clients: prev.clients.filter((c) => c.id !== confirmDel.id),
              subscriptions: prev.subscriptions.filter((s) => s.clientId !== confirmDel.id),
              devices: prev.devices.filter((d) => d.clientId !== confirmDel.id),
            }),
            { op: 'Client supprimé', desc: `Suppression de ${confirmDel.nom}` }
          );
          onNotify(`Client « ${confirmDel.nom} » supprimé.`);
        }}
      />
    </div>
  );
}

/* =========================== PLANS (FORFAITS) =========================== */

export function KjvpnPlansView({ state, onUpdate, onNotify }: SharedViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KjvpnPlan | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnPlan | null>(null);

  const [nom, setNom] = useState('');
  const [volumeGo, setVolumeGo] = useState('30');
  const [dureeJours, setDureeJours] = useState('30');
  const [prixFcfa, setPrixFcfa] = useState('3500');

  const openCreate = () => {
    setEditing(null);
    setNom('');
    setVolumeGo('30');
    setDureeJours('30');
    setPrixFcfa('3500');
    setModalOpen(true);
  };

  const openEdit = (p: KjvpnPlan) => {
    setEditing(p);
    setNom(p.nom);
    setVolumeGo(String(p.volumeGo));
    setDureeJours(String(p.dureeJours));
    setPrixFcfa(String(p.prixFcfa));
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const vol = Number(volumeGo);
    const dur = Number(dureeJours);
    const prix = Number(prixFcfa);
    if (!nom.trim() || vol <= 0 || dur <= 0 || prix < 0) return;

    if (editing) {
      onUpdate(
        (prev) => ({
          ...prev,
          plans: prev.plans.map((p) =>
            p.id === editing.id
              ? { ...p, nom: nom.trim(), volumeGo: vol, dureeJours: dur, prixFcfa: prix }
              : p
          ),
        }),
        { op: 'Forfait modifié', desc: `${nom.trim()} (${formatGo(vol)} · ${dur} j)` }
      );
      onNotify(`Forfait « ${nom.trim()} » mis à jour.`);
    } else {
      const created: KjvpnPlan = {
        id: uid('plan'),
        nom: nom.trim(),
        volumeGo: vol,
        dureeJours: dur,
        prixFcfa: prix,
      };
      onUpdate(
        (prev) => ({ ...prev, plans: [...prev.plans, created] }),
        { op: 'Forfait créé', desc: `${created.nom} (${formatGo(vol)} · ${formatFcfa(prix)})` }
      );
      onNotify(`Forfait « ${created.nom} » ajouté.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          {state.plans.length} forfait(s) disponibles pour l’attribution et les vouchers.
        </p>
        <button type="button" onClick={openCreate} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Nouveau forfait
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Forfait</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Validité</th>
                <th className="py-3 px-4 text-right">Prix</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {state.plans.map((p) => (
                <tr key={p.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{p.nom}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatGo(p.volumeGo)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {p.dureeJours} jours
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#10B981] whitespace-nowrap">
                    {formatFcfa(p.prixFcfa)}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(p)} className={btnGhost}>
                        <Pencil className="w-3 h-3" />
                        Modifier
                      </button>
                      <button type="button" onClick={() => setConfirmDel(p)} className={btnDanger}>
                        <Trash2 className="w-3 h-3" />
                        Supprimer
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal
        open={modalOpen}
        title={editing ? 'Modifier le forfait' : 'Créer un forfait'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom du forfait</label>
            <input
              required
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder="Pack Mensuel 30 Go"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Volume (Go)</label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                required
                value={volumeGo}
                onChange={(e) => setVolumeGo(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Durée (jours)</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={dureeJours}
                onChange={(e) => setDureeJours(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Prix (FCFA)</label>
              <input
                type="number"
                min="0"
                step="100"
                required
                value={prixFcfa}
                onChange={(e) => setPrixFcfa(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce forfait ?"
        message={`Le forfait « ${confirmDel?.nom || ''} » ne sera plus proposé lors des prochaines attributions.`}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({ ...prev, plans: prev.plans.filter((p) => p.id !== confirmDel.id) }),
            { op: 'Forfait supprimé', desc: confirmDel.nom }
          );
          onNotify('Forfait supprimé.');
        }}
      />
    </div>
  );
}

/* =========================== SUBSCRIPTIONS =========================== */

export function KjvpnSubscriptionsView({ state, role, onUpdate, onNotify }: SharedViewProps) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [editing, setEditing] = useState<KjvpnSubscription | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnSubscription | null>(null);

  const [clientId, setClientId] = useState('');
  const [planId, setPlanId] = useState('');
  const [goMode, setGoMode] = useState<'add' | 'sub' | 'cut'>('add');
  const [addGo, setAddGo] = useState('0');
  const [daysMode, setDaysMode] = useState<'add' | 'sub'>('add');
  const [addDays, setAddDays] = useState('0');
  const [editStatus, setEditStatus] = useState<'actif' | 'suspendu'>('actif');

  const scopedSubs = useMemo(
    () =>
      role === 'reseller'
        ? state.subscriptions.filter((s) => s.resellerId === state.activeResellerId)
        : state.subscriptions,
    [state.subscriptions, state.activeResellerId, role]
  );

  const assignableClients = useMemo(
    () =>
      (role === 'reseller'
        ? state.clients.filter((c) => c.resellerId === state.activeResellerId)
        : state.clients
      ).filter((c) => c.statut === 'actif'),
    [state.clients, state.activeResellerId, role]
  );

  const handleAssign = (e: FormEvent) => {
    e.preventDefault();
    const client = state.clients.find((c) => c.id === clientId);
    const plan = state.plans.find((p) => p.id === planId);
    if (!client || !plan) return;

    onUpdate(
      (prev) => {
        const existing = prev.subscriptions.find((s) => s.clientId === client.id);
        if (existing) {
          const baseExp = Math.max(Date.now(), new Date(existing.expiration).getTime());
          return {
            ...prev,
            subscriptions: prev.subscriptions.map((s) =>
              s.id === existing.id
                ? {
                    ...s,
                    planId: plan.id,
                    planNom: plan.nom,
                    quotaInitialGo: s.quotaInitialGo + plan.volumeGo,
                    quotaRestantGo: Math.round((s.quotaRestantGo + plan.volumeGo) * 1000) / 1000,
                    expiration: new Date(baseExp + plan.dureeJours * 86400000).toISOString(),
                    statut: 'actif',
                  }
                : s
            ),
          };
        }
        const sub: KjvpnSubscription = {
          id: uid('sub'),
          clientId: client.id,
          planId: plan.id,
          planNom: plan.nom,
          quotaInitialGo: plan.volumeGo,
          quotaRestantGo: plan.volumeGo,
          expiration: daysFromNow(plan.dureeJours),
          statut: 'actif',
          resellerId: client.resellerId || null,
        };
        return { ...prev, subscriptions: [sub, ...prev.subscriptions] };
      },
      {
        op: 'Forfait attribué',
        desc: `${plan.nom} (${formatGo(plan.volumeGo)}) → ${client.nom}`,
      }
    );
    onNotify(`Forfait « ${plan.nom} » attribué à ${client.nom}.`);
    setAssignOpen(false);
    setClientId('');
    setPlanId('');
  };

  const handleEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const rawGo = Math.max(0, Number(addGo) || 0);
    const deltaGo = goMode === 'sub' ? -rawGo : rawGo;
    const rawDays = Math.max(0, Number(addDays) || 0);
    const deltaDays = daysMode === 'sub' ? -rawDays : rawDays;

    const historyParts: string[] = [];
    if (goMode === 'cut') {
      historyParts.push('Quota coupé (0 Go)');
    } else if (deltaGo > 0) {
      historyParts.push(`+${formatGo(deltaGo)}`);
    } else if (deltaGo < 0) {
      historyParts.push(`−${formatGo(Math.abs(deltaGo))}`);
    }
    if (deltaDays > 0) historyParts.push(`+${deltaDays} j`);
    if (deltaDays < 0) historyParts.push(`−${Math.abs(deltaDays)} j`);
    historyParts.push(`statut ${editStatus}`);

    onUpdate(
      (prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) => {
          if (s.id !== editing.id) return s;
          const baseExp = Math.max(Date.now(), new Date(s.expiration).getTime());
          const nextExpMs =
            deltaDays !== 0 ? Math.max(Date.now() - 1000, (deltaDays > 0 ? baseExp : new Date(s.expiration).getTime()) + deltaDays * 86400000) : new Date(s.expiration).getTime();

          if (goMode === 'cut') {
            return {
              ...s,
              illimite: false,
              quotaRestantGo: 0,
              expiration: deltaDays !== 0 ? new Date(nextExpMs).toISOString() : s.expiration,
              statut: editStatus,
            };
          }

          return {
            ...s,
            quotaRestantGo: s.illimite
              ? s.quotaRestantGo
              : Math.max(0, Math.round((s.quotaRestantGo + deltaGo) * 1000) / 1000),
            quotaInitialGo:
              !s.illimite && deltaGo > 0
                ? Math.round((s.quotaInitialGo + deltaGo) * 1000) / 1000
                : s.quotaInitialGo,
            expiration: deltaDays !== 0 ? new Date(nextExpMs).toISOString() : s.expiration,
            statut: editStatus,
          };
        }),
      }),
      {
        op: goMode === 'cut' ? 'Quota coupé' : 'Abonnement ajusté',
        desc: historyParts.join(' · '),
      }
    );
    onNotify(goMode === 'cut' ? 'Quota coupé à 0 Go.' : 'Abonnement mis à jour.');
    setEditing(null);
  };

  const previewNextGo = useMemo(() => {
    if (!editing) return 0;
    if (goMode === 'cut') return 0;
    if (editing.illimite) return null;
    const rawGo = Math.max(0, Number(addGo) || 0);
    const delta = goMode === 'sub' ? -rawGo : rawGo;
    return Math.max(0, Math.round((editing.quotaRestantGo + delta) * 1000) / 1000);
  }, [editing, goMode, addGo]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          Cumul automatique des Go et des jours lors d’une recharge.
        </p>
        {role === 'admin' && (
          <button
            type="button"
            onClick={() => setAssignOpen(true)}
            className={btnPrimary}
          >
            <Plus className="w-3.5 h-3.5" />
            Attribuer / Recharger
          </button>
        )}
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Client</th>
                <th className="py-3 px-4">Forfait</th>
                <th className="py-3 px-4">Service / Protocole</th>
                <th className="py-3 px-4 text-right">Quota restant</th>
                <th className="py-3 px-4">Expiration</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {scopedSubs.map((s) => {
                const client = state.clients.find((c) => c.id === s.clientId);
                const st = getSubscriptionStatus(s, client?.statut);
                return (
                  <tr key={s.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">
                      {client?.nom || '—'}
                    </td>
                    <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{s.planNom}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {s.serviceNom || s.protocole ? (
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-[#E2E8F0]">
                            {s.serviceNom || 'Standard'}
                          </span>
                          <span className="text-[10px] font-mono uppercase text-[#10B981]">
                            {s.protocole === 'udp'
                              ? 'UDP · ZiVPN'
                              : `${(s.protocole || 'vless').toUpperCase()} · KJVPN`}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[#64748B]">Tous services</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {s.illimite ? (
                        <span className="text-[#10B981] font-semibold">Illimité</span>
                      ) : (
                        <span className="text-[#CBD5E1]">{formatGo(s.quotaRestantGo)}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatDateFr(s.expiration)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          st === 'Actif'
                            ? 'text-[#10B981]'
                            : st === 'Suspendu' || st === 'Client suspendu'
                            ? 'text-[#D97706]'
                            : 'text-[#DC2626]'
                        }`}
                      >
                        {st}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(s);
                            setGoMode('add');
                            setAddGo('0');
                            setDaysMode('add');
                            setAddDays('0');
                            setEditStatus(s.statut);
                          }}
                          className={btnGhost}
                        >
                          <Pencil className="w-3 h-3" />
                          Ajuster
                        </button>
                        {role === 'admin' && (
                          <button type="button" onClick={() => setConfirmDel(s)} className={btnDanger}>
                            <Trash2 className="w-3 h-3" />
                            Supprimer
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal
        open={assignOpen}
        title="Attribuer ou recharger un forfait"
        onClose={() => setAssignOpen(false)}
      >
        <form onSubmit={handleAssign} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Client actif</label>
            <select
              required
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className={inputCls}
            >
              <option value="">Sélectionner un client…</option>
              {assignableClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Forfait</label>
            <select
              required
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className={inputCls}
            >
              <option value="">Sélectionner un forfait…</option>
              {state.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nom} — {formatGo(p.volumeGo)} · {p.dureeJours} j · {formatFcfa(p.prixFcfa)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Valider l’attribution
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(editing)}
        title="Ajuster l’abonnement"
        subtitle={
          editing
            ? `Actuel : ${editing.illimite ? 'Illimité' : formatGo(editing.quotaRestantGo)} · expire le ${formatDateFr(editing.expiration)}`
            : ''
        }
        onClose={() => setEditing(null)}
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-[#CBD5E1]">Action sur le quota (Go)</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0D1219] border border-[#1E293B]">
              {(
                [
                  { id: 'add', label: '+ Ajouter' },
                  { id: 'sub', label: '− Retrancher' },
                  { id: 'cut', label: 'Couper (0 Go)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setGoMode(opt.id);
                    if (opt.id === 'cut') {
                      setEditStatus('suspendu');
                    }
                  }}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors ${
                    goMode === opt.id
                      ? opt.id === 'cut'
                        ? 'bg-[#DC2626] text-white font-semibold'
                        : opt.id === 'sub'
                          ? 'bg-[#D97706] text-[#0B0F14] font-semibold'
                          : 'bg-[#10B981] text-[#04130E] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {goMode !== 'cut' ? (
              <div className="space-y-1.5">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={addGo}
                  onChange={(e) => setAddGo(e.target.value)}
                  disabled={Boolean(editing?.illimite)}
                  placeholder={editing?.illimite ? 'Forfait illimité' : 'Ex : 5'}
                  className={inputCls}
                />
                {editing?.illimite && (
                  <p className="text-[11px] text-[#94A3B8]">
                    Forfait illimité : utilisez <strong className="text-[#FCA5A5]">Couper (0 Go)</strong> si vous souhaitez arrêter l’accès immédiatement.
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#FCA5A5]">
                Le solde du client sera ramené à <strong>0 Go</strong>{editing?.illimite ? ' (forfait illimité désactivé)' : ''} et son statut passera à <strong>{editStatus}</strong>.
              </div>
            )}

            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0D1219] border border-[#1E293B] text-xs">
              <span className="text-[#94A3B8]">Nouveau solde prévu</span>
              <span className={`font-mono font-semibold tabular-nums ${previewNextGo === 0 ? 'text-[#FCA5A5]' : 'text-[#10B981]'}`}>
                {previewNextGo === null ? 'Illimité' : previewNextGo === 0 ? '0 Go (coupé)' : formatGo(previewNextGo)}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-[#CBD5E1]">Ajuster la validité (jours)</label>
            <div className="flex gap-2">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1219] border border-[#1E293B] shrink-0">
                <button
                  type="button"
                  onClick={() => setDaysMode('add')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    daysMode === 'add' ? 'bg-[#1E293B] text-[#10B981]' : 'text-[#94A3B8]'
                  }`}
                >
                  + Jours
                </button>
                <button
                  type="button"
                  onClick={() => setDaysMode('sub')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    daysMode === 'sub' ? 'bg-[#1E293B] text-[#F59E0B]' : 'text-[#94A3B8]'
                  }`}
                >
                  − Jours
                </button>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                value={addDays}
                onChange={(e) => setAddDays(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Statut</label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as 'actif' | 'suspendu')}
              className={inputCls}
            >
              <option value="actif">Actif</option>
              <option value="suspendu">Suspendu</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={goMode === 'cut' ? 'min-h-[38px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors cursor-pointer' : btnPrimary}>
              {goMode === 'cut' ? 'Couper le quota' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer cet abonnement ?"
        message="Le client sera conservé mais son abonnement actif sera supprimé."
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({
              ...prev,
              subscriptions: prev.subscriptions.filter((s) => s.id !== confirmDel.id),
            }),
            { op: 'Abonnement supprimé', desc: confirmDel.planNom }
          );
          onNotify('Abonnement supprimé.');
        }}
      />
    </div>
  );
}

/* =========================== DEVICES =========================== */

export function KjvpnDevicesView({ state, role, onUpdate, onNotify }: SharedViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<KjvpnDevice | null>(null);
  const [clientId, setClientId] = useState('');
  const [nom, setNom] = useState('');
  const [identifiant, setIdentifiant] = useState('');

  const scopedClients = useMemo(
    () =>
      role === 'reseller'
        ? state.clients.filter((c) => c.resellerId === state.activeResellerId)
        : state.clients,
    [state.clients, state.activeResellerId, role]
  );

  const devices = useMemo(() => {
    const allowedIds = new Set(scopedClients.map((c) => c.id));
    const q = search.trim().toLowerCase();
    return state.devices.filter((d) => {
      if (role === 'reseller' && !allowedIds.has(d.clientId)) return false;
      if (!q) return true;
      const owner = state.clients.find((c) => c.id === d.clientId)?.nom || '';
      return (
        d.nom.toLowerCase().includes(q) ||
        d.identifiant.toLowerCase().includes(q) ||
        owner.toLowerCase().includes(q)
      );
    });
  }, [state.devices, state.clients, scopedClients, role, search]);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!clientId || !nom.trim() || !identifiant.trim()) return;
    const created: KjvpnDevice = {
      id: uid('dev'),
      clientId,
      nom: nom.trim(),
      identifiant: identifiant.trim(),
      statut: 'autorise',
      createdAt: new Date().toISOString(),
    };
    onUpdate(
      (prev) => ({ ...prev, devices: [created, ...prev.devices] }),
      { op: 'Appareil ajouté', desc: `${created.nom} (${created.identifiant})` }
    );
    onNotify(`Appareil « ${created.nom} » enregistré.`);
    setModalOpen(false);
    setClientId('');
    setNom('');
    setIdentifiant('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un appareil, identifiant ou client…"
            className={`${inputCls} pl-9`}
          />
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Enregistrer un appareil
        </button>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Appareil</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Identifiant</th>
                <th className="py-3 px-4">Jeton</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {devices.map((d) => {
                const owner = state.clients.find((c) => c.id === d.clientId);
                return (
                  <tr key={d.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{d.nom}</td>
                    <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{owner?.nom || '—'}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#94A3B8] whitespace-nowrap">
                      {d.identifiant}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                      {d.jetonActivation || '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          d.statut === 'autorise' ? 'text-[#10B981]' : 'text-[#DC2626]'
                        }`}
                      >
                        {d.statut === 'autorise' ? 'Autorisé' : 'Bloqué'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdate(
                              (prev) => ({
                                ...prev,
                                devices: prev.devices.map((x) =>
                                  x.id === d.id
                                    ? {
                                        ...x,
                                        statut: x.statut === 'autorise' ? 'bloque' : 'autorise',
                                      }
                                    : x
                                ),
                              }),
                              {
                                op: d.statut === 'autorise' ? 'Appareil bloqué' : 'Appareil autorisé',
                                desc: d.nom,
                              }
                            )
                          }
                          className={btnGhost}
                        >
                          {d.statut === 'autorise' ? 'Bloquer' : 'Autoriser'}
                        </button>
                        <button type="button" onClick={() => setConfirmDel(d)} className={btnDanger}>
                          <Trash2 className="w-3 h-3" />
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

      <KjvpnModal open={modalOpen} title="Enregistrer un appareil" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Client</label>
            <select
              required
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className={inputCls}
            >
              <option value="">Sélectionner…</option>
              {scopedClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Nom de l’appareil</label>
            <input
              required
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder="Ex : Samsung Galaxy A15"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#CBD5E1]">Identifiant unique</label>
            <input
              required
              value={identifiant}
              onChange={(e) => setIdentifiant(e.target.value)}
              placeholder="Ex : AND-A15-48C2"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              Enregistrer
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer cet appareil ?"
        message={`L’appareil « ${confirmDel?.nom || ''} » sera retiré. Le client est conservé.`}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({ ...prev, devices: prev.devices.filter((d) => d.id !== confirmDel.id) }),
            { op: 'Appareil supprimé', desc: confirmDel.nom }
          );
          onNotify('Appareil supprimé.');
        }}
      />
    </div>
  );
}

/* =========================== SERVERS (MULTI-PROTOCOLE) =========================== */

function getServerKind(srv: KjvpnServer): ServerKind {
  if (srv.kind) return srv.kind;
  if (srv.protocole === 'udp') return 'udp';
  if (srv.protocole === 'payload') return 'payload';
  if (srv.protocole === 'ssh') return 'ssh';
  return 'vless';
}

const PROTOCOL_BADGE: Record<ServerKind, { label: string; cls: string }> = {
  vless: {
    label: 'VLESS',
    cls: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/25',
  },
  udp: {
    label: 'UDP (ZiVPN)',
    cls: 'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/25',
  },
  payload: {
    label: 'Custom Payload',
    cls: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25',
  },
  ssh: {
    label: 'Custom SSH',
    cls: 'text-[#C084FC] bg-[#C084FC]/10 border-[#C084FC]/25',
  },
};

const QUICK_PORTS = ['80', '443', '8080'];

export function KjvpnServersView({ state, onUpdate, onNotify }: SharedViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<KjvpnServer | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnServer | null>(null);
  const [filterKind, setFilterKind] = useState<'all' | ServerKind>('all');
  const [activeKind, setActiveKind] = useState<ServerKind>('vless');

  // Shared fields
  const [nom, setNom] = useState('');
  const [domaine, setDomaine] = useState('');
  const [port, setPort] = useState('443');
  const [securite, setSecurite] = useState<ServerSecurity>('reality');
  const [sni, setSni] = useState('www.cloudflare.com');

  // VLESS fields
  const [vlessMode, setVlessMode] = useState<'direct' | 'ws-proxy'>('direct');
  const [vlessInput, setVlessInput] = useState('');
  const [parseError, setParseError] = useState('');
  const [protocole, setProtocole] = useState<ServerProtocol>('tcp');
  const [hostHeader, setHostHeader] = useState('');
  const [path, setPath] = useState('/');
  const [proxyTargetWs, setProxyTargetWs] = useState('wss://kjvpn.kjfbtech.xyz:443/vless');
  const [proxyTargetHost, setProxyTargetHost] = useState('kjvpn.kjfbtech.xyz');
  const [proxyAllowedPath, setProxyAllowedPath] = useState('/vless');
  const [proxyAllowInsecureTls, setProxyAllowInsecureTls] = useState(true);

  // UDP (ZiVPN) fields
  const [udpPassword, setUdpPassword] = useState('');
  const [udpPortRange, setUdpPortRange] = useState('6000-19999');
  const [udpObfs, setUdpObfs] = useState('zivpn');

  // Custom Payload & Custom SSH fields
  const [customPayload, setCustomPayload] = useState('');
  const [sshUsername, setSshUsername] = useState('');
  const [sshPassword, setSshPassword] = useState('');
  const [formError, setFormError] = useState('');

  const defaultVpsHost = 'kjvpn.kjfbtech.xyz';

  const resetModal = () => {
    setEditingServer(null);
    setFormError('');
    setParseError('');
    setVlessMode('direct');
    setVlessInput('');
    setNom('');
    setDomaine('');
    setHostHeader('');
    setPath('/');
    setProxyTargetWs('wss://kjvpn.kjfbtech.xyz:443/vless');
    setProxyTargetHost('kjvpn.kjfbtech.xyz');
    setProxyAllowedPath('/vless');
    setProxyAllowInsecureTls(true);
    setUdpPassword('');
    setUdpPortRange('6000-19999');
    setUdpObfs('zivpn');
    setCustomPayload('');
    setSshUsername('');
    setSshPassword('');
  };

  const switchModalKind = (kind: ServerKind) => {
    setActiveKind(kind);
    setFormError('');
    setParseError('');
    if (kind === 'vless') {
      setPort('443');
      setProtocole('tcp');
      setSecurite('reality');
      setSni('www.cloudflare.com');
    } else if (kind === 'udp') {
      setPort('5667');
      setSecurite('tls');
      setSni('');
    } else if (kind === 'payload') {
      setPort('8080');
      setSecurite('none');
      setSni('');
    } else if (kind === 'ssh') {
      setPort('8080');
      setSecurite('none');
      setSni('');
    }
  };

  const openModal = () => {
    resetModal();
    setActiveKind(filterKind === 'all' ? 'vless' : filterKind);
    if (filterKind === 'udp') {
      setPort('5667');
      setSecurite('tls');
      setSni('');
    } else if (filterKind === 'payload' || filterKind === 'ssh') {
      setPort('8080');
      setSecurite('none');
      setSni('');
    } else {
      setPort('443');
      setProtocole('tcp');
      setSecurite('reality');
      setSni('www.cloudflare.com');
    }
    setModalOpen(true);
  };

  const openEditModal = (srv: KjvpnServer) => {
    resetModal();
    const kind = getServerKind(srv);
    setEditingServer(srv);
    setActiveKind(kind);
    setNom(srv.nom);
    setDomaine(srv.domaine);
    setPort(String(srv.port));
    setSecurite(srv.securite);
    setSni(srv.sni || '');
    if (kind === 'vless') {
      setVlessMode(srv.vlessMode === 'ws-proxy' ? 'ws-proxy' : 'direct');
      setProtocole(srv.protocole === 'ws' || srv.protocole === 'grpc' ? srv.protocole : 'tcp');
      setHostHeader(srv.hostHeader || '');
      setPath(srv.path || '/');
      setProxyTargetWs(srv.proxyTargetWs || 'wss://kjvpn.kjfbtech.xyz:443/vless');
      setProxyTargetHost(srv.proxyTargetHost || 'kjvpn.kjfbtech.xyz');
      setProxyAllowedPath(srv.proxyAllowedPath || '/vless');
      setProxyAllowInsecureTls(srv.proxyAllowInsecureTls ?? true);
    } else if (kind === 'udp') {
      setUdpPortRange(srv.udpPortRange || '');
      setUdpObfs(srv.udpObfs || 'zivpn');
    } else if (kind === 'payload') {
      setCustomPayload(srv.customPayload || '');
    } else {
      setSshUsername(srv.sshUsername || '');
      setCustomPayload(srv.customPayload || '');
    }
    setModalOpen(true);
  };

  const handleAnalyzeVless = () => {
    setParseError('');
    const parsed = parseVlessDomainCheck(vlessInput);
    if (parsed.error) {
      setParseError(parsed.error);
      return;
    }
    if (parsed.name) setNom(parsed.name);
    if (parsed.host) setDomaine(parsed.host);
    if (parsed.port) setPort(String(parsed.port));
    if (parsed.protocol) setProtocole(parsed.protocol);
    if (parsed.security) setSecurite(parsed.security);
    if (parsed.sni) setSni(parsed.sni);
    setHostHeader(parsed.hostHeader || '');
    setPath(parsed.path || '/');
    if (vlessMode === 'ws-proxy' && parsed.host) {
      const scheme = parsed.security === 'none' ? 'ws' : 'wss';
      const p = parsed.port || 443;
      const cleanPath = parsed.path ? (parsed.path.startsWith('/') ? parsed.path : `/${parsed.path}`) : '/vless';
      setProxyTargetWs(`${scheme}://${parsed.host}:${p}${cleanPath}`);
      setProxyTargetHost(parsed.hostHeader || parsed.sni || parsed.host);
      setProxyAllowedPath(cleanPath);
    }
    onNotify('Paramètres VLESS extraits (SNI et Host WS libres).');
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = nom.trim();
    const rawHost = domaine.trim();
    const cleanHost = activeKind === 'payload' ? rawHost || defaultVpsHost : rawHost;
    const parsedPort = Number(port);
    if (!cleanName) {
      setFormError('Le nom du nœud est obligatoire.');
      return;
    }
    if (activeKind !== 'payload' && !cleanHost) {
      setFormError('L’adresse (domaine ou IP) est obligatoire.');
      return;
    }
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setFormError('Le port doit être un entier compris entre 1 et 65535.');
      return;
    }

    const isEdit = Boolean(editingServer);
    const keepId = editingServer?.id || uid('srv');
    const keepCharge = editingServer?.chargePct ?? (activeKind === 'vless' ? 8 : 5);
    const keepOnline = editingServer?.enLigne ?? true;
    const keepExp = editingServer?.expiration || daysFromNow(90);

    let srv: KjvpnServer;

    if (activeKind === 'vless') {
      if (vlessMode === 'ws-proxy') {
        const cleanTargetWs = proxyTargetWs.trim();
        if (!cleanTargetWs.startsWith('ws://') && !cleanTargetWs.startsWith('wss://')) {
          setFormError('L’URL cible (TARGET_WS) doit commencer par wss:// ou ws://.');
          return;
        }
        const cleanAllowedPath = proxyAllowedPath.trim() || path.trim() || '/vless';
        const normalizedAllowedPath = cleanAllowedPath.startsWith('/')
          ? cleanAllowedPath
          : `/${cleanAllowedPath}`;
        const vlessTransport: ServerProtocol =
          protocole === 'ws' || protocole === 'grpc' || protocole === 'tcp' ? protocole : 'ws';
        srv = {
          id: keepId,
          nom: cleanName,
          domaine: cleanHost,
          port: parsedPort,
          kind: 'vless',
          vlessMode: 'ws-proxy',
          protocole: vlessTransport,
          securite,
          sni: sni.trim() || proxyTargetHost.trim() || cleanHost,
          hostHeader: hostHeader.trim() || proxyTargetHost.trim() || undefined,
          path: path.trim() || normalizedAllowedPath,
          proxyTargetWs: cleanTargetWs,
          proxyTargetHost: proxyTargetHost.trim() || hostHeader.trim() || sni.trim() || cleanHost,
          proxyAllowedPath: normalizedAllowedPath,
          proxyAllowInsecureTls,
          chargePct: keepCharge,
          enLigne: keepOnline,
          expiration: keepExp,
          typeLabel: 'VLESS Proxy WS',
        };
      } else {
        const vlessTransport: ServerProtocol =
          protocole === 'ws' || protocole === 'grpc' ? protocole : 'tcp';
        const labelMap: Record<'tcp' | 'ws' | 'grpc', string> = {
          tcp: securite === 'reality' ? 'VLESS Reality' : 'VLESS TCP',
          ws: 'VLESS WebSocket',
          grpc: 'VLESS gRPC',
        };
        srv = {
          id: keepId,
          nom: cleanName,
          domaine: cleanHost,
          port: parsedPort,
          kind: 'vless',
          vlessMode: 'direct',
          protocole: vlessTransport,
          securite,
          sni: sni.trim() || cleanHost,
          hostHeader: vlessTransport === 'ws' ? hostHeader.trim() || undefined : undefined,
          path: vlessTransport === 'ws' ? path.trim() || '/' : undefined,
          chargePct: keepCharge,
          enLigne: keepOnline,
          expiration: keepExp,
          typeLabel: labelMap[vlessTransport],
        };
      }
    } else if (activeKind === 'udp') {
      const nextPwd = udpPassword.trim();
      if (!isEdit && nextPwd.length < 4) {
        setFormError('Le mot de passe UDP (ZiVPN) doit contenir au moins 4 caractères.');
        return;
      }
      if (isEdit && nextPwd.length > 0 && nextPwd.length < 4) {
        setFormError('Le nouveau mot de passe UDP doit contenir au moins 4 caractères.');
        return;
      }
      srv = {
        id: keepId,
        nom: cleanName,
        domaine: cleanHost,
        port: parsedPort,
        kind: 'udp',
        protocole: 'udp',
        securite: 'tls',
        sni: '',
        udpPortRange: udpPortRange.trim() || undefined,
        udpObfs: udpObfs.trim() || 'zivpn',
        hasPassword: nextPwd.length >= 4 ? true : Boolean(editingServer?.hasPassword),
        chargePct: keepCharge,
        enLigne: keepOnline,
        expiration: keepExp,
        typeLabel: 'UDP (ZiVPN)',
      };
    } else if (activeKind === 'payload') {
      if (!customPayload.trim()) {
        setFormError('Renseignez le payload personnalisé avant d’enregistrer.');
        return;
      }
      srv = {
        id: keepId,
        nom: cleanName,
        domaine: cleanHost,
        port: parsedPort,
        kind: 'payload',
        protocole: 'payload',
        securite: securite === 'none' ? 'none' : 'tls',
        sni: sni.trim(),
        customPayload: customPayload.trim().slice(0, 4000),
        chargePct: keepCharge,
        enLigne: keepOnline,
        expiration: keepExp,
        typeLabel: 'Custom Payload',
      };
    } else {
      if (!sshUsername.trim()) {
        setFormError('Le nom d’utilisateur SSH est obligatoire.');
        return;
      }
      const nextPwd = sshPassword.trim();
      if (!isEdit && nextPwd.length < 4) {
        setFormError('Le mot de passe SSH doit contenir au moins 4 caractères.');
        return;
      }
      if (isEdit && nextPwd.length > 0 && nextPwd.length < 4) {
        setFormError('Le nouveau mot de passe SSH doit contenir au moins 4 caractères.');
        return;
      }
      srv = {
        id: keepId,
        nom: cleanName,
        domaine: cleanHost,
        port: parsedPort,
        kind: 'ssh',
        protocole: 'ssh',
        securite: securite === 'none' ? 'none' : 'tls',
        sni: sni.trim(),
        sshUsername: sshUsername.trim().slice(0, 80),
        hasPassword: nextPwd.length >= 4 ? true : Boolean(editingServer?.hasPassword),
        customPayload: customPayload.trim() ? customPayload.trim().slice(0, 2000) : undefined,
        chargePct: keepCharge,
        enLigne: keepOnline,
        expiration: keepExp,
        typeLabel: 'Custom SSH',
      };
    }

    onUpdate(
      (prev) => ({
        ...prev,
        servers: isEdit
          ? prev.servers.map((s) => (s.id === srv.id ? srv : s))
          : [srv, ...prev.servers],
      }),
      {
        op: isEdit ? 'Serveur modifié' : 'Serveur ajouté',
        desc: `${srv.nom} (${srv.domaine} · ${srv.typeLabel})`,
      }
    );
    onNotify(
      isEdit
        ? `Serveur « ${srv.nom} » mis à jour.`
        : `Serveur « ${srv.nom} » (${srv.typeLabel}) ajouté.`
    );
    setModalOpen(false);
    resetModal();
  };

  const counts = useMemo(() => {
    const map = { all: state.servers.length, vless: 0, udp: 0, payload: 0, ssh: 0 };
    for (const s of state.servers) {
      map[getServerKind(s)] += 1;
    }
    return map;
  }, [state.servers]);

  const filteredServers = useMemo(() => {
    if (filterKind === 'all') return state.servers;
    return state.servers.filter((s) => getServerKind(s) === filterKind);
  }, [state.servers, filterKind]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-[#94A3B8]">
          Gérez vos nœuds <span className="text-[#CBD5E1]">VLESS</span>,{' '}
          <span className="text-[#CBD5E1]">UDP (ZiVPN)</span>,{' '}
          <span className="text-[#CBD5E1]">Custom Payload</span> et{' '}
          <span className="text-[#CBD5E1]">Custom SSH</span> · SNI et Host WS libres.
        </p>
        <button type="button" onClick={openModal} className={btnPrimary}>
          <Plus className="w-3.5 h-3.5" />
          Ajouter un serveur
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'all', label: 'Tous', count: counts.all },
            { key: 'vless', label: 'VLESS', count: counts.vless },
            { key: 'udp', label: 'UDP (ZiVPN)', count: counts.udp },
            { key: 'payload', label: 'Custom Payload', count: counts.payload },
            { key: 'ssh', label: 'Custom SSH', count: counts.ssh },
          ] as const
        ).map((tab) => {
          const active = filterKind === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterKind(tab.key)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                  : 'bg-[#121821] border-[#1E293B] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-[#334155]'
              }`}
            >
              {tab.label}
              <span className="font-mono tabular-nums text-[11px] opacity-80">{tab.count}</span>
            </button>
          );
        })}
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Nœud</th>
                <th className="py-3 px-4">Protocole</th>
                <th className="py-3 px-4">Hôte / IP</th>
                <th className="py-3 px-4">Détails</th>
                <th className="py-3 px-4 text-right">Port</th>
                <th className="py-3 px-4 text-right">Charge</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {filteredServers.map((srv) => {
                const kind = getServerKind(srv);
                const badge = PROTOCOL_BADGE[kind];
                return (
                  <tr key={srv.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">
                      {srv.nom}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${badge.cls}`}
                      >
                        {kind === 'vless' ? srv.typeLabel : badge.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                      {srv.domaine}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#94A3B8]">
                      {kind === 'vless' && (
                        srv.vlessMode === 'ws-proxy' ? (
                          <div className="font-mono whitespace-nowrap space-y-0.5">
                            <span className="text-[#CBD5E1]">
                              Cible : {srv.proxyTargetWs || '—'}
                            </span>
                            <span className="block text-[11px] text-[#64748B]">
                              Chemin : {srv.proxyAllowedPath || '/vless'}
                              {srv.proxyAllowInsecureTls ? ' · TLS auto-signé' : ''}
                            </span>
                          </div>
                        ) : (
                          <div className="font-mono whitespace-nowrap">
                            <span>SNI: {srv.sni || '—'}</span>
                            {srv.hostHeader && (
                              <span className="block text-[11px] text-[#64748B]">
                                WS: {srv.hostHeader}
                              </span>
                            )}
                          </div>
                        )
                      )}
                      {kind === 'udp' && (
                        <div className="space-y-0.5 whitespace-nowrap">
                          <span className="font-mono text-[#CBD5E1]">
                            Plage : {srv.udpPortRange || 'Défaut'} · {srv.udpObfs || 'zivpn'}
                          </span>
                          <span className="block text-[11px] text-[#10B981]">
                            {srv.hasPassword ? 'Mot de passe configuré (••••••••)' : 'Mot de passe manquant'}
                          </span>
                        </div>
                      )}
                      {kind === 'payload' && (
                        <div className="space-y-0.5 whitespace-nowrap">
                          <span className="text-[#CBD5E1]">
                            Payload configuré · {srv.securite === 'none' ? 'HTTP' : 'TLS'}
                          </span>
                          <span className="block font-mono text-[11px] text-[#64748B]">
                            SNI: {srv.sni || '—'}
                          </span>
                        </div>
                      )}
                      {kind === 'ssh' && (
                        <div className="space-y-0.5 whitespace-nowrap">
                          <span className="font-mono text-[#CBD5E1]">
                            Utilisateur : {srv.sshUsername || '—'}
                          </span>
                          <span className="block text-[11px] text-[#64748B]">
                            <span className="text-[#10B981]">
                              {srv.hasPassword ? 'Mot de passe configuré' : 'Mot de passe manquant'}
                            </span>
                            {srv.customPayload ? ' · Payload actif' : ''}
                            {srv.securite === 'none' ? ' · HTTP' : ' · TLS'}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {srv.port}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {srv.chargePct} %
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          srv.enLigne ? 'text-[#10B981]' : 'text-[#DC2626]'
                        }`}
                      >
                        {srv.enLigne ? 'En ligne' : 'Hors ligne'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(srv)}
                          className={btnGhost}
                          aria-label={`Modifier ${srv.nom}`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdate(
                              (prev) => ({
                                ...prev,
                                servers: prev.servers.map((s) =>
                                  s.id === srv.id ? { ...s, enLigne: !s.enLigne } : s
                                ),
                              }),
                              {
                                op: srv.enLigne ? 'Serveur arrêté' : 'Serveur activé',
                                desc: srv.nom,
                              }
                            )
                          }
                          className={btnGhost}
                        >
                          {srv.enLigne ? 'Suspendre' : 'Activer'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDel(srv)}
                          className={btnDanger}
                          aria-label={`Supprimer ${srv.nom}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredServers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 px-5 text-center text-sm text-[#64748B]">
                    Aucun serveur enregistré pour ce protocole.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <KjvpnModal
        open={modalOpen}
        title={editingServer ? `Modifier « ${editingServer.nom} »` : 'Ajouter un serveur'}
        subtitle="Choisissez le protocole. Les mots de passe et payloads restent côté administration et ne sont jamais affichés dans l’app client."
        onClose={() => {
          setModalOpen(false);
          resetModal();
        }}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0D1219] border border-[#1E293B]">
            {(
              [
                { id: 'vless', label: 'VLESS' },
                { id: 'udp', label: 'UDP ZiVPN' },
                { id: 'payload', label: 'Payload' },
                { id: 'ssh', label: 'Custom SSH' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => switchModalKind(opt.id)}
                className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors ${
                  activeKind === opt.id
                    ? 'bg-[#10B981] text-[#04130E] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {activeKind === 'vless' && (
            <div className="space-y-3 pb-4 border-b border-[#1E293B]">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Configuration VLESS</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0D1219] border border-[#1E293B]">
                  <button
                    type="button"
                    onClick={() => {
                      setVlessMode('direct');
                      setPort('443');
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors ${
                      vlessMode === 'direct'
                        ? 'bg-[#1E293B] text-[#10B981]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    VLESS Standard (Xray)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVlessMode('ws-proxy');
                      setProtocole('ws');
                      setSecurite('tls');
                      if (!port) setPort('443');
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors ${
                      vlessMode === 'ws-proxy'
                        ? 'bg-[#1E293B] text-[#10B981]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    VLESS Proxy WS-to-WS
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-[#CBD5E1]">Importer depuis un lien vless://</label>
                <div className="flex gap-2">
                  <input
                    value={vlessInput}
                    onChange={(e) => setVlessInput(e.target.value)}
                    placeholder="vless://uuid@serveur-ou-ip:443?type=ws&security=tls&sni=…&host=…"
                    className={`${inputCls} font-mono text-xs`}
                  />
                  <button type="button" onClick={handleAnalyzeVless} className={btnGhost}>
                    Analyser
                  </button>
                </div>
                {parseError && <p className="text-xs text-[#FCA5A5]">{parseError}</p>}
              </div>
            </div>
          )}

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">Nom du nœud</label>
                <input
                  required
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                  placeholder={
                    activeKind === 'udp'
                      ? 'EU-UDP ZiVPN 02'
                      : activeKind === 'payload'
                        ? 'Payload MTN 500 Mo'
                        : activeKind === 'ssh'
                          ? 'EU-SSH Custom 02'
                          : vlessMode === 'ws-proxy'
                            ? 'VLESS Proxy WS 01'
                            : 'EU-Francfort 02'
                  }
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  {activeKind === 'payload' ? (
                    <>
                      Domaine ou IP du VPS{' '}
                      <span className="text-[#64748B] font-normal">(optionnel)</span>
                    </>
                  ) : activeKind === 'ssh' ? (
                    'IP ou domaine du VPS'
                  ) : vlessMode === 'ws-proxy' ? (
                    'Domaine ou IP du proxy WS'
                  ) : (
                    'Domaine ou IP'
                  )}
                </label>
                <input
                  required={activeKind !== 'payload'}
                  value={domaine}
                  onChange={(e) => setDomaine(e.target.value)}
                  placeholder={
                    activeKind === 'payload'
                      ? `Défaut : ${defaultVpsHost}`
                      : 'eu2.exemple.com ou 203.0.113.10'
                  }
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>

            {activeKind === 'payload' && (
              <p className="text-[11px] text-[#64748B] -mt-2">
                Laissez vide pour utiliser automatiquement votre VPS (<span className="font-mono text-[#94A3B8]">{defaultVpsHost}</span>) : le trafic doit toujours rejoindre votre serveur pour passer et être compté.
              </p>
            )}

            {/* VLESS specific fields — shared by BOTH VLESS Standard and VLESS Proxy WS-to-WS */}
            {activeKind === 'vless' && vlessMode === 'ws-proxy' && (
              <div className="space-y-3 rounded-xl bg-[#0D1219] border border-[#10B981]/25 p-3.5">
                <p className="text-[11px] font-semibold text-[#34D399] uppercase tracking-wider">
                  Paramètres relais Proxy WS-to-WS
                </p>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">URL cible (TARGET_WS)</label>
                  <input
                    required
                    value={proxyTargetWs}
                    onChange={(e) => setProxyTargetWs(e.target.value)}
                    placeholder="wss://kjvpn.kjfbtech.xyz:443/vless"
                    className={`${inputCls} font-mono text-xs`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Host cible (TARGET_HOST)</label>
                    <input
                      value={proxyTargetHost}
                      onChange={(e) => setProxyTargetHost(e.target.value)}
                      placeholder="kjvpn.kjfbtech.xyz"
                      className={`${inputCls} font-mono text-xs`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Chemin autorisé (ALLOWED_PATH)</label>
                    <input
                      value={proxyAllowedPath}
                      onChange={(e) => setProxyAllowedPath(e.target.value)}
                      placeholder="/vless"
                      className={`${inputCls} font-mono text-xs`}
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#0B0F14] border border-[#1E293B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proxyAllowInsecureTls}
                    onChange={(e) => setProxyAllowInsecureTls(e.target.checked)}
                    className="accent-[#10B981] w-4 h-4"
                  />
                  <span className="text-xs text-[#CBD5E1]">
                    Accepter le certificat TLS auto-signé (ALLOW_INSECURE_TLS)
                  </span>
                </label>
                <p className="text-[11px] text-[#64748B]">
                  Aucun UUID n’est stocké ici : utilisez le champ <strong className="text-[#CBD5E1]">Importer depuis un lien vless://</strong> ci-dessus pour remplir automatiquement toutes les propriétés.
                </p>
              </div>
            )}

            {activeKind === 'vless' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Transport</label>
                    <select
                      value={protocole}
                      onChange={(e) => setProtocole(e.target.value as ServerProtocol)}
                      className={inputCls}
                    >
                      <option value="tcp">TCP</option>
                      <option value="ws">WebSocket</option>
                      <option value="grpc">gRPC</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Sécurité</label>
                    <select
                      value={securite}
                      onChange={(e) => setSecurite(e.target.value as ServerSecurity)}
                      className={inputCls}
                    >
                      <option value="reality">Reality</option>
                      <option value="tls">TLS</option>
                      <option value="none">Aucune</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">
                    SNI <span className="text-[#64748B] font-normal">(libre, aucune restriction)</span>
                  </label>
                  <input
                    value={sni}
                    onChange={(e) => setSni(e.target.value)}
                    placeholder="Ex : nimporte-quel-domaine.com"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                {protocole === 'ws' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Host WebSocket{' '}
                        <span className="text-[#64748B] font-normal">(optionnel, libre)</span>
                      </label>
                      <input
                        value={hostHeader}
                        onChange={(e) => setHostHeader(e.target.value)}
                        placeholder="Ex : cdn.exemple.org"
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Chemin WS <span className="text-[#64748B] font-normal">(optionnel)</span>
                      </label>
                      <input
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                        placeholder="/ws"
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* UDP (ZiVPN) specific fields */}
            {activeKind === 'udp' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Port principal UDP</label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Plage de ports <span className="text-[#64748B] font-normal">(optionnel)</span>
                    </label>
                    <input
                      value={udpPortRange}
                      onChange={(e) => setUdpPortRange(e.target.value)}
                      placeholder="6000-19999"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Mot de passe ZiVPN{' '}
                      {editingServer && (
                        <span className="text-[#64748B] font-normal">(laisser vide pour conserver)</span>
                      )}
                    </label>
                    <input
                      required={!editingServer}
                      type="password"
                      autoComplete="new-password"
                      value={udpPassword}
                      onChange={(e) => setUdpPassword(e.target.value)}
                      placeholder={editingServer ? 'Laisser vide pour ne pas changer' : '••••••••'}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Obfuscation <span className="text-[#64748B] font-normal">(optionnel)</span>
                    </label>
                    <input
                      value={udpObfs}
                      onChange={(e) => setUdpObfs(e.target.value)}
                      placeholder="zivpn"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <p className="text-xs text-[#64748B]">
                  En local, seul l’état « configuré » est conservé (jamais le mot de passe en clair). Sur votre VPS, le backend le chiffre via <span className="font-mono">CREDENTIALS_KEY</span>.
                </p>
              </>
            )}

            {/* Custom Payload specific fields */}
            {activeKind === 'payload' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Port</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={port}
                        onChange={(e) => setPort(e.target.value)}
                        className={inputCls}
                      />
                      <div className="flex gap-1 shrink-0">
                        {QUICK_PORTS.map((qp) => (
                          <button
                            key={qp}
                            type="button"
                            onClick={() => setPort(qp)}
                            className={`px-2 rounded-lg border text-xs font-mono transition-colors ${
                              port === qp
                                ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                                : 'border-[#1E293B] bg-[#0D1219] text-[#94A3B8] hover:text-[#F1F5F9]'
                            }`}
                          >
                            {qp}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Sécurité</label>
                    <select
                      value={securite === 'none' ? 'none' : 'tls'}
                      onChange={(e) => setSecurite(e.target.value as ServerSecurity)}
                      className={inputCls}
                    >
                      <option value="tls">TLS (SSL)</option>
                      <option value="none">Aucune (HTTP)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">
                    SNI <span className="text-[#64748B] font-normal">(optionnel, libre)</span>
                  </label>
                  <input
                    value={sni}
                    onChange={(e) => setSni(e.target.value)}
                    placeholder="Ex : cdn.exemple.org"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">Payload personnalisé</label>
                  <textarea
                    required
                    rows={3}
                    value={customPayload}
                    onChange={(e) => setCustomPayload(e.target.value)}
                    placeholder="GET / HTTP/1.1[crlf]Host: [host][crlf]Upgrade: websocket[crlf]Connection: Upgrade[crlf][crlf]"
                    className={`${inputCls} py-2.5 font-mono text-xs min-h-[84px]`}
                  />
                  <p className="text-[11px] text-[#64748B]">
                    Variables prises en charge : <span className="font-mono">[crlf]</span>,{' '}
                    <span className="font-mono">[cr]</span>, <span className="font-mono">[lf]</span>,{' '}
                    <span className="font-mono">[host]</span>, <span className="font-mono">[port]</span>,{' '}
                    <span className="font-mono">[split]</span>.
                  </p>
                </div>
              </>
            )}

            {/* Custom SSH specific fields */}
            {activeKind === 'ssh' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Port SSH / Proxy</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={port}
                        onChange={(e) => setPort(e.target.value)}
                        className={inputCls}
                      />
                      <div className="flex gap-1 shrink-0">
                        {QUICK_PORTS.map((qp) => (
                          <button
                            key={qp}
                            type="button"
                            onClick={() => setPort(qp)}
                            className={`px-2 rounded-lg border text-xs font-mono transition-colors ${
                              port === qp
                                ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                                : 'border-[#1E293B] bg-[#0D1219] text-[#94A3B8] hover:text-[#F1F5F9]'
                            }`}
                          >
                            {qp}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Sécurité</label>
                    <select
                      value={securite === 'none' ? 'none' : 'tls'}
                      onChange={(e) => setSecurite(e.target.value as ServerSecurity)}
                      className={inputCls}
                    >
                      <option value="tls">TLS (SSL)</option>
                      <option value="none">Aucune (HTTP)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">Nom d’utilisateur SSH</label>
                    <input
                      required
                      value={sshUsername}
                      onChange={(e) => setSshUsername(e.target.value)}
                      placeholder="client_kjvpn_01"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Mot de passe SSH{' '}
                      {editingServer && (
                        <span className="text-[#64748B] font-normal">(laisser vide pour conserver)</span>
                      )}
                    </label>
                    <input
                      required={!editingServer}
                      type="password"
                      autoComplete="new-password"
                      value={sshPassword}
                      onChange={(e) => setSshPassword(e.target.value)}
                      placeholder={editingServer ? 'Laisser vide pour ne pas changer' : '••••••••'}
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">
                    SNI <span className="text-[#64748B] font-normal">(optionnel, libre)</span>
                  </label>
                  <input
                    value={sni}
                    onChange={(e) => setSni(e.target.value)}
                    placeholder="Ex : cdn.exemple.org"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">
                    Payload personnalisé <span className="text-[#64748B] font-normal">(optionnel)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={customPayload}
                    onChange={(e) => setCustomPayload(e.target.value)}
                    placeholder="GET / HTTP/1.1[crlf]Host: [host][crlf]Connection: Keep-Alive[crlf][crlf]"
                    className={`${inputCls} py-2.5 font-mono text-xs min-h-[80px]`}
                  />
                </div>
              </>
            )}

            {formError && <p className="text-xs text-[#FCA5A5]">{formError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  resetModal();
                }}
                className={btnGhost}
              >
                Annuler
              </button>
              <button type="submit" className={btnPrimary}>
                {editingServer ? 'Enregistrer les modifications' : 'Ajouter le serveur'}
              </button>
            </div>
          </form>
        </div>
      </KjvpnModal>

      <KjvpnConfirmModal
        open={Boolean(confirmDel)}
        title="Supprimer ce serveur ?"
        message={`Le nœud « ${confirmDel?.nom || ''} » sera retiré de la liste active.`}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => {
          if (!confirmDel) return;
          onUpdate(
            (prev) => ({ ...prev, servers: prev.servers.filter((s) => s.id !== confirmDel.id) }),
            { op: 'Serveur supprimé', desc: confirmDel.nom }
          );
          onNotify('Serveur supprimé.');
        }}
      />
    </div>
  );
}

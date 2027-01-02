import { useMemo, useState, type FormEvent } from 'react';
import { Copy, Download, ExternalLink, Eye, EyeOff, KeyRound, Pencil, Plus, Search, Trash2, Wifi } from 'lucide-react';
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
  DEFAULT_PHONE_PREFIX,
  ZIVPN_OFFICIAL_URL,
  daysFromNow,
  downloadZivpnPlainFile,
  formatDataSmart,
  formatDateFr,
  formatFcfa,
  formatGo,
  formatZivpnShareText,
  generateZivpnPassword,
  getSubscriptionStatus,
  normalizeCameroonPhone,
  parseVlessDomainCheck,
  uid,
} from '../../lib/kjvpnData';
import {
  isLiveKjvpnDomain,
  syncCreateServer,
  syncDeleteServer,
  syncUpdateServer,
} from '../../lib/kjvpnApi';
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
  const [telephone, setTelephone] = useState(DEFAULT_PHONE_PREFIX);
  const [statut, setStatut] = useState<'actif' | 'suspendu'>('actif');
  const [withZivpn, setWithZivpn] = useState(false);
  const [zivpnServerId, setZivpnServerId] = useState('');
  const [zivpnPassword, setZivpnPassword] = useState('');
  const [zivpnDays, setZivpnDays] = useState('30');
  const [showZivpnPwd, setShowZivpnPwd] = useState(false);
  const [createdZivpnCard, setCreatedZivpnCard] = useState<{
    clientNom: string;
    host: string;
    port: string;
    obfs: string;
    password: string;
    expirationIso: string;
  } | null>(null);

  const udpServers = useMemo(
    () => state.servers.filter((s) => getServerKind(s) === 'udp' || s.kind === 'udp'),
    [state.servers]
  );

  const canCreateZivpn = useMemo(() => {
    if (role !== 'reseller') return true;
    const reseller = state.resellers.find((r) => r.id === state.activeResellerId);
    const allowed = reseller?.allowedProtocols || ['vless'];
    return allowed.includes('udp');
  }, [role, state.resellers, state.activeResellerId]);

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
    setTelephone(DEFAULT_PHONE_PREFIX);
    setStatut('actif');
    setWithZivpn(false);
    setZivpnServerId(udpServers[0]?.id || '');
    setZivpnPassword('');
    setZivpnDays('30');
    setShowZivpnPwd(false);
    setModalOpen(true);
  };

  const openEdit = (c: KjvpnClient) => {
    setEditing(c);
    setNom(c.nom);
    setTelephone(c.telephone || DEFAULT_PHONE_PREFIX);
    setStatut(c.statut);
    setWithZivpn(false);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!nom.trim()) return;
    const cleanPhone = normalizeCameroonPhone(telephone);
    if (editing) {
      onUpdate(
        (prev) => ({
          ...prev,
          clients: prev.clients.map((c) =>
            c.id === editing.id ? { ...c, nom: nom.trim(), telephone: cleanPhone, statut } : c
          ),
        }),
        { op: 'Client modifié', desc: `Mise à jour du compte ${nom.trim()}` }
      );
      onNotify(`Client « ${nom.trim()} » mis à jour.`);
    } else {
      let zivpnCard: {
        clientNom: string;
        host: string;
        port: string;
        obfs: string;
        password: string;
        expirationIso: string;
      } | null = null;
      const days = Math.max(1, Number(zivpnDays) || 30);
      const expirationIso = daysFromNow(days);

      if (withZivpn && canCreateZivpn) {
        const chosenPwd = zivpnPassword.trim();
        if (chosenPwd && chosenPwd.length < 4) {
          onNotify('Le mot de passe ZiVPN doit contenir au moins 4 caractères.');
          return;
        }
        const srv = udpServers.find((s) => s.id === zivpnServerId) || udpServers[0] || null;
        const host = srv?.domaine || 'kjvpn.kjfbtech.xyz';
        const port = srv
          ? srv.udpPortRange
            ? `${srv.port} (plage ${srv.udpPortRange})`
            : String(srv.port)
          : '5667 (plage 6000-19999)';
        const obfs = srv?.udpObfs || 'zivpn';
        zivpnCard = {
          clientNom: nom.trim(),
          host,
          port,
          obfs,
          password: chosenPwd || generateZivpnPassword(8),
          expirationIso,
        };
      }

      const created: KjvpnClient = {
        id: uid('cli'),
        nom: nom.trim(),
        telephone: cleanPhone,
        statut,
        resellerId: role === 'reseller' ? state.activeResellerId : null,
        createdAt: new Date().toISOString(),
      };

      onUpdate(
        (prev) => {
          const nextSubs = zivpnCard
            ? [
                {
                  id: uid('sub'),
                  clientId: created.id,
                  planId: null,
                  planNom: `UDP ZiVPN · ${days} j`,
                  serviceNom: 'UDP ZiVPN',
                  protocole: 'udp' as const,
                  illimite: true,
                  quotaInitialGo: 0,
                  quotaRestantGo: 0,
                  expiration: expirationIso,
                  statut: 'actif' as const,
                  resellerId: created.resellerId,
                },
                ...prev.subscriptions,
              ]
            : prev.subscriptions;

          // Jamais de mot de passe ZiVPN en clair dans KjvpnState / localStorage
          const nextDevices = zivpnCard
            ? [
                {
                  id: uid('dev'),
                  clientId: created.id,
                  nom: `ZiVPN ${created.nom}`,
                  identifiant: `ZIV-${Date.now().toString(36).toUpperCase()}`,
                  statut: 'autorise' as const,
                  createdAt: new Date().toISOString(),
                  zivpnHost: zivpnCard.host,
                  zivpnPort: zivpnCard.port,
                  zivpnObfs: zivpnCard.obfs,
                  hasZivpnPassword: true,
                },
                ...prev.devices,
              ]
            : prev.devices;

          return {
            ...prev,
            clients: [created, ...prev.clients],
            subscriptions: nextSubs,
            devices: nextDevices,
          };
        },
        {
          op: zivpnCard ? 'Client + Profil ZiVPN créés' : 'Client créé',
          desc: zivpnCard
            ? `Nouveau client ajouté avec accès UDP ZiVPN (${days} j) : ${created.nom}`
            : `Nouveau client ajouté : ${created.nom}`,
        }
      );

      if (zivpnCard) {
        setCreatedZivpnCard(zivpnCard);
        onNotify(`Client « ${created.nom} » et fiche UDP ZiVPN générés.`);
      } else {
        onNotify(`Client « ${created.nom} » créé.`);
      }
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
            <label className="text-xs font-medium text-[#CBD5E1]">Téléphone (Cameroun)</label>
            <input
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              placeholder="237 6XX XX XX XX"
              className={`${inputCls} font-mono`}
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

          {!editing && canCreateZivpn && (
            <div className="p-3.5 rounded-xl bg-[#0D1219] border border-[#1E293B] space-y-3">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={withZivpn}
                  onChange={(e) => setWithZivpn(e.target.checked)}
                  className="w-4 h-4 accent-[#10B981] rounded"
                />
                <span className="text-xs font-medium text-[#F1F5F9] inline-flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-[#10B981]" />
                  Générer un accès UDP ZiVPN pour ce client
                </span>
              </label>

              {withZivpn && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#CBD5E1]">
                        Serveur UDP ZiVPN
                      </label>
                      <select
                        value={zivpnServerId}
                        onChange={(e) => setZivpnServerId(e.target.value)}
                        className={inputCls}
                      >
                        {udpServers.length > 0 ? (
                          udpServers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nom} ({s.domaine})
                            </option>
                          ))
                        ) : (
                          <option value="">kjvpn.kjfbtech.xyz</option>
                        )}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#CBD5E1]">
                        Durée (jours)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={zivpnDays}
                        onChange={(e) => setZivpnDays(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#CBD5E1]">
                      Mot de passe ZiVPN du client (optionnel)
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showZivpnPwd ? 'text' : 'password'}
                          value={zivpnPassword}
                          onChange={(e) => setZivpnPassword(e.target.value)}
                          placeholder="Vide = généré automatiquement"
                          className={`${inputCls} pr-9 font-mono text-xs`}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowZivpnPwd((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                          aria-label="Afficher ou masquer le mot de passe"
                        >
                          {showZivpnPwd ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setZivpnPassword(generateZivpnPassword(8));
                          setShowZivpnPwd(true);
                        }}
                        className={btnGhost}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Générer
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                    Une fiche prête à envoyer sur WhatsApp s’affichera après validation. Le mot de
                    passe n’est jamais gardé en clair dans le navigateur.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button type="submit" className={btnPrimary}>
              {editing
                ? 'Enregistrer'
                : withZivpn && canCreateZivpn
                ? 'Créer et générer ZiVPN'
                : 'Créer le client'}
            </button>
          </div>
        </form>
      </KjvpnModal>

      <KjvpnModal
        open={Boolean(createdZivpnCard)}
        title="Fiche UDP ZiVPN générée"
        onClose={() => setCreatedZivpnCard(null)}
      >
        {createdZivpnCard && (
          <div className="space-y-4">
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Copiez ces informations pour les envoyer au client. Il les saisira directement dans
              l’application <strong className="text-[#CBD5E1]">ZiVPN</strong>.
            </p>
            <div className="p-4 rounded-xl bg-[#0D1219] border border-[#10B981]/35 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Client</span>
                <span className="font-medium text-[#F1F5F9]">{createdZivpnCard.clientNom}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Serveur (IP/Domaine)</span>
                <span className="font-mono text-[#F1F5F9] break-all text-right">
                  {createdZivpnCard.host}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Port / Plage UDP</span>
                <span className="font-mono text-[#CBD5E1] text-right">{createdZivpnCard.port}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Obfuscation</span>
                <span className="font-mono text-[#CBD5E1]">{createdZivpnCard.obfs}</span>
              </div>
              <div className="flex justify-between gap-2 pt-1 border-t border-[#1E293B]">
                <span className="text-[#94A3B8]">Mot de passe</span>
                <span className="font-mono text-sm font-bold text-[#10B981]">
                  {createdZivpnCard.password}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#94A3B8]">Valide jusqu’au</span>
                <span className="font-mono text-[#CBD5E1]">
                  {formatDateFr(createdZivpnCard.expirationIso)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              Le fichier <span className="font-mono text-[#CBD5E1]">.txt</span> téléchargé est{' '}
              <strong>ouvert et lisible</strong> (serveur + mot de passe visibles). L’app ZiVPN
              utilise un format <span className="font-mono">.ziv</span> chiffré propriétaire : on ne
              génère donc pas de faux <span className="font-mono">.ziv</span> qui échouerait à
              l’import.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <a
                href={ZIVPN_OFFICIAL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={btnGhost}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Site ZiVPN
              </a>
              <button
                type="button"
                onClick={() => {
                  downloadZivpnPlainFile(createdZivpnCard);
                  onNotify('Fiche ZiVPN (.txt) téléchargée.');
                }}
                className={btnGhost}
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger (.txt)
              </button>
              <button
                type="button"
                onClick={async () => {
                  const txt = formatZivpnShareText(createdZivpnCard);
                  try {
                    await navigator.clipboard.writeText(txt);
                    onNotify('Fiche ZiVPN copiée pour WhatsApp.');
                  } catch {
                    onNotify('Copie impossible — sélectionnez le texte manuellement.');
                  }
                }}
                className={btnPrimary}
              >
                <Copy className="w-3.5 h-3.5" />
                Copier pour WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setCreatedZivpnCard(null)}
                className={btnGhost}
              >
                Fermer
              </button>
            </div>
          </div>
        )}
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

const MAX_DELEGATED_PLANS = 10;

function filterPlansForRole(
  plans: KjvpnPlan[],
  role: KjvpnRole,
  state: KjvpnState
): KjvpnPlan[] {
  if (role === 'admin') {
    return plans.filter((p) => !p.ownerRole || p.ownerRole === 'admin');
  }
  if (role === 'subadmin') {
    return plans.filter(
      (p) => p.ownerRole === 'subadmin' && p.ownerId === state.activeSubAdminId
    );
  }
  return plans.filter(
    (p) => p.ownerRole === 'reseller' && p.ownerId === state.activeResellerId
  );
}

export function KjvpnPlansView({ state, role, onUpdate, onNotify }: SharedViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KjvpnPlan | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnPlan | null>(null);

  const [nom, setNom] = useState('');
  const [volumeValue, setVolumeValue] = useState('30');
  const [volumeUnit, setVolumeUnit] = useState<'mo' | 'go'>('go');
  const [dureeJours, setDureeJours] = useState('30');
  const [prixFcfa, setPrixFcfa] = useState('3500');

  const scopedPlans = useMemo(
    () => filterPlansForRole(state.plans, role, state),
    [state.plans, role, state]
  );
  const isLimitedRole = role === 'subadmin' || role === 'reseller';
  const limitReached = isLimitedRole && scopedPlans.length >= MAX_DELEGATED_PLANS;
  const ownerId =
    role === 'subadmin'
      ? state.activeSubAdminId
      : role === 'reseller'
        ? state.activeResellerId
        : null;

  const openCreate = () => {
    if (limitReached) {
      onNotify(`Limite atteinte : vous ne pouvez pas dépasser ${MAX_DELEGATED_PLANS} forfaits.`);
      return;
    }
    setEditing(null);
    setNom('');
    setVolumeUnit('go');
    setVolumeValue('30');
    setDureeJours('30');
    setPrixFcfa('3500');
    setModalOpen(true);
  };

  const openEdit = (p: KjvpnPlan) => {
    setEditing(p);
    setNom(p.nom);
    if (p.volumeGo > 0 && p.volumeGo < 1) {
      setVolumeUnit('mo');
      setVolumeValue(String(Math.round(p.volumeGo * 1024 * 100) / 100));
    } else {
      setVolumeUnit('go');
      setVolumeValue(String(p.volumeGo));
    }
    setDureeJours(String(p.dureeJours));
    setPrixFcfa(String(p.prixFcfa));
    setModalOpen(true);
  };

  const handleUnitSwitch = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === volumeUnit) return;
    const current = Number(volumeValue);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextUnit === 'mo'
          ? Math.round(current * 1024 * 100) / 100
          : Math.round((current / 1024) * 10000) / 10000;
      setVolumeValue(String(converted));
    }
    setVolumeUnit(nextUnit);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const rawVol = Number(volumeValue);
    const vol = volumeUnit === 'mo' ? rawVol / 1024 : rawVol;
    const dur = Number(dureeJours);
    const prix = Number(prixFcfa);
    if (!nom.trim() || !Number.isFinite(rawVol) || rawVol <= 0 || dur <= 0 || prix < 0) return;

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
        { op: 'Forfait modifié', desc: `${nom.trim()} (${formatDataSmart(vol)} · ${dur} j)` }
      );
      onNotify(`Forfait « ${nom.trim()} » mis à jour.`);
    } else {
      if (limitReached) {
        onNotify(`Limite de ${MAX_DELEGATED_PLANS} forfaits atteinte.`);
        return;
      }
      const created: KjvpnPlan = {
        id: uid('plan'),
        nom: nom.trim(),
        volumeGo: vol,
        dureeJours: dur,
        prixFcfa: prix,
        ownerRole: role,
        ownerId,
      };
      onUpdate(
        (prev) => ({ ...prev, plans: [...prev.plans, created] }),
        { op: 'Forfait créé', desc: `${created.nom} (${formatDataSmart(vol)} · ${formatFcfa(prix)})` }
      );
      onNotify(`Forfait « ${created.nom} » ajouté.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm text-[#94A3B8]">
            {isLimitedRole ? (
              <>
                <span className="font-mono tabular-nums text-[#F1F5F9] font-semibold">
                  {scopedPlans.length} / {MAX_DELEGATED_PLANS}
                </span>{' '}
                forfaits créés — utilisables ensuite dans <strong className="text-[#CBD5E1]">Abonnements</strong>.
              </>
            ) : (
              `${scopedPlans.length} forfait(s) disponibles pour l’attribution et les vouchers.`
            )}
          </p>
          {limitReached && (
            <p className="text-xs text-[#FCD34D]">
              Limite de {MAX_DELEGATED_PLANS} forfaits atteinte : supprimez-en un pour en ajouter un nouveau.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={limitReached}
          className={`${btnPrimary} disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          <Plus className="w-3.5 h-3.5" />
          {limitReached ? `Limite atteinte (${MAX_DELEGATED_PLANS}/${MAX_DELEGATED_PLANS})` : 'Nouveau forfait'}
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
              {scopedPlans.map((p) => (
                <tr key={p.id} className="hover:bg-[#171F2B] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{p.nom}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatDataSmart(p.volumeGo)}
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
              {scopedPlans.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 px-5 text-center text-sm text-[#64748B]">
                    {isLimitedRole
                      ? `Vous n’avez encore créé aucun forfait (jusqu’à ${MAX_DELEGATED_PLANS} forfaits personnalisés). Cliquez sur « Nouveau forfait ».`
                      : 'Aucun forfait disponible.'}
                  </td>
                </tr>
              )}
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
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">
                  Volume ({volumeUnit === 'mo' ? 'Mo' : 'Go'})
                </label>
                <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F14] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handleUnitSwitch('mo')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      volumeUnit === 'mo'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Mo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnitSwitch('go')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      volumeUnit === 'go'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Go
                  </button>
                </div>
              </div>
              <input
                type="number"
                min={volumeUnit === 'mo' ? '1' : '0.01'}
                step="any"
                required
                value={volumeValue}
                onChange={(e) => setVolumeValue(e.target.value)}
                placeholder={volumeUnit === 'mo' ? 'Ex : 500' : 'Ex : 10'}
                className={inputCls}
              />
              {Number(volumeValue) > 0 && (
                <div className="text-[11px] text-[#64748B] font-mono">
                  ={' '}
                  {volumeUnit === 'mo'
                    ? formatGo(Number(volumeValue) / 1024)
                    : `${Math.round(Number(volumeValue) * 1024).toLocaleString('fr-FR')} Mo`}
                </div>
              )}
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
  const [editUnit, setEditUnit] = useState<'mo' | 'go'>('go');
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

  const scopedPlans = useMemo(
    () => filterPlansForRole(state.plans, role, state),
    [state.plans, role, state]
  );

  const handleAssign = (e: FormEvent) => {
    e.preventDefault();
    const client = state.clients.find((c) => c.id === clientId);
    const plan = scopedPlans.find((p) => p.id === planId);
    if (!client || !plan) return;

    const chargeReseller =
      role === 'reseller'
        ? state.resellers.find((r) => r.id === state.activeResellerId) || null
        : role === 'subadmin' && client.resellerId
          ? state.resellers.find((r) => r.id === client.resellerId) || null
          : null;
    if (chargeReseller) {
      const available = Math.max(0, chargeReseller.quotaTotalGo - chargeReseller.quotaUtiliseGo);
      if (plan.volumeGo > available) {
        onNotify(
          `Quota insuffisant pour ${chargeReseller.nom} (disponible : ${formatDataSmart(available)}, requis : ${formatDataSmart(plan.volumeGo)}).`
        );
        return;
      }
    }

    onUpdate(
      (prev) => {
        const existing = prev.subscriptions.find((s) => s.clientId === client.id);
        const nextResellers = prev.resellers.map((r) =>
          chargeReseller && r.id === chargeReseller.id
            ? { ...r, quotaUtiliseGo: Math.round((r.quotaUtiliseGo + plan.volumeGo) * 100000) / 100000 }
            : r
        );
        if (existing) {
          const baseExp = Math.max(Date.now(), new Date(existing.expiration).getTime());
          return {
            ...prev,
            resellers: nextResellers,
            subscriptions: prev.subscriptions.map((s) =>
              s.id === existing.id
                ? {
                    ...s,
                    planId: plan.id,
                    planNom: plan.nom,
                    illimite: false,
                    quotaInitialGo: Math.round((s.quotaInitialGo + plan.volumeGo) * 100000) / 100000,
                    quotaRestantGo: Math.round((s.quotaRestantGo + plan.volumeGo) * 100000) / 100000,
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
          resellerId: client.resellerId || (role === 'reseller' ? state.activeResellerId : null),
        };
        return { ...prev, resellers: nextResellers, subscriptions: [sub, ...prev.subscriptions] };
      },
      {
        op: 'Forfait attribué',
        desc: `${plan.nom} (${formatDataSmart(plan.volumeGo)}) → ${client.nom}`,
      }
    );
    onNotify(`Forfait « ${plan.nom} » attribué à ${client.nom}.`);
    setAssignOpen(false);
    setClientId('');
    setPlanId('');
  };

  const handleEditUnitSwitch = (nextUnit: 'mo' | 'go') => {
    if (nextUnit === editUnit) return;
    const current = Number(addGo);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextUnit === 'mo'
          ? Math.round(current * 1024 * 100) / 100
          : Math.round((current / 1024) * 10000) / 10000;
      setAddGo(String(converted));
    }
    setEditUnit(nextUnit);
  };

  const handleEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const rawVal = Math.max(0, Number(addGo) || 0);
    const rawGo = Math.round((editUnit === 'mo' ? rawVal / 1024 : rawVal) * 100000) / 100000;
    const deltaGo = goMode === 'sub' ? -rawGo : rawGo;
    const rawDays = Math.max(0, Number(addDays) || 0);
    const deltaDays = daysMode === 'sub' ? -rawDays : rawDays;

    const historyParts: string[] = [];
    if (goMode === 'cut') {
      historyParts.push('Quota coupé (0 Mo)');
    } else if (deltaGo > 0) {
      historyParts.push(`+${formatDataSmart(deltaGo)}`);
    } else if (deltaGo < 0) {
      historyParts.push(`−${formatDataSmart(Math.abs(deltaGo))}`);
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
              : Math.max(0, Math.round((s.quotaRestantGo + deltaGo) * 100000) / 100000),
            quotaInitialGo:
              !s.illimite && deltaGo > 0
                ? Math.round((s.quotaInitialGo + deltaGo) * 100000) / 100000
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
    onNotify(goMode === 'cut' ? 'Quota coupé à 0 Mo.' : 'Abonnement mis à jour.');
    setEditing(null);
  };

  const previewNextGo = useMemo(() => {
    if (!editing) return 0;
    if (goMode === 'cut') return 0;
    if (editing.illimite) return null;
    const rawVal = Math.max(0, Number(addGo) || 0);
    const rawGo = Math.round((editUnit === 'mo' ? rawVal / 1024 : rawVal) * 100000) / 100000;
    const delta = goMode === 'sub' ? -rawGo : rawGo;
    return Math.max(0, Math.round((editing.quotaRestantGo + delta) * 100000) / 100000);
  }, [editing, goMode, addGo, editUnit]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-[#94A3B8]">
          Cumul automatique des Go et des jours lors d’une recharge.
        </p>
        <button
          type="button"
          onClick={() => setAssignOpen(true)}
          className={btnPrimary}
        >
          <Plus className="w-3.5 h-3.5" />
          Attribuer / Recharger
        </button>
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
                        <span className="text-[#CBD5E1]">{formatDataSmart(s.quotaRestantGo)}</span>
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
                            setEditUnit(!s.illimite && s.quotaRestantGo > 0 && s.quotaRestantGo < 1 ? 'mo' : 'go');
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
            {scopedPlans.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#0D1219] border border-[#D97706]/35 text-xs text-[#FCD34D]">
                Aucun forfait créé pour votre espace. Ajoutez d’abord vos forfaits dans{' '}
                <strong>{role === 'reseller' ? 'Mes forfaits' : 'Forfaits'}</strong> (jusqu’à {MAX_DELEGATED_PLANS}).
              </div>
            ) : (
              <select
                required
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className={inputCls}
              >
                <option value="">Sélectionner un forfait…</option>
                {scopedPlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom} — {formatDataSmart(p.volumeGo)} · {p.dureeJours} j · {formatFcfa(p.prixFcfa)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignOpen(false)} className={btnGhost}>
              Annuler
            </button>
            <button
              type="submit"
              disabled={scopedPlans.length === 0}
              className={`${btnPrimary} disabled:opacity-50 disabled:cursor-not-allowed`}
            >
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
            ? `Actuel : ${editing.illimite ? 'Illimité' : formatDataSmart(editing.quotaRestantGo)} · expire le ${formatDateFr(editing.expiration)}`
            : ''
        }
        onClose={() => setEditing(null)}
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-[#CBD5E1]">
                Action sur le quota ({editUnit === 'mo' ? 'Mo' : 'Go'})
              </label>
              {goMode !== 'cut' && (
                <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F14] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handleEditUnitSwitch('mo')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      editUnit === 'mo'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Mo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEditUnitSwitch('go')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      editUnit === 'go'
                        ? 'bg-[#10B981] text-[#04130E]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Go
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0D1219] border border-[#1E293B]">
              {(
                [
                  { id: 'add', label: '+ Ajouter' },
                  { id: 'sub', label: '− Retrancher' },
                  { id: 'cut', label: 'Couper (0 Mo)' },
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
                  step="any"
                  value={addGo}
                  onChange={(e) => setAddGo(e.target.value)}
                  disabled={Boolean(editing?.illimite)}
                  placeholder={editing?.illimite ? 'Forfait illimité' : editUnit === 'mo' ? 'Ex : 500' : 'Ex : 5'}
                  className={inputCls}
                />
                {!editing?.illimite && Number(addGo) > 0 && (
                  <p className="text-[11px] text-[#64748B] font-mono">
                    ={' '}
                    {editUnit === 'mo'
                      ? formatGo(Number(addGo) / 1024)
                      : `${Math.round(Number(addGo) * 1024).toLocaleString('fr-FR')} Mo`}
                  </p>
                )}
                {editing?.illimite && (
                  <p className="text-[11px] text-[#94A3B8]">
                    Forfait illimité : utilisez <strong className="text-[#FCA5A5]">Couper (0 Mo)</strong> si vous souhaitez arrêter l’accès immédiatement.
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#FCA5A5]">
                Le solde du client sera ramené à <strong>0 Mo</strong>{editing?.illimite ? ' (forfait illimité désactivé)' : ''} et son statut passera à <strong>{editStatus}</strong>.
              </div>
            )}

            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0D1219] border border-[#1E293B] text-xs">
              <span className="text-[#94A3B8]">Nouveau solde prévu</span>
              <span className={`font-mono font-semibold tabular-nums ${previewNextGo === 0 ? 'text-[#FCA5A5]' : 'text-[#10B981]'}`}>
                {previewNextGo === null ? 'Illimité' : previewNextGo === 0 ? '0 Mo (coupé)' : formatDataSmart(previewNextGo)}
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'autorise' | 'bloque'>('all');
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

  const scopedDevices = useMemo(() => {
    const allowedIds = new Set(scopedClients.map((c) => c.id));
    return role === 'reseller'
      ? state.devices.filter((d) => allowedIds.has(d.clientId))
      : state.devices;
  }, [state.devices, scopedClients, role]);

  const stats = useMemo(() => {
    const total = scopedDevices.length;
    const autorises = scopedDevices.filter((d) => d.statut === 'autorise').length;
    const bloques = total - autorises;
    const zivpnCount = scopedDevices.filter((d) => d.hasZivpnPassword || d.identifiant.startsWith('ZIV-')).length;
    const relayCount = scopedDevices.filter((d) => d.sourceMode === 'relay' || d.identifiant.startsWith('REL-')).length;
    return { total, autorises, bloques, zivpnCount, relayCount };
  }, [scopedDevices]);

  const devices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedDevices.filter((d) => {
      if (statusFilter !== 'all' && d.statut !== statusFilter) return false;
      if (!q) return true;
      const owner = state.clients.find((c) => c.id === d.clientId);
      const resellerName = owner?.resellerId
        ? state.resellers.find((r) => r.id === owner.resellerId)?.nom || ''
        : '';
      return (
        d.nom.toLowerCase().includes(q) ||
        d.identifiant.toLowerCase().includes(q) ||
        (d.jetonActivation || '').toLowerCase().includes(q) ||
        (owner?.nom || '').toLowerCase().includes(q) ||
        resellerName.toLowerCase().includes(q)
      );
    });
  }, [scopedDevices, state.clients, state.resellers, statusFilter, search]);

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
      {role !== 'reseller' && (
        <div className="rounded-xl bg-[#0D1219] border border-[#1E293B] px-4 py-2.5 text-xs text-[#94A3B8]">
          {role === 'admin' ? (
            <>
              Vue allégée : affiche uniquement les appareils de vos{' '}
              <span className="text-[#F1F5F9] font-medium">clients et revendeurs directs</span>.
              Les appareils des sous-admins restent dans leur propre espace.
            </>
          ) : (
            <>
              Affiche les appareils créés par{' '}
              <span className="text-[#F1F5F9] font-medium">vos propres revendeurs</span>.
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Total appareils</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#F1F5F9]">{stats.total}</div>
          <div className="text-[11px] text-[#64748B]">
            {stats.zivpnCount > 0 || stats.relayCount > 0
              ? `${stats.zivpnCount} ZiVPN · ${stats.relayCount} Relais`
              : 'Accès enregistrés dans cette vue'}
          </div>
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Autorisés</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#10B981]">{stats.autorises}</div>
          <div className="text-[11px] text-[#64748B]">Peuvent se connecter</div>
        </div>
        <div className="rounded-2xl bg-[#121821] border border-[#1E293B] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#94A3B8]">Bloqués</div>
          <div
            className={`text-2xl font-extrabold tabular-nums ${
              stats.bloques > 0 ? 'text-[#DC2626]' : 'text-[#F1F5F9]'
            }`}
          >
            {stats.bloques}
          </div>
          <div className="text-[11px] text-[#64748B]">
            {stats.bloques > 0 ? 'Accès coupé' : 'Aucun appareil bloqué'}
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un appareil, jeton, client ou revendeur…"
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121821] border border-[#1E293B]">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'autorise', label: 'Autorisés' },
                { id: 'bloque', label: 'Bloqués' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#1E293B] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
            <Plus className="w-3.5 h-3.5" />
            Enregistrer un appareil
          </button>
        </div>
      </div>

      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Appareil</th>
                <th className="py-3 px-4">Client</th>
                {role !== 'reseller' && <th className="py-3 px-4">Revendeur</th>}
                <th className="py-3 px-4">ID téléphone</th>
                <th className="py-3 px-4">Code d’activation</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {devices.map((d) => {
                const owner = state.clients.find((c) => c.id === d.clientId);
                const ownerReseller = owner?.resellerId
                  ? state.resellers.find((r) => r.id === owner.resellerId)
                  : null;
                const isRelay = d.sourceMode === 'relay' || d.identifiant.startsWith('REL-');
                const isZivpn = Boolean(d.hasZivpnPassword) || d.identifiant.startsWith('ZIV-');
                return (
                  <tr key={d.id} className="hover:bg-[#171F2B] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#F1F5F9] whitespace-nowrap">{d.nom}</td>
                    <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{owner?.nom || '—'}</td>
                    {role !== 'reseller' && (
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {ownerReseller ? (
                          <span className="text-[#38BDF8] font-medium">{ownerReseller.nom}</span>
                        ) : (
                          <span className="text-[#64748B]">
                            {role === 'admin' ? 'Direct (Super Admin)' : '—'}
                          </span>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4 font-mono text-xs text-[#94A3B8] whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{d.identifiant}</span>
                        {isZivpn && (
                          <span className="px-1.5 py-0.5 rounded bg-[#10B981]/12 border border-[#10B981]/30 text-[10px] font-sans font-medium text-[#34D399]">
                            ZiVPN
                          </span>
                        )}
                        {isRelay && (
                          <span className="px-1.5 py-0.5 rounded bg-[#D97706]/15 border border-[#D97706]/35 text-[10px] font-sans font-medium text-[#FCD34D]">
                            Relais
                          </span>
                        )}
                      </div>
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
              {devices.length === 0 && (
                <tr>
                  <td
                    colSpan={role !== 'reseller' ? 7 : 6}
                    className="py-10 px-5 text-center text-sm text-[#64748B]"
                  >
                    Aucun appareil ne correspond à cette vue.
                  </td>
                </tr>
              )}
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
            <label className="text-xs font-medium text-[#CBD5E1]">ID téléphone (app KJVPN)</label>
            <input
              required
              value={identifiant}
              onChange={(e) => setIdentifiant(e.target.value)}
              placeholder="Ex : KJVPN-XXXX-XXXX-XXXX (affiché dans l’app)"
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

export function KjvpnServersView({
  state,
  role,
  canUseRelay,
  onUpdate,
  onNotify,
}: SharedViewProps & { canUseRelay?: boolean }) {
  const allowRelay = canUseRelay ?? role === 'admin';
  const [modalOpen, setModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<KjvpnServer | null>(null);
  const [confirmDel, setConfirmDel] = useState<KjvpnServer | null>(null);
  const [filterKind, setFilterKind] = useState<'all' | ServerKind>('all');
  const [activeKind, setActiveKind] = useState<ServerKind>('vless');
  const [sourceMode, setSourceMode] = useState<'own' | 'relay'>('own');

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
  const [vlessExtraParams, setVlessExtraParams] = useState<Record<string, string>>({});
  const [vlessParamOrder, setVlessParamOrder] = useState<string[]>([]);
  // Double profil opérateur (2 adresses + 2 SNI sur un même serveur VLESS)
  const [primaryOperatorLabel, setPrimaryOperatorLabel] = useState('Opérateur 1');
  const [secondaryEnabled, setSecondaryEnabled] = useState(false);
  const [secondaryLabel, setSecondaryLabel] = useState('Opérateur 2');
  const [secondaryAddress, setSecondaryAddress] = useState('');
  const [secondarySni, setSecondarySni] = useState('');
  const [secondaryPort, setSecondaryPort] = useState('');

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
    setSourceMode('own');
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
    setVlessExtraParams({});
    setVlessParamOrder([]);
    setPrimaryOperatorLabel('Opérateur 1');
    setSecondaryEnabled(false);
    setSecondaryLabel('Opérateur 2');
    setSecondaryAddress('');
    setSecondarySni('');
    setSecondaryPort('');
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
    setSourceMode(srv.sourceMode === 'relay' ? 'relay' : 'own');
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
      setVlessExtraParams(srv.vlessExtraParams ? { ...srv.vlessExtraParams } : {});
      setVlessParamOrder(srv.vlessParamOrder ? [...srv.vlessParamOrder] : []);
      setPrimaryOperatorLabel(srv.primaryOperatorLabel || 'Opérateur 1');
      setSecondaryEnabled(Boolean(srv.secondaryEnabled));
      setSecondaryLabel(srv.secondaryLabel || 'Opérateur 2');
      setSecondaryAddress(srv.secondaryAddress || '');
      setSecondarySni(srv.secondarySni || '');
      setSecondaryPort(srv.secondaryPort ? String(srv.secondaryPort) : '');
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
    setSni(parsed.sni || '');
    setHostHeader(parsed.hostHeader || '');
    setPath(parsed.path ?? '');
    setVlessExtraParams(parsed.extraParams ? { ...parsed.extraParams } : {});
    setVlessParamOrder(parsed.paramOrder ? [...parsed.paramOrder] : []);
    if (parsed.extraParams?.allowInsecure !== undefined) {
      setProxyAllowInsecureTls(
        parsed.extraParams.allowInsecure === '1' ||
          parsed.extraParams.allowInsecure.toLowerCase() === 'true'
      );
    }
    if (vlessMode === 'ws-proxy' && parsed.host) {
      const scheme = parsed.security === 'none' ? 'ws' : 'wss';
      const p = parsed.port || 443;
      const cleanPath = parsed.path
        ? parsed.path.startsWith('/')
          ? parsed.path
          : `/${parsed.path}`
        : '/';
      setProxyTargetWs(`${scheme}://${parsed.host}:${p}${cleanPath}`);
      setProxyTargetHost(parsed.hostHeader || parsed.sni || parsed.host);
      setProxyAllowedPath(cleanPath);
    }
    const extraCount = Object.keys(parsed.extraParams || {}).length;
    onNotify(
      extraCount > 0
        ? `Lien VLESS importé (${extraCount} paramètre(s) supplémentaire(s) conservé(s)).`
        : 'Paramètres VLESS extraits (SNI et Host WS libres).'
    );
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
        const savedExtra =
          Object.keys(vlessExtraParams).length > 0 ? { ...vlessExtraParams } : undefined;
        const savedOrder = vlessParamOrder.length > 0 ? [...vlessParamOrder] : undefined;
        const cleanSecondaryPort = secondaryPort.trim()
          ? Number(secondaryPort.trim())
          : undefined;
        const secondaryFields = secondaryEnabled
          ? {
              primaryOperatorLabel: primaryOperatorLabel.trim() || 'Opérateur 1',
              secondaryEnabled: true,
              secondaryLabel: secondaryLabel.trim() || 'Opérateur 2',
              secondaryAddress: secondaryAddress.trim() || cleanHost,
              secondarySni: secondarySni.trim(),
              secondaryPort:
                cleanSecondaryPort && cleanSecondaryPort >= 1 && cleanSecondaryPort <= 65535
                  ? cleanSecondaryPort
                  : parsedPort,
            }
          : {
              primaryOperatorLabel: primaryOperatorLabel.trim() || undefined,
              secondaryEnabled: false,
              secondaryLabel: undefined,
              secondaryAddress: undefined,
              secondarySni: undefined,
              secondaryPort: undefined,
            };
        srv = {
          id: keepId,
          nom: cleanName,
          domaine: cleanHost,
          port: parsedPort,
          kind: 'vless',
          vlessMode: 'ws-proxy',
          protocole: vlessTransport,
          securite,
          sni: sni.trim(),
          hostHeader: hostHeader.trim() || undefined,
          path: path.trim() || normalizedAllowedPath,
          proxyTargetWs: cleanTargetWs,
          proxyTargetHost: proxyTargetHost.trim() || hostHeader.trim() || sni.trim() || cleanHost,
          proxyAllowedPath: normalizedAllowedPath,
          proxyAllowInsecureTls,
          vlessExtraParams: savedExtra,
          vlessParamOrder: savedOrder,
          ...secondaryFields,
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
        const savedExtra =
          Object.keys(vlessExtraParams).length > 0 ? { ...vlessExtraParams } : undefined;
        const savedOrder = vlessParamOrder.length > 0 ? [...vlessParamOrder] : undefined;
        const cleanSecondaryPort = secondaryPort.trim()
          ? Number(secondaryPort.trim())
          : undefined;
        const secondaryFields = secondaryEnabled
          ? {
              primaryOperatorLabel: primaryOperatorLabel.trim() || 'Opérateur 1',
              secondaryEnabled: true,
              secondaryLabel: secondaryLabel.trim() || 'Opérateur 2',
              secondaryAddress: secondaryAddress.trim() || cleanHost,
              secondarySni: secondarySni.trim(),
              secondaryPort:
                cleanSecondaryPort && cleanSecondaryPort >= 1 && cleanSecondaryPort <= 65535
                  ? cleanSecondaryPort
                  : parsedPort,
            }
          : {
              primaryOperatorLabel: primaryOperatorLabel.trim() || undefined,
              secondaryEnabled: false,
              secondaryLabel: undefined,
              secondaryAddress: undefined,
              secondarySni: undefined,
              secondaryPort: undefined,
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
          sni: sni.trim(),
          hostHeader: hostHeader.trim() || undefined,
          path: path.trim() || (vlessTransport === 'ws' ? '/' : undefined),
          vlessExtraParams: savedExtra,
          vlessParamOrder: savedOrder,
          ...secondaryFields,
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

    srv.sourceMode = allowRelay ? sourceMode : 'own';

    onUpdate(
      (prev) => ({
        ...prev,
        servers: isEdit
          ? prev.servers.map((s) => (s.id === srv.id ? srv : s))
          : [srv, ...prev.servers],
      }),
      {
        op: isEdit ? 'Serveur modifié' : 'Serveur ajouté',
        desc: `${srv.nom} (${srv.domaine} · ${srv.typeLabel}${srv.sourceMode === 'relay' ? ' · Relais' : ''})`,
      }
    );

    if (isLiveKjvpnDomain()) {
      const passwordToSend =
        activeKind === 'udp'
          ? udpPassword.trim() || null
          : activeKind === 'ssh'
            ? sshPassword.trim() || null
            : null;
      const payload = {
        nom: srv.nom,
        adresse: srv.domaine,
        pays: 'Global',
        protocole: srv.kind === 'vless' ? 'VLESS' : srv.kind === 'udp' ? 'UDP' : srv.kind === 'payload' ? 'PAYLOAD' : 'SSH',
        type_protocole: srv.typeLabel || srv.kind || 'vless',
        port: srv.port,
        transport: srv.protocole,
        securite: srv.securite,
        sni: srv.sni || null,
        host_ws: srv.hostHeader || null,
        chemin: srv.path || null,
        plage_ports_udp: srv.udpPortRange || null,
        obfs_udp: srv.udpObfs || null,
        payload_perso: srv.customPayload || null,
        utilisateur_ssh: srv.sshUsername || null,
        mot_de_passe: passwordToSend,
      };
      if (isEdit) {
        void syncUpdateServer(srv.id, payload).then((res) => {
          if (!res.ok) {
            onNotify(
              `Serveur modifié localement (VPS : ${res.error || 'route PUT manquante'}).`
            );
          }
        });
      } else {
        void syncCreateServer(payload).then((res) => {
          if (res.ok && res.id) {
            const remoteId = res.id;
            onUpdate((prev) => ({
              ...prev,
              servers: prev.servers.map((s) =>
                s.id === srv.id ? { ...s, id: remoteId } : s
              ),
            }));
          } else if (!res.ok) {
            onNotify(
              `Serveur ajouté localement, mais échec VPS : ${res.error || 'erreur serveur'}`
            );
          }
        });
      }
    }

    onNotify(
      isEdit
        ? `Serveur « ${srv.nom} » mis à jour.`
        : `Serveur « ${srv.nom} » (${srv.typeLabel}) ajouté.`
    );
    setModalOpen(false);
    resetModal();
  };

  const visibleServers = useMemo(
    () => (allowRelay ? state.servers : state.servers.filter((s) => s.sourceMode !== 'relay')),
    [state.servers, allowRelay]
  );

  const counts = useMemo(() => {
    const map = { all: visibleServers.length, vless: 0, udp: 0, payload: 0, ssh: 0 };
    for (const s of visibleServers) {
      map[getServerKind(s)] += 1;
    }
    return map;
  }, [visibleServers]);

  const filteredServers = useMemo(() => {
    if (filterKind === 'all') return visibleServers;
    return visibleServers.filter((s) => getServerKind(s) === filterKind);
  }, [visibleServers, filterKind]);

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
                      <div className="inline-flex items-center gap-2">
                        <span>{srv.nom}</span>
                        {srv.sourceMode === 'relay' && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#D97706]/15 border border-[#D97706]/35 text-[10px] font-medium text-[#FCD34D]">
                            Relais
                          </span>
                        )}
                      </div>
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

          {allowRelay && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#CBD5E1]">Source du serveur</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0D1219] border border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => setSourceMode('own')}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors ${
                    sourceMode === 'own'
                      ? 'bg-[#1E293B] text-[#10B981]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  Mon VPS principal
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('relay')}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-medium transition-colors ${
                    sourceMode === 'relay'
                      ? 'bg-[#D97706]/20 text-[#FCD34D]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  Relais / Externe
                </button>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                Aucune restriction de domaine ou d’IP : vous pouvez saisir l’adresse IP ou le nom de domaine d’un autre VPS fonctionnel.
              </p>
              {sourceMode === 'relay' && (
                <p className="text-[11px] text-[#FCD34D]">
                  Rappel : quota compté dans le panel, coupure technique à gérer sur le serveur relais.
                </p>
              )}
            </div>
          )}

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
                {sourceMode === 'relay' ? (
                  'Indiquez l’IP ou le domaine du serveur relais fonctionnel qui recevra ce payload.'
                ) : (
                  <>
                    Laissez vide pour utiliser automatiquement votre VPS (<span className="font-mono text-[#94A3B8]">{defaultVpsHost}</span>) ou renseignez un autre VPS.
                  </>
                )}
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

                {/* Optional 2nd operator profile (same Host, 2 addresses + 2 SNIs) */}
                <div className="rounded-xl bg-[#0B0F14] border border-[#38BDF8]/30 p-3.5 space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Nom opérateur ligne 1{' '}
                      <span className="text-[#64748B] font-normal">(optionnel, ex : MTN)</span>
                    </label>
                    <input
                      value={primaryOperatorLabel}
                      onChange={(e) => setPrimaryOperatorLabel(e.target.value)}
                      placeholder="Opérateur 1"
                      className={inputCls}
                    />
                  </div>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(secondaryEnabled)}
                      onChange={(e) => setSecondaryEnabled(e.target.checked)}
                      className="accent-[#10B981] w-4 h-4"
                    />
                    <span className="text-xs font-semibold text-[#38BDF8]">
                      Activer une 2ᵉ ligne opérateur (générer 2 liens VLESS + 2 JSON par client)
                    </span>
                  </label>

                  {secondaryEnabled && (
                    <div className="space-y-3 pt-1 border-t border-[#1E293B]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#CBD5E1]">
                            Nom opérateur ligne 2
                          </label>
                          <input
                            value={secondaryLabel}
                            onChange={(e) => setSecondaryLabel(e.target.value)}
                            placeholder="Ex : Orange"
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#CBD5E1]">
                            Port ligne 2 <span className="text-[#64748B] font-normal">(défaut : {port || '443'})</span>
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={65535}
                            value={secondaryPort}
                            onChange={(e) => setSecondaryPort(e.target.value)}
                            placeholder={port || '443'}
                            className={inputCls}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#CBD5E1]">
                            Adresse ligne 2
                          </label>
                          <input
                            value={secondaryAddress}
                            onChange={(e) => setSecondaryAddress(e.target.value)}
                            placeholder="adresse-operateur2.com"
                            className={`${inputCls} font-mono`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#CBD5E1]">
                            SNI ligne 2
                          </label>
                          <input
                            value={secondarySni}
                            onChange={(e) => setSecondarySni(e.target.value)}
                            placeholder="sni-operateur2.com"
                            className={`${inputCls} font-mono`}
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Les sous-admins et revendeurs ne verront ni les adresses ni les SNI : ils modifieront uniquement le Host partagé, et les 2 liens seront générés automatiquement.
                      </p>
                    </div>
                  )}
                </div>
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
          const deletedId = confirmDel.id;
          onUpdate(
            (prev) => ({ ...prev, servers: prev.servers.filter((s) => s.id !== deletedId) }),
            { op: 'Serveur supprimé', desc: confirmDel.nom }
          );
          if (isLiveKjvpnDomain()) {
            void syncDeleteServer(deletedId).then((res) => {
              if (!res.ok) {
                onNotify(
                  `Serveur supprimé localement (VPS : ${res.error || 'route DELETE manquante'}).`
                );
              }
            });
          }
          onNotify('Serveur supprimé.');
        }}
      />
    </div>
  );
}

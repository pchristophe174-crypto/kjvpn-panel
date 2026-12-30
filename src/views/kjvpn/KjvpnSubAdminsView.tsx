import { FormEvent, useState } from 'react';
import { Eye, Lock, Pencil, Plus, ShieldCheck, Trash2, UserCog, X } from 'lucide-react';
import type {
  KjvpnState,
  KjvpnSubAdmin,
  KjvpnSubAdminPermissions,
} from '../../types/kjvpn';
import {
  SUBADMIN_PERMISSION_KEYS,
  SUBADMIN_PRESETS,
  computeSubAdminAccessPct,
  daysFromNow,
  formatDateFr,
  uid,
} from '../../lib/kjvpnData';

interface KjvpnSubAdminsViewProps {
  state: KjvpnState;
  onUpdate: (updater: (prev: KjvpnState) => KjvpnState, log?: { op: string; desc: string }) => void;
  onPreviewSubAdmin: (subAdminId: string) => void;
  onNotify: (msg: string) => void;
}

const inputCls =
  'w-full min-h-[40px] rounded-lg bg-[#0B0F14] border border-[#1E293B] px-3 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#10B981]';
const btnPrimary =
  'min-h-[38px] px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer';
const btnGhost =
  'min-h-[34px] px-3 rounded-lg bg-[#0B0F14] hover:bg-[#171F2B] border border-[#1E293B] text-xs font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer';

export function KjvpnSubAdminsView({
  state,
  onUpdate,
  onPreviewSubAdmin,
  onNotify,
}: KjvpnSubAdminsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KjvpnSubAdmin | null>(null);
  const [nom, setNom] = useState('');
  const [identifiant, setIdentifiant] = useState('');
  const [telephone, setTelephone] = useState('');
  const [days, setDays] = useState('30');
  const [perms, setPerms] = useState<KjvpnSubAdminPermissions>({ ...SUBADMIN_PRESETS['80'] });
  const [assignedResellerIds, setAssignedResellerIds] = useState<string[]>([]);

  const activeCount = state.subAdmins.filter((s) => s.statut === 'actif').length;
  const avgAccess =
    state.subAdmins.length > 0
      ? Math.round(
          state.subAdmins.reduce((acc, s) => acc + computeSubAdminAccessPct(s.permissions), 0) /
            state.subAdmins.length
        )
      : 0;
  const delegatedResellers = state.resellers.filter((r) => Boolean(r.subAdminId)).length;

  const openCreate = () => {
    setEditing(null);
    setNom('');
    setIdentifiant('');
    setTelephone('');
    setDays('30');
    setPerms({ ...SUBADMIN_PRESETS['80'] });
    setAssignedResellerIds([]);
    setModalOpen(true);
  };

  const openEdit = (sa: KjvpnSubAdmin) => {
    setEditing(sa);
    setNom(sa.nom);
    setIdentifiant(sa.identifiant);
    setTelephone(sa.telephone);
    setDays(
      String(
        Math.max(1, Math.ceil((new Date(sa.expiration).getTime() - Date.now()) / 86400000))
      )
    );
    setPerms({ ...sa.permissions });
    setAssignedResellerIds(
      state.resellers.filter((r) => r.subAdminId === sa.id).map((r) => r.id)
    );
    setModalOpen(true);
  };

  const togglePerm = (key: keyof KjvpnSubAdminPermissions) => {
    setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleReseller = (id: string) => {
    setAssignedResellerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = nom.trim();
    const cleanId = identifiant.trim().toLowerCase().replace(/\s+/g, '.') || uid('sa');
    const cleanDays = Math.max(1, Math.min(365, Number(days) || 30));
    if (!cleanName) return;

    const targetId = editing?.id || uid('sadm');
    const accessPct = computeSubAdminAccessPct(perms);

    onUpdate(
      (prev) => {
        const nextSubAdmins = editing
          ? prev.subAdmins.map((s) =>
              s.id === editing.id
                ? {
                    ...s,
                    nom: cleanName,
                    identifiant: cleanId,
                    telephone: telephone.trim(),
                    expiration: daysFromNow(cleanDays),
                    permissions: { ...perms },
                  }
                : s
            )
          : [
              {
                id: targetId,
                nom: cleanName,
                identifiant: cleanId,
                telephone: telephone.trim(),
                statut: 'actif' as const,
                expiration: daysFromNow(cleanDays),
                permissions: { ...perms },
                createdAt: new Date().toISOString(),
              },
              ...prev.subAdmins,
            ];

        const nextResellers = prev.resellers.map((r) => {
          if (assignedResellerIds.includes(r.id)) return { ...r, subAdminId: targetId };
          if (r.subAdminId === targetId) return { ...r, subAdminId: null };
          return r;
        });

        return {
          ...prev,
          subAdmins: nextSubAdmins,
          resellers: nextResellers,
        };
      },
      {
        op: editing ? 'Sous-admin modifié' : 'Sous-admin créé',
        desc: `${cleanName} · Accès ${accessPct} %`,
      }
    );

    setModalOpen(false);
    onNotify(
      editing
        ? `Accréditations mises à jour pour ${cleanName} (${accessPct} %).`
        : `Sous-admin ${cleanName} créé (${accessPct} %).`
    );
  };

  const toggleStatus = (sa: KjvpnSubAdmin) => {
    const nextStatus = sa.statut === 'actif' ? 'suspendu' : 'actif';
    onUpdate(
      (prev) => ({
        ...prev,
        subAdmins: prev.subAdmins.map((s) =>
          s.id === sa.id ? { ...s, statut: nextStatus } : s
        ),
      }),
      {
        op: nextStatus === 'actif' ? 'Sous-admin réactivé' : 'Sous-admin suspendu',
        desc: sa.nom,
      }
    );
    onNotify(`${sa.nom} : ${nextStatus === 'actif' ? 'actif' : 'suspendu'}.`);
  };

  const deleteSubAdmin = (sa: KjvpnSubAdmin) => {
    onUpdate(
      (prev) => ({
        ...prev,
        subAdmins: prev.subAdmins.filter((s) => s.id !== sa.id),
        resellers: prev.resellers.map((r) =>
          r.subAdminId === sa.id ? { ...r, subAdminId: null } : r
        ),
        activeSubAdminId:
          prev.activeSubAdminId === sa.id
            ? prev.subAdmins.find((x) => x.id !== sa.id)?.id || ''
            : prev.activeSubAdminId,
      }),
      { op: 'Sous-admin supprimé', desc: sa.nom }
    );
    onNotify(`Sous-admin ${sa.nom} supprimé.`);
  };

  const modalPct = computeSubAdminAccessPct(perms);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#F1F5F9]">Sous-administrateurs</h2>
          <p className="text-sm text-[#94A3B8] mt-1">
            Déléguez la gestion de vos revendeurs avec des droits contrôlés : serveurs, vouchers et campagnes restent bloqués sauf autorisation expresse.
          </p>
        </div>
        <button type="button" onClick={openCreate} className={btnPrimary}>
          <Plus className="w-4 h-4" />
          Nouveau sous-admin
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#121821] border border-[#1E293B] rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Sous-admins actifs</p>
          <p className="text-2xl font-bold text-[#F1F5F9] mt-1 tabular-nums">{activeCount}</p>
        </div>
        <div className="bg-[#121821] border border-[#1E293B] rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Accréditation moyenne</p>
          <p className="text-2xl font-bold text-[#10B981] mt-1 tabular-nums">{avgAccess} %</p>
        </div>
        <div className="bg-[#121821] border border-[#1E293B] rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Revendeurs délégués</p>
          <p className="text-2xl font-bold text-[#F1F5F9] mt-1 tabular-nums">{delegatedResellers}</p>
        </div>
      </div>

      {/* Cards List */}
      <div className="grid grid-cols-1 gap-4">
        {state.subAdmins.length === 0 ? (
          <div className="bg-[#121821] border border-[#1E293B] rounded-2xl p-10 text-center space-y-2">
            <UserCog className="w-8 h-8 text-[#64748B] mx-auto" />
            <p className="text-sm font-medium text-[#F1F5F9]">Aucun sous-administrateur</p>
            <p className="text-xs text-[#94A3B8]">
              Créez un compte sous-admin pour déléguer une partie de vos revendeurs en toute sécurité.
            </p>
          </div>
        ) : (
          state.subAdmins.map((sa) => {
            const pct = computeSubAdminAccessPct(sa.permissions);
            const ownedResellers = state.resellers.filter((r) => r.subAdminId === sa.id);
            const enabledKeys = SUBADMIN_PERMISSION_KEYS.filter((k) => sa.permissions[k.key]);
            const blockedKeys = SUBADMIN_PERMISSION_KEYS.filter((k) => !sa.permissions[k.key]);

            return (
              <div
                key={sa.id}
                className="bg-[#121821] border border-[#1E293B] rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-base font-bold text-[#F1F5F9]">{sa.nom}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          sa.statut === 'actif'
                            ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                            : 'text-[#FCA5A5] bg-[#DC2626]/10 border-[#DC2626]/30'
                        }`}
                      >
                        {sa.statut === 'actif' ? 'Actif' : 'Suspendu'}
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/30 px-2 py-0.5 rounded">
                        Accès {pct} %
                      </span>
                    </div>
                    <p className="text-xs text-[#94A3B8] font-mono">
                      {sa.identifiant} {sa.telephone ? `· ${sa.telephone}` : ''} · Expire le {formatDateFr(sa.expiration)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onPreviewSubAdmin(sa.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#10B981]/12 hover:bg-[#10B981]/20 border border-[#10B981]/40 text-xs font-semibold text-[#10B981] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Aperçu panel
                    </button>
                    <button type="button" onClick={() => openEdit(sa)} className={btnGhost}>
                      <Pencil className="w-3.5 h-3.5" />
                      Droits
                    </button>
                    <button type="button" onClick={() => toggleStatus(sa)} className={btnGhost}>
                      {sa.statut === 'actif' ? 'Suspendre' : 'Réactiver'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSubAdmin(sa)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#0B0F14] hover:bg-[#DC2626]/15 border border-[#1E293B] text-[#FCA5A5] inline-flex items-center cursor-pointer"
                      aria-label={`Supprimer ${sa.nom}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-1.5 rounded-full bg-[#0B0F14] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#059669] to-[#34D399] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-[#94A3B8] inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
                      Autorisés ({enabledKeys.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {enabledKeys.map((k) => (
                        <span
                          key={k.key}
                          className="px-2 py-0.5 rounded bg-[#10B981]/10 border border-[#10B981]/25 text-[#34D399]"
                        >
                          {k.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-[#94A3B8] inline-flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                      Bloqués par Super Admin ({blockedKeys.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {blockedKeys.length === 0 ? (
                        <span className="text-[#64748B]">Aucun module bloqué (100 %).</span>
                      ) : (
                        blockedKeys.map((k) => (
                          <span
                            key={k.key}
                            className="px-2 py-0.5 rounded bg-[#0B0F14] border border-[#1E293B] text-[#64748B]"
                          >
                            {k.label}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#94A3B8] pt-1 border-t border-[#1E293B]">
                  Revendeurs rattachés :{' '}
                  {ownedResellers.length === 0 ? (
                    <span className="text-[#64748B]">aucun pour le moment</span>
                  ) : (
                    <span className="text-[#F1F5F9] font-medium">
                      {ownedResellers.map((r) => r.nom).join(', ')}
                    </span>
                  )}
                </p>
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#05080C]/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#121821] border border-[#1E293B] rounded-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
              <div>
                <h3 className="text-base font-bold text-[#F1F5F9]">
                  {editing ? `Modifier ${editing.nom}` : 'Nouveau sous-administrateur'}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Niveau d’accréditation actuel :{' '}
                  <strong className="text-[#10B981] tabular-nums">{modalPct} %</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#0B0F14] border border-[#1E293B] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">Nom complet</label>
                  <input
                    required
                    value={nom}
                    onChange={(e) => setNom(e.target.value)}
                    placeholder="Ex : Sous-Admin Ouest"
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">Identifiant</label>
                  <input
                    value={identifiant}
                    onChange={(e) => setIdentifiant(e.target.value)}
                    placeholder="ex : coord.ouest"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">Téléphone</label>
                  <input
                    value={telephone}
                    onChange={(e) => setTelephone(e.target.value)}
                    placeholder="+223 ..."
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#CBD5E1]">Durée (jours)</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Preset accreditation buttons */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  Niveaux rapides d’autorisation
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['80', '90', '100'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setPerms({ ...SUBADMIN_PRESETS[level] })}
                      className="min-h-[38px] rounded-lg bg-[#0B0F14] hover:bg-[#10B981]/12 border border-[#1E293B] hover:border-[#10B981]/50 text-xs font-semibold text-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      {level === '80' && 'Standard (60 %)'}
                      {level === '90' && 'Étendu (80 %)'}
                      {level === '100' && 'Complet (100 %)'}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Ou ajustez précisément chaque autorisation ci-dessous :
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SUBADMIN_PERMISSION_KEYS.map((item) => {
                  const checked = perms[item.key];
                  return (
                    <label
                      key={item.key}
                      className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#10B981]/10 border-[#10B981]/45'
                          : 'bg-[#0B0F14] border-[#1E293B]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePerm(item.key)}
                        className="mt-0.5 accent-[#10B981] w-4 h-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                          <span>{item.label}</span>
                          {item.sensitive && (
                            <span className="text-[10px] font-medium text-[#F59E0B]">
                              Sensible
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#94A3B8] leading-snug">
                          {item.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Assign resellers */}
              {state.resellers.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#1E293B]">
                  <span className="text-xs font-medium text-[#CBD5E1]">
                    Revendeurs rattachés à ce sous-admin
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {state.resellers.map((r) => {
                      const selected = assignedResellerIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => toggleReseller(r.id)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]'
                              : 'bg-[#0B0F14] border-[#1E293B] text-[#94A3B8]'
                          }`}
                        >
                          {r.nom}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className={btnGhost}>
                  Annuler
                </button>
                <button type="submit" className={btnPrimary}>
                  {editing ? 'Enregistrer les droits' : 'Créer le sous-admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Subscription, VlessProfile } from '../types/vpn';
import { buildVlessUri } from '../lib/vless';

interface ProfilesViewProps {
  profiles: VlessProfile[];
  subscriptions: Subscription[];
  refreshingSubId: string | null;
  activeProfileId: string | null;
  onSelectProfile: (id: string) => void;
  onCreateProfile: () => void;
  onEditProfile: (profile: VlessProfile) => void;
  onDuplicateProfile: (profile: VlessProfile) => void;
  onDeleteProfile: (id: string) => void;
  onOpenImport: () => void;
  onOpenQr: (profile: VlessProfile) => void;
  onRefreshSubscription: (id: string) => void;
  onDeleteSubscription: (id: string) => void;
}

type SecurityFilter = 'all' | 'reality' | 'tls' | 'alt-transport';

export function ProfilesView({
  profiles,
  subscriptions,
  refreshingSubId,
  activeProfileId,
  onSelectProfile,
  onCreateProfile,
  onEditProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onOpenImport,
  onOpenQr,
  onRefreshSubscription,
  onDeleteSubscription,
}: ProfilesViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SecurityFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filter === 'reality' && p.security !== 'reality') return false;
      if (filter === 'tls' && p.security !== 'tls') return false;
      if (filter === 'alt-transport' && p.transport === 'tcp') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.transport.toLowerCase().includes(q) ||
        p.sni.toLowerCase().includes(q)
      );
    });
  }, [profiles, search, filter]);

  const handleCopyUri = async (profile: VlessProfile) => {
    try {
      await navigator.clipboard.writeText(buildVlessUri(profile));
      setCopiedId(profile.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F1F5F9] tracking-tight">Profils VLESS</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Importez des liens <code className="font-mono text-xs text-[#CBD5E1]">vless://</code>, gérez vos nœuds Reality / TLS et partagez-les par QR code vers Android.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenImport}
            className="min-h-[44px] px-4 rounded-xl bg-[#121821] hover:bg-[#18212D] border border-[#222D3D] text-sm font-medium text-[#E2E8F0] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Upload className="w-4 h-4" />
            Importer URI
          </button>
          <button
            type="button"
            onClick={onCreateProfile}
            className="min-h-[44px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-semibold flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nouveau
          </button>
        </div>
      </div>

      {/* Search + filter tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un serveur, pays, SNI…"
            className="w-full min-h-[44px] rounded-xl bg-[#121821] border border-[#222D3D] pl-10 pr-4 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#121821] border border-[#222D3D] rounded-xl overflow-x-auto">
          {(
            [
              { id: 'all', label: `Tous (${profiles.length})` },
              { id: 'reality', label: 'Reality' },
              { id: 'tls', label: 'TLS' },
              { id: 'alt-transport', label: 'WS / gRPC' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filter === tab.id
                  ? 'bg-[#18212D] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Profiles list */}
      {filteredProfiles.length === 0 ? (
        <div className="bg-[#121821] border border-[#222D3D] rounded-2xl p-10 text-center space-y-3">
          <p className="text-base font-semibold text-[#F1F5F9]">Aucun profil trouvé</p>
          <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
            Modifiez vos critères de recherche ou importez un lien <code className="font-mono text-xs">vless://</code> valide.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilter('all');
              }}
              className="min-h-[44px] px-4 rounded-xl bg-[#18212D] text-sm font-medium text-[#E2E8F0]"
            >
              Réinitialiser le filtre
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredProfiles.map((profile) => {
            const isActive = activeProfileId === profile.id;
            return (
              <article
                key={profile.id}
                className={`bg-[#121821] border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isActive ? 'border-[#10B981]/60' : 'border-[#222D3D] hover:border-[#334155]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-mono font-semibold shrink-0 border ${
                          isActive
                            ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                            : 'bg-[#0B0F14] border-[#222D3D] text-[#94A3B8]'
                        }`}
                      >
                        {profile.countryCode}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-[#F1F5F9] truncate">
                          {profile.name}
                        </h2>
                        <p className="text-xs text-[#94A3B8] truncate">
                          {profile.transport.toUpperCase()}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {profile.security.toUpperCase()}
                          {profile.flow ? (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              Vision
                            </>
                          ) : null}
                          {profile.isDemo ? (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              Exemple
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProfile(profile.id)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        isActive
                          ? 'bg-[#10B981] text-[#04130E]'
                          : 'bg-[#18212D] text-[#E2E8F0] hover:bg-[#222D3D]'
                      }`}
                    >
                      {isActive ? 'Sélectionné' : 'Utiliser'}
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[#1E293B] grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div className="min-w-0">
                      <span className="text-[#64748B]">Serveur : </span>
                      <span className="font-mono text-[#CBD5E1] break-all">
                        {profile.address}:{profile.port}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[#64748B]">
                        {profile.transport === 'ws' || profile.transport === 'httpupgrade' || profile.transport === 'xhttp'
                          ? 'Host : '
                          : 'SNI : '}
                      </span>
                      <span className="font-mono text-[#CBD5E1] truncate inline-block max-w-full align-bottom">
                        {profile.transport === 'ws' || profile.transport === 'httpupgrade' || profile.transport === 'xhttp'
                          ? profile.host || profile.sni || '—'
                          : profile.sni || '—'}
                      </span>
                    </div>
                    {(profile.transport === 'ws' || profile.transport === 'httpupgrade' || profile.transport === 'xhttp') && (
                      <div className="min-w-0 col-span-2">
                        <span className="text-[#64748B]">Path : </span>
                        <span className="font-mono text-[#CBD5E1] break-all">
                          {profile.path || '/'}
                        </span>
                      </div>
                    )}
                    <div className="min-w-0 col-span-2">
                      <span className="text-[#64748B]">UUID : </span>
                      <span className="font-mono text-[#94A3B8] tabular-nums">
                        {profile.uuid.slice(0, 18)}…{profile.uuid.slice(-4)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action bar */}
                <div className="pt-3 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenQr(profile)}
                      title="Afficher le QR code"
                      className="min-h-[40px] px-2.5 rounded-lg text-xs text-[#CBD5E1] hover:bg-[#18212D] flex items-center gap-1.5 transition-colors"
                    >
                      <QrCode className="w-4 h-4" />
                      QR
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyUri(profile)}
                      title="Copier le lien vless://"
                      className="min-h-[40px] px-2.5 rounded-lg text-xs text-[#CBD5E1] hover:bg-[#18212D] flex items-center gap-1.5 transition-colors"
                    >
                      {copiedId === profile.id ? (
                        <Check className="w-4 h-4 text-[#10B981]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      {copiedId === profile.id ? 'Copié' : 'URI'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateProfile(profile)}
                      className="min-h-[40px] px-2.5 rounded-lg text-xs text-[#CBD5E1] hover:bg-[#18212D] transition-colors"
                    >
                      Dupliquer
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditProfile(profile)}
                      aria-label={`Modifier ${profile.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#18212D] flex items-center justify-center transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(profile.id)}
                      disabled={profiles.length <= 1}
                      aria-label={`Supprimer ${profile.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Subscriptions section */}
      <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">Abonnements par URL</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Actualisez une liste distante de nœuds VLESS sans dupliquer les profils existants.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenImport}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-xs font-medium text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto transition-colors"
          >
            <Link2 className="w-3.5 h-3.5 text-[#10B981]" />
            Ajouter une URL
          </button>
        </div>

        {subscriptions.length === 0 ? (
          <p className="text-xs text-[#64748B] py-2">
            Aucun abonnement enregistré. Cliquez sur « Importer URI » puis choisissez l’onglet « URL d’abonnement ».
          </p>
        ) : (
          <div className="divide-y divide-[#1E293B]">
            {subscriptions.map((sub) => {
              const isRefreshing = refreshingSubId === sub.id;
              return (
                <div
                  key={sub.id}
                  className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F1F5F9] truncate">{sub.name}</p>
                    <p className="mt-0.5 text-xs font-mono text-[#64748B] truncate">{sub.url}</p>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      {sub.nodeCount} nœud{sub.nodeCount > 1 ? 's' : ''}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {sub.lastUpdated
                        ? `Mis à jour le ${new Date(sub.lastUpdated).toLocaleDateString('fr-FR')}`
                        : 'Jamais actualisé'}
                    </p>
                    {sub.lastError && (
                      <p className="mt-1 text-xs text-[#FCA5A5]">{sub.lastError}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRefreshSubscription(sub.id)}
                      disabled={isRefreshing}
                      className="min-h-[38px] px-3 rounded-lg bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-xs font-medium text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                      {isRefreshing ? 'Actualisation…' : 'Actualiser'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSubscription(sub.id)}
                      aria-label={`Supprimer l'abonnement ${sub.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

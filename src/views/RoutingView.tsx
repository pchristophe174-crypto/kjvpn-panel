import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { CustomRoutingRule, RoutingConfig, RoutingMode, SplitTunnelMode } from '../types/vpn';
import { DNS_PRESETS } from '../lib/defaults';

interface RoutingViewProps {
  routing: RoutingConfig;
  onChange: (next: RoutingConfig) => void;
}

export function RoutingView({ routing, onChange }: RoutingViewProps) {
  const [appQuery, setAppQuery] = useState('');
  const [newPkg, setNewPkg] = useState('');
  const [newPkgLabel, setNewPkgLabel] = useState('');

  const [ruleType, setRuleType] = useState<'domain' | 'ip'>('domain');
  const [ruleValue, setRuleValue] = useState('');
  const [ruleOutbound, setRuleOutbound] = useState<'direct' | 'proxy' | 'block'>('direct');
  const [ruleLabel, setRuleLabel] = useState('');

  const filteredApps = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    if (!q) return routing.apps;
    return routing.apps.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [routing.apps, appQuery]);

  const selectedAppCount = routing.apps.filter((a) => a.selected).length;

  const toggleApp = (packageName: string) => {
    onChange({
      ...routing,
      apps: routing.apps.map((app) =>
        app.packageName === packageName ? { ...app, selected: !app.selected } : app
      ),
    });
  };

  const handleAddApp = (e: React.FormEvent) => {
    e.preventDefault();
    const pkg = newPkg.trim();
    if (!pkg || !pkg.includes('.')) return;
    if (routing.apps.some((a) => a.packageName === pkg)) return;
    onChange({
      ...routing,
      apps: [
        {
          packageName: pkg,
          label: newPkgLabel.trim() || pkg.split('.').pop() || pkg,
          category: 'Personnalisée',
          selected: true,
          isCustom: true,
        },
        ...routing.apps,
      ],
    });
    setNewPkg('');
    setNewPkgLabel('');
  };

  const handleRemoveCustomApp = (packageName: string) => {
    onChange({
      ...routing,
      apps: routing.apps.filter((a) => a.packageName !== packageName),
    });
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const value = ruleValue.trim();
    if (!value) return;
    const rule: CustomRoutingRule = {
      id: `rule_${Date.now()}`,
      type: ruleType,
      value,
      outbound: ruleOutbound,
      label: ruleLabel.trim() || value,
    };
    onChange({
      ...routing,
      mode: 'custom',
      customRules: [...routing.customRules, rule],
    });
    setRuleValue('');
    setRuleLabel('');
  };

  const handleDeleteRule = (id: string) => {
    onChange({
      ...routing,
      customRules: routing.customRules.filter((r) => r.id !== id),
    });
  };

  const handleSelectDnsPreset = (preset: keyof typeof DNS_PRESETS) => {
    onChange({
      ...routing,
      dnsPreset: preset,
      remoteDns: preset === 'custom' ? routing.remoteDns : DNS_PRESETS[preset].remoteDns,
    });
  };

  const inputClass =
    'w-full min-h-[42px] rounded-xl bg-[#0B0F14] border border-[#222D3D] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#10B981]/50 focus:border-[#10B981]';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F1F5F9] tracking-tight">Routage & Split Tunneling</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Les choix ci-dessous sont injectés directement dans le fichier <code className="font-mono text-xs text-[#CBD5E1]">config.json</code> Xray et dans <code className="font-mono text-xs text-[#CBD5E1]">VlessVpnService.kt</code>.
        </p>
      </div>

      {/* Mode de routage + DNS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">Mode de routage Xray</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Définit quel trafic passe dans le tunnel VLESS ou sort en direct.
            </p>
          </div>

          <div className="space-y-2.5">
            {(
              [
                {
                  id: 'global',
                  title: 'Tout le trafic (Global)',
                  desc: 'Redirige 100 % des connexions TCP/UDP via le serveur VLESS.',
                },
                {
                  id: 'bypass-lan',
                  title: 'Contourner le réseau local (LAN)',
                  desc: 'Garde les IP privées (192.168.x.x, box, imprimantes) en direct.',
                },
                {
                  id: 'custom',
                  title: 'Règles personnalisées',
                  desc: 'Applique vos règles de domaines et d’IP ci-dessous en plus du LAN.',
                },
              ] as { id: RoutingMode; title: string; desc: string }[]
            ).map((item) => {
              const active = routing.mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChange({ ...routing, mode: item.id })}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    active
                      ? 'bg-[#10B981]/10 border-[#10B981]/50'
                      : 'bg-[#0B0F14] border-[#222D3D] hover:border-[#334155]'
                  }`}
                >
                  <span className="block text-sm font-semibold text-[#F1F5F9]">{item.title}</span>
                  <span className="block mt-1 text-xs text-[#94A3B8]">{item.desc}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#222D3D] space-y-3">
            <label className="flex items-center justify-between gap-4 cursor-pointer min-h-[40px]">
              <div>
                <span className="block text-sm font-medium text-[#F1F5F9]">Bloquer publicités et traceurs</span>
                <span className="block text-xs text-[#94A3B8]">Règle geosite:category-ads-all → blackhole</span>
              </div>
              <input
                type="checkbox"
                checked={routing.blockAds}
                onChange={(e) => onChange({ ...routing, blockAds: e.target.checked })}
                className="w-5 h-5 accent-[#10B981] shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer min-h-[40px]">
              <div>
                <span className="block text-sm font-medium text-[#F1F5F9]">Activer FakeDNS</span>
                <span className="block text-xs text-[#94A3B8]">Accélère la résolution des noms sur Android</span>
              </div>
              <input
                type="checkbox"
                checked={routing.fakeDns}
                onChange={(e) => onChange({ ...routing, fakeDns: e.target.checked })}
                className="w-5 h-5 accent-[#10B981] shrink-0"
              />
            </label>
          </div>
        </section>

        {/* DNS Sécurisé */}
        <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">DNS chiffré (DoH / DoT)</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Évite les fuites DNS de l’opérateur mobile Android.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(Object.keys(DNS_PRESETS) as (keyof typeof DNS_PRESETS)[]).map((key) => {
              const active = routing.dnsPreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectDnsPreset(key)}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap truncate ${
                    active
                      ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                      : 'bg-[#0B0F14] border-[#222D3D] text-[#CBD5E1] hover:border-[#334155]'
                  }`}
                >
                  {DNS_PRESETS[key].label}
                </button>
              );
            })}
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="remote-dns" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Serveur DNS distant (dans le tunnel)
              </label>
              <input
                id="remote-dns"
                type="text"
                value={routing.remoteDns}
                onChange={(e) =>
                  onChange({ ...routing, dnsPreset: 'custom', remoteDns: e.target.value })
                }
                placeholder="https+local://1.1.1.1/dns-query"
                className={`${inputClass} font-mono text-xs`}
              />
            </div>

            <div>
              <label htmlFor="local-dns" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Serveur DNS local (domaines privés)
              </label>
              <input
                id="local-dns"
                type="text"
                value={routing.localDns}
                onChange={(e) => onChange({ ...routing, localDns: e.target.value })}
                placeholder="1.1.1.1"
                className={`${inputClass} font-mono text-xs`}
              />
            </div>

            <p className="text-xs text-[#64748B] leading-relaxed">
              {DNS_PRESETS[routing.dnsPreset].detail}
            </p>
          </div>
        </section>
      </div>

      {/* Android Split Tunneling */}
      <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">Split Tunneling Android</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {selectedAppCount} application{selectedAppCount > 1 ? 's' : ''} sélectionnée{selectedAppCount > 1 ? 's' : ''} · Génère <code className="font-mono text-[#CBD5E1]">addDisallowedApplication</code> ou <code className="font-mono text-[#CBD5E1]">addAllowedApplication</code>
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0B0F14] border border-[#222D3D] rounded-xl shrink-0">
            {(
              [
                { id: 'off', label: 'Désactivé' },
                { id: 'exclude', label: 'Exclure' },
                { id: 'include', label: 'Inclure' },
              ] as { id: SplitTunnelMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...routing, splitTunnelMode: opt.id })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  routing.splitTunnelMode === opt.id
                    ? 'bg-[#18212D] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={appQuery}
              onChange={(e) => setAppQuery(e.target.value)}
              placeholder="Filtrer les applications…"
              className={`${inputClass} pl-10`}
            />
          </div>

          <form onSubmit={handleAddApp} className="lg:col-span-7 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newPkgLabel}
              onChange={(e) => setNewPkgLabel(e.target.value)}
              placeholder="Nom (ex. Signal)"
              className={`${inputClass} sm:w-40`}
            />
            <input
              type="text"
              value={newPkg}
              onChange={(e) => setNewPkg(e.target.value)}
              placeholder="Paquet (ex. org.thoughtcrime.securesms)"
              className={`${inputClass} flex-1 font-mono text-xs`}
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-[#18212D] hover:bg-[#222D3D] border border-[#2A3749] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Ajouter
            </button>
          </form>
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 transition-opacity ${
            routing.splitTunnelMode === 'off' ? 'opacity-45 pointer-events-none' : ''
          }`}
        >
          {filteredApps.map((app) => (
            <div
              key={app.packageName}
              className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                app.selected
                  ? 'bg-[#10B981]/10 border-[#10B981]/45'
                  : 'bg-[#0B0F14] border-[#222D3D] hover:border-[#334155]'
              }`}
            >
              <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={app.selected}
                  onChange={() => toggleApp(app.packageName)}
                  className="w-4 h-4 accent-[#10B981] shrink-0"
                />
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-[#F1F5F9] truncate">
                    {app.label}
                  </span>
                  <span className="block text-[11px] font-mono text-[#64748B] truncate">
                    {app.packageName}
                  </span>
                </div>
              </label>
              {app.isCustom && (
                <button
                  type="button"
                  onClick={() => handleRemoveCustomApp(app.packageName)}
                  aria-label={`Retirer ${app.label}`}
                  className="min-h-[36px] min-w-[36px] rounded-lg text-[#64748B] hover:text-[#EF4444] flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Custom Domain / IP Rules */}
      <section className="bg-[#121821] border border-[#222D3D] rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">Règles de routage personnalisées</h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Compilées dans <code className="font-mono text-[#CBD5E1]">routing.rules</code> du fichier Xray JSON.
          </p>
        </div>

        <form onSubmit={handleAddRule} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <select
            value={ruleType}
            onChange={(e) => setRuleType(e.target.value as 'domain' | 'ip')}
            className={`${inputClass} md:col-span-2`}
          >
            <option value="domain">Domaine</option>
            <option value="ip">IP / CIDR</option>
          </select>
          <input
            type="text"
            value={ruleValue}
            onChange={(e) => setRuleValue(e.target.value)}
            placeholder={ruleType === 'domain' ? 'domain:exemple.fr ou geosite:...' : 'geoip:fr ou 10.0.0.0/8'}
            className={`${inputClass} md:col-span-4 font-mono text-xs`}
          />
          <input
            type="text"
            value={ruleLabel}
            onChange={(e) => setRuleLabel(e.target.value)}
            placeholder="Libellé (optionnel)"
            className={`${inputClass} md:col-span-3`}
          />
          <select
            value={ruleOutbound}
            onChange={(e) => setRuleOutbound(e.target.value as 'direct' | 'proxy' | 'block')}
            className={`${inputClass} md:col-span-2`}
          >
            <option value="direct">Direct</option>
            <option value="proxy">Proxy VLESS</option>
            <option value="block">Bloquer</option>
          </select>
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#04130E] text-sm font-semibold md:col-span-1 flex items-center justify-center"
            aria-label="Ajouter la règle"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        <div className="divide-y divide-[#1E293B]">
          {routing.customRules.length === 0 ? (
            <p className="py-4 text-xs text-[#64748B]">Aucune règle personnalisée configurée.</p>
          ) : (
            routing.customRules.map((rule) => (
              <div
                key={rule.id}
                className="py-3 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-[#F1F5F9] truncate">
                    {rule.label}
                  </span>
                  <span className="block text-xs text-[#94A3B8] font-mono truncate">
                    {rule.type} · {rule.value}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-xs font-medium ${
                      rule.outbound === 'proxy'
                        ? 'text-[#10B981]'
                        : rule.outbound === 'block'
                          ? 'text-[#EF4444]'
                          : 'text-[#CBD5E1]'
                    }`}
                  >
                    {rule.outbound === 'proxy'
                      ? 'Proxy VLESS'
                      : rule.outbound === 'block'
                        ? 'Bloquer'
                        : 'Direct'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule.id)}
                    aria-label={`Supprimer ${rule.label}`}
                    className="min-h-[38px] min-w-[38px] rounded-lg text-[#64748B] hover:text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

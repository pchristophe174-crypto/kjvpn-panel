import { useMemo, useState } from 'react';
import type {
  KjvpnAdminPage,
  KjvpnResellerPage,
  KjvpnRole,
  KjvpnState,
  KjvpnVlessAccount,
} from '../../types/kjvpn';
import {
  formatDataSmart,
  formatDateFr,
  formatFcfa,
  formatGo,
  formatSpeedKbps,
  getSubscriptionStatus,
} from '../../lib/kjvpnData';

interface KjvpnDashboardViewProps {
  role: KjvpnRole;
  isSuperAdmin?: boolean;
  allVlessAccounts?: KjvpnVlessAccount[];
  state: KjvpnState;
  onNavigateAdmin: (page: KjvpnAdminPage) => void;
  onNavigateReseller: (page: KjvpnResellerPage) => void;
}

function getAccountUsedGo(account: KjvpnVlessAccount): number {
  const fromQuota = Math.max(0, Number(account.quotaUsedGo) || 0);
  const fromLines =
    account.lines && account.lines.length > 0
      ? account.lines.reduce((sum, line) => sum + Math.max(0, Number(line.usedGo) || 0), 0)
      : 0;
  return Math.max(fromQuota, fromLines);
}

export function KjvpnDashboardView({
  role,
  isSuperAdmin = false,
  allVlessAccounts,
  state,
  onNavigateAdmin,
  onNavigateReseller,
}: KjvpnDashboardViewProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeReseller = useMemo(
    () => state.resellers.find((r) => r.id === state.activeResellerId) || state.resellers[0],
    [state.resellers, state.activeResellerId]
  );

  // Admin KPI calculations
  const monthlyRevenueFcfa = useMemo(() => {
    const voucherSum = state.vouchers
      .filter((v) => v.statut === 'utilise' || v.statut === 'disponible')
      .reduce((acc, v) => acc + v.prixFcfa, 0);
    const subSum = state.subscriptions.reduce((acc, s) => {
      const plan = state.plans.find((p) => p.id === s.planId);
      return acc + (plan?.prixFcfa || 0);
    }, 0);
    return voucherSum + subSum;
  }, [state.vouchers, state.subscriptions, state.plans]);

  const activeClientsCount = useMemo(
    () => state.clients.filter((c) => c.statut === 'actif').length,
    [state.clients]
  );

  const availableVouchersCount = useMemo(
    () => state.vouchers.filter((v) => v.statut === 'disponible').length,
    [state.vouchers]
  );

  const onlineServersCount = useMemo(
    () => state.servers.filter((s) => s.enLigne).length,
    [state.servers]
  );

  // Super Admin real-time consumption breakdown (always vs Illimité)
  const consumptionStats = useMemo(() => {
    const accounts = allVlessAccounts ?? state.vlessAccounts ?? [];
    let subAdminUsedGo = 0;
    let resellerUsedGo = 0;
    let directUsedGo = 0;
    let subAdminAccounts = 0;
    let resellerAccounts = 0;
    let onlineCount = 0;
    let totalSpeedKbps = 0;

    for (const acc of accounts) {
      const used = getAccountUsedGo(acc);
      if (acc.ownerRole === 'subadmin') {
        subAdminUsedGo += used;
        subAdminAccounts += 1;
      } else if (acc.ownerRole === 'reseller') {
        resellerUsedGo += used;
        resellerAccounts += 1;
      } else {
        directUsedGo += used;
      }

      const lineOnline = Boolean(acc.lines?.some((l) => l.online));
      if (acc.online || lineOnline) {
        onlineCount += 1;
      }

      const accSpeed =
        Number(acc.speedKbps) ||
        (acc.lines ? acc.lines.reduce((s, l) => s + (Number(l.speedKbps) || 0), 0) : 0);
      totalSpeedKbps += Math.max(0, accSpeed);
    }

    const totalUsedGo = directUsedGo + subAdminUsedGo + resellerUsedGo;
    return {
      subAdminUsedGo,
      resellerUsedGo,
      directUsedGo,
      totalUsedGo,
      subAdminAccounts,
      resellerAccounts,
      totalAccounts: accounts.length,
      onlineCount,
      totalSpeedKbps,
    };
  }, [allVlessAccounts, state.vlessAccounts]);

  // Reseller KPI calculations
  const resellerClients = useMemo(
    () =>
      activeReseller
        ? state.clients.filter((c) => c.resellerId === activeReseller.id)
        : [],
    [state.clients, activeReseller]
  );

  const resellerSubs = useMemo(
    () =>
      activeReseller
        ? state.subscriptions.filter((s) => s.resellerId === activeReseller.id)
        : [],
    [state.subscriptions, activeReseller]
  );

  const resellerRemainingGo = activeReseller
    ? Math.max(0, activeReseller.quotaTotalGo - activeReseller.quotaUtiliseGo)
    : 0;

  const resellerActiveSubs = resellerSubs.filter((s) => {
    const c = state.clients.find((cl) => cl.id === s.clientId);
    return getSubscriptionStatus(s, c?.statut) === 'Actif';
  }).length;

  const resellerAlertCount = resellerSubs.filter((s) => {
    const daysLeft = (new Date(s.expiration).getTime() - Date.now()) / 86400000;
    return s.quotaRestantGo <= 2 || daysLeft <= 3;
  }).length;

  // Smooth SVG area chart geometry
  const series = state.bandwidthSeries;
  const chartGeom = useMemo(() => {
    const width = 960;
    const height = 210;
    const padTop = 18;
    const padBottom = 26;
    const padX = 16;
    const rawPeak = series.length > 0 ? Math.max(...series.map((p) => p.go)) : 0;
    const maxVal = Math.max(0.005, rawPeak) * 1.18;
    const usableW = width - padX * 2;
    const usableH = height - padTop - padBottom;

    const pts = series.map((p, idx) => {
      const x =
        series.length <= 1
          ? width / 2
          : padX + (idx / (series.length - 1)) * usableW;
      const y = padTop + usableH - (p.go / maxVal) * usableH;
      return { x, y, ...p };
    });

    const linePath = pts
      .map((pt, i) => {
        if (i === 0) return `M ${pt.x} ${pt.y}`;
        const prev = pts[i - 1];
        const cx = (prev.x + pt.x) / 2;
        return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
      })
      .join(' ');

    const areaPath =
      pts.length > 1
        ? `${linePath} L ${pts[pts.length - 1].x} ${height - padBottom} L ${pts[0].x} ${height - padBottom} Z`
        : pts.length === 1
          ? `M ${pts[0].x - 36} ${height - padBottom} L ${pts[0].x - 36} ${pts[0].y} L ${pts[0].x + 36} ${pts[0].y} L ${pts[0].x + 36} ${height - padBottom} Z`
          : '';

    return { width, height, padBottom, pts, linePath, areaPath };
  }, [series]);

  const totalBandwidthGo = useMemo(
    () => series.reduce((acc, p) => acc + p.go, 0),
    [series]
  );

  const peakGo = useMemo(
    () => (series.length > 0 ? Math.max(...series.map((s) => s.go)) : 0),
    [series]
  );

  const kpis =
    role === 'admin'
      ? [
          {
            label: 'Revenus mensuels',
            value: formatFcfa(monthlyRevenueFcfa),
            onClick: () => onNavigateAdmin('subscriptions'),
          },
          {
            label: 'Clients actifs',
            value: activeClientsCount.toLocaleString('fr-FR'),
            onClick: () => onNavigateAdmin('clients'),
          },
          {
            label: 'Vouchers disponibles',
            value: availableVouchersCount.toLocaleString('fr-FR'),
            onClick: () => onNavigateAdmin('vouchers'),
          },
          {
            label: 'Serveurs en ligne',
            value: `${onlineServersCount} / ${state.servers.length}`,
            onClick: () => onNavigateAdmin('servers'),
          },
        ]
      : [
          {
            label: 'Quota disponible',
            value: formatDataSmart(resellerRemainingGo),
            onClick: () => onNavigateReseller('distribute'),
          },
          {
            label: 'Mes clients',
            value: resellerClients.length.toLocaleString('fr-FR'),
            onClick: () => onNavigateReseller('clients'),
          },
          {
            label: 'Abonnements actifs',
            value: resellerActiveSubs.toLocaleString('fr-FR'),
            onClick: () => onNavigateReseller('subscriptions'),
          },
          {
            label: 'Alertes en cours',
            value: resellerAlertCount.toLocaleString('fr-FR'),
            onClick: () => onNavigateReseller('alerts'),
          },
        ];

  const hoveredPoint = hoveredIdx !== null ? chartGeom.pts[hoveredIdx] : null;

  return (
    <div className="space-y-6">
      {/* Unboxed 4-column KPI strip separated by hairline dividers */}
      <section
        aria-label="Indicateurs clés"
        className="grid grid-cols-2 lg:grid-cols-4 py-2 sm:py-3 border-b border-[#1E293B]"
      >
        {kpis.map((kpi, idx) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className={`group text-center px-3 py-3 sm:py-4 transition-colors hover:bg-[#121821]/70 rounded-lg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981] ${
              idx > 0 ? 'lg:border-l lg:border-[#1E293B]' : ''
            } ${idx % 2 === 1 ? 'border-l border-[#1E293B] lg:border-l' : ''}`}
          >
            <div className="text-xs text-[#94A3B8] mb-1.5">{kpi.label}</div>
            <div className="text-xl sm:text-2xl font-bold text-[#F1F5F9] tabular-nums tracking-tight group-hover:text-[#10B981] transition-colors">
              {kpi.value}
            </div>
          </button>
        ))}
      </section>

      {/* Super Admin consumption cards vs Illimité */}
      {isSuperAdmin && (
        <section
          aria-label="Consommation globale des données"
          className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <button
            type="button"
            onClick={() => onNavigateAdmin('subadmins')}
            className="group text-left rounded-2xl bg-[#121821] border border-[#1E293B] hover:border-[#334155] p-5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs text-[#94A3B8]">Consommé · Sous-Admins</span>
              <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                {consumptionStats.subAdminAccounts} compte{consumptionStats.subAdminAccounts > 1 ? 's' : ''}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#F1F5F9] tabular-nums tracking-tight group-hover:text-[#10B981] transition-colors">
                {formatDataSmart(consumptionStats.subAdminUsedGo)}
              </span>
              <span className="text-xs font-medium text-[#64748B]">/ Illimité</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateAdmin('resellers')}
            className="group text-left rounded-2xl bg-[#121821] border border-[#1E293B] hover:border-[#334155] p-5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs text-[#94A3B8]">Consommé · Revendeurs</span>
              <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                {consumptionStats.resellerAccounts} compte{consumptionStats.resellerAccounts > 1 ? 's' : ''}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#F1F5F9] tabular-nums tracking-tight group-hover:text-[#10B981] transition-colors">
                {formatDataSmart(consumptionStats.resellerUsedGo)}
              </span>
              <span className="text-xs font-medium text-[#64748B]">/ Illimité</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateAdmin('vlessAccounts')}
            className="group text-left rounded-2xl bg-[#121821] border border-[#10B981]/30 hover:border-[#10B981]/60 p-5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs text-[#CBD5E1] font-medium">Total consommé</span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-[#10B981]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    consumptionStats.onlineCount > 0
                      ? 'bg-[#10B981] animate-pulse'
                      : 'bg-[#475569]'
                  }`}
                />
                <span className={consumptionStats.onlineCount > 0 ? 'text-[#10B981]' : 'text-[#64748B]'}>
                  {consumptionStats.onlineCount} en ligne
                  {consumptionStats.totalSpeedKbps > 0
                    ? ` · ${formatSpeedKbps(consumptionStats.totalSpeedKbps)}`
                    : ''}
                </span>
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#10B981] tabular-nums tracking-tight">
                {formatDataSmart(consumptionStats.totalUsedGo)}
              </span>
              <span className="text-xs font-medium text-[#64748B]">/ Illimité</span>
            </div>
            {consumptionStats.directUsedGo > 0 && (
              <div className="mt-1.5 text-[11px] text-[#64748B] tabular-nums">
                Inclut {formatDataSmart(consumptionStats.directUsedGo)} directs Super Admin
              </div>
            )}
          </button>
        </section>
      )}

      {/* Bandwidth Consumption Area Chart */}
      <section className="rounded-2xl bg-[#121821] border border-[#1E293B] p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Bande passante consommée
            </h2>
            <p className="text-xs text-[#94A3B8]">
              {hoveredPoint
                ? `${hoveredPoint.label} · ${formatDataSmart(hoveredPoint.go)}`
                : `Cumul ${series.length > 0 ? `${series.length} jour${series.length > 1 ? 's' : ''}` : '30 derniers jours'} · ${formatDataSmart(totalBandwidthGo)}`}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#10B981]">
            {hoveredPoint ? formatDataSmart(hoveredPoint.go) : `Pic ${formatDataSmart(peakGo)}`}
          </span>
        </div>

        <div className="w-full overflow-hidden">
          {series.length === 0 ? (
            <div className="h-[160px] flex items-center justify-center rounded-xl border border-dashed border-[#1E293B] text-xs text-[#64748B]">
              Aucune donnée historique pour le moment.
            </div>
          ) : (
          <svg
            viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
            className="w-full h-[180px] sm:h-[210px] block"
            role="img"
            aria-label="Courbe de bande passante consommée sur 30 jours"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="kjvpnEmeraldFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal reference lines */}
            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = 18 + (chartGeom.height - 44) * ratio;
              return (
                <line
                  key={ratio}
                  x1="16"
                  x2={chartGeom.width - 16}
                  y1={y}
                  y2={y}
                  stroke="#1E293B"
                  strokeWidth="1"
                />
              );
            })}

            {chartGeom.areaPath && (
              <path d={chartGeom.areaPath} fill="url(#kjvpnEmeraldFill)" />
            )}
            {chartGeom.linePath && (
              <path
                d={chartGeom.linePath}
                fill="none"
                stroke="#10B981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive vertical crosshair & hover dot */}
            {hoveredPoint && (
              <>
                <line
                  x1={hoveredPoint.x}
                  x2={hoveredPoint.x}
                  y1={14}
                  y2={chartGeom.height - chartGeom.padBottom}
                  stroke="#334155"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <circle
                  cx={hoveredPoint.x}
                  cy={hoveredPoint.y}
                  r="4.5"
                  fill="#0B0F14"
                  stroke="#10B981"
                  strokeWidth="2.5"
                />
              </>
            )}

            {/* X-axis day labels, points & hover hit zones */}
            {chartGeom.pts.map((pt, i) => (
              <g key={`${pt.label}-${i}`}>
                <rect
                  x={pt.x - 28}
                  y={0}
                  width={56}
                  height={chartGeom.height}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(i)}
                />
                {(chartGeom.pts.length <= 12 || hoveredIdx === i) && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredIdx === i ? 5 : 4}
                    fill={hoveredIdx === i ? '#10B981' : '#0B0F14'}
                    stroke="#10B981"
                    strokeWidth="2.5"
                  />
                )}
                {(chartGeom.pts.length <= 10 || i % 2 === 0 || i === chartGeom.pts.length - 1) && (
                  <text
                    x={pt.x}
                    y={chartGeom.height - 6}
                    textAnchor="middle"
                    fill={hoveredIdx === i ? '#E2E8F0' : '#64748B'}
                    fontSize="11"
                    className="font-mono"
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
          )}
        </div>
      </section>

      {/* Bottom high-density flat table */}
      {role === 'admin' ? (
        <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#1E293B] flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Serveurs et revendeurs récents
            </h2>
            <button
              type="button"
              onClick={() => onNavigateAdmin('servers')}
              className="text-xs font-medium text-[#10B981] hover:text-[#34D399] whitespace-nowrap shrink-0 transition-colors"
            >
              Gérer les serveurs
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-5 sm:px-6">Nom</th>
                  <th className="py-3 px-4">Domaine / Identifiant</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Charge</th>
                  <th className="py-3 px-4">Expiration</th>
                  <th className="py-3 px-5 sm:px-6 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {state.servers.slice(0, 4).map((srv) => (
                  <tr
                    key={srv.id}
                    onClick={() => onNavigateAdmin('servers')}
                    className="hover:bg-[#171F2B] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5 sm:px-6 font-medium text-[#F1F5F9] whitespace-nowrap">
                      {srv.nom}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                      {srv.domaine}
                    </td>
                    <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">
                      {srv.typeLabel}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {srv.chargePct} %
                    </td>
                    <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatDateFr(srv.expiration)}
                    </td>
                    <td className="py-3 px-5 sm:px-6 text-right whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          srv.enLigne ? 'text-[#10B981]' : 'text-[#DC2626]'
                        }`}
                      >
                        {srv.enLigne ? 'En ligne' : 'Hors ligne'}
                      </span>
                    </td>
                  </tr>
                ))}

                {state.resellers.slice(0, 3).map((res) => {
                  const pct =
                    res.quotaTotalGo > 0
                      ? Math.min(100, Math.round((res.quotaUtiliseGo / res.quotaTotalGo) * 100))
                      : 0;
                  return (
                    <tr
                      key={res.id}
                      onClick={() => onNavigateAdmin('resellers')}
                      className="hover:bg-[#171F2B] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 sm:px-6 font-medium text-[#F1F5F9] whitespace-nowrap">
                        {res.nom}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#CBD5E1] whitespace-nowrap">
                        {res.identifiant}
                      </td>
                      <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">Revendeur</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                        {pct} %
                      </td>
                      <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                        {formatDateFr(res.expiration)}
                      </td>
                      <td className="py-3 px-5 sm:px-6 text-right whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            res.statut === 'actif' ? 'text-[#10B981]' : 'text-[#D97706]'
                          }`}
                        >
                          {res.statut === 'actif' ? 'Actif' : 'Suspendu'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {state.servers.length === 0 && state.resellers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 px-6 text-center text-sm text-[#94A3B8]">
                      Aucun serveur ni revendeur enregistré pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-[#121821] border border-[#1E293B] overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#1E293B] flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Abonnements de mes clients
            </h2>
            <button
              type="button"
              onClick={() => onNavigateReseller('distribute')}
              className="text-xs font-medium text-[#10B981] hover:text-[#34D399] whitespace-nowrap shrink-0 transition-colors"
            >
              Distribuer (Mo / Go)
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-5 sm:px-6">Client</th>
                  <th className="py-3 px-4">Forfait</th>
                  <th className="py-3 px-4 text-right">Quota restant</th>
                  <th className="py-3 px-4">Expiration</th>
                  <th className="py-3 px-5 sm:px-6 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {resellerSubs.map((sub) => {
                  const client = state.clients.find((c) => c.id === sub.clientId);
                  const st = getSubscriptionStatus(sub, client?.statut);
                  return (
                    <tr
                      key={sub.id}
                      onClick={() => onNavigateReseller('subscriptions')}
                      className="hover:bg-[#171F2B] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 sm:px-6 font-medium text-[#F1F5F9] whitespace-nowrap">
                        {client?.nom || '—'}
                      </td>
                      <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{sub.planNom}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                        {formatDataSmart(sub.quotaRestantGo)}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-[#94A3B8] whitespace-nowrap">
                        {formatDateFr(sub.expiration)}
                      </td>
                      <td className="py-3 px-5 sm:px-6 text-right whitespace-nowrap">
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
                    </tr>
                  );
                })}
                {resellerSubs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 px-6 text-center text-sm text-[#94A3B8]">
                      Aucun abonnement actif pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

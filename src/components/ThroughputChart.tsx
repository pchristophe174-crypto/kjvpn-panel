interface ThroughputPoint {
  down: number;
  up: number;
}

interface ThroughputChartProps {
  history: ThroughputPoint[];
  active: boolean;
}

export function ThroughputChart({ history, active }: ThroughputChartProps) {
  const width = 560;
  const height = 148;
  const padX = 4;
  const padY = 12;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const maxVal = Math.max(
    40,
    ...history.map((p) => Math.max(p.down, p.up))
  );

  const buildPath = (values: number[]) => {
    if (values.length === 0) return '';
    return values
      .map((v, i) => {
        const x = padX + (i / Math.max(1, values.length - 1)) * usableW;
        const y = padY + usableH - (v / maxVal) * usableH;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const buildArea = (values: number[]) => {
    const line = buildPath(values);
    if (!line) return '';
    const lastX = padX + usableW;
    const baseY = padY + usableH;
    return `${line} L${lastX.toFixed(1)},${baseY.toFixed(1)} L${padX.toFixed(1)},${baseY.toFixed(1)} Z`;
  };

  const downValues = history.map((p) => p.down);
  const upValues = history.map((p) => p.up);

  return (
    <div className="w-full h-[148px] relative select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
        aria-label="Courbe de débit descendant et montant"
      >
        <defs>
          <linearGradient id="veltroDownGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity={active ? '0.28' : '0.06'} />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="veltroUpGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#64748B" stopOpacity={active ? '0.2' : '0.04'} />
            <stop offset="100%" stopColor="#64748B" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal reference lines */}
        {[0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padY + usableH * ratio;
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#1E293B"
              strokeWidth="1"
            />
          );
        })}

        {/* Upload area & line */}
        <path d={buildArea(upValues)} fill="url(#veltroUpGrad)" />
        <path
          d={buildPath(upValues)}
          fill="none"
          stroke={active ? '#94A3B8' : '#334155'}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Download area & line */}
        <path d={buildArea(downValues)} fill="url(#veltroDownGrad)" />
        <path
          d={buildPath(downValues)}
          fill="none"
          stroke={active ? '#10B981' : '#334155'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="absolute right-1 top-1 text-[10px] font-mono tabular-nums text-[#64748B]">
        {Math.round(maxVal)} Mbps
      </div>
    </div>
  );
}

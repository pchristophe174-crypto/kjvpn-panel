interface KjvpnAnimatedBackdropProps {
  variant?: 'panel' | 'portal' | 'app';
  fixed?: boolean;
  reduced?: boolean;
}

const WIDE_LINKS = [
  { d: 'M80 90 L240 210', c: '#34D399', o: 0.3, dur: '4.8s' },
  { d: 'M240 210 L460 140', c: '#22D3EE', o: 0.28, dur: '5.4s' },
  { d: 'M460 140 L720 260', c: '#34D399', o: 0.26, dur: '6.0s' },
  { d: 'M720 260 L980 120', c: '#22D3EE', o: 0.28, dur: '5.2s' },
  { d: 'M980 120 L1240 240', c: '#34D399', o: 0.26, dur: '4.6s' },
  { d: 'M1240 240 L1390 130', c: '#22D3EE', o: 0.3, dur: '5.6s' },
  { d: 'M240 210 L170 430', c: '#10B981', o: 0.24, dur: '5.8s' },
  { d: 'M170 430 L420 520', c: '#22D3EE', o: 0.26, dur: '4.9s' },
  { d: 'M420 520 L720 260', c: '#34D399', o: 0.2, dur: '6.4s' },
  { d: 'M420 520 L690 610', c: '#10B981', o: 0.24, dur: '5.1s' },
  { d: 'M720 260 L920 490', c: '#22D3EE', o: 0.22, dur: '5.7s' },
  { d: 'M920 490 L1240 240', c: '#34D399', o: 0.22, dur: '6.2s' },
  { d: 'M920 490 L1180 680', c: '#22D3EE', o: 0.28, dur: '4.7s' },
  { d: 'M690 610 L920 490', c: '#34D399', o: 0.24, dur: '5.3s' },
  { d: 'M170 430 L90 710', c: '#34D399', o: 0.26, dur: '5.5s' },
  { d: 'M90 710 L420 790', c: '#22D3EE', o: 0.24, dur: '6.1s' },
  { d: 'M420 790 L690 610', c: '#34D399', o: 0.2, dur: '5.9s' },
  { d: 'M690 610 L1020 820', c: '#22D3EE', o: 0.22, dur: '5.0s' },
  { d: 'M1180 680 L1360 560', c: '#34D399', o: 0.28, dur: '4.8s' },
  { d: 'M1180 680 L1320 840', c: '#22D3EE', o: 0.24, dur: '5.4s' },
] as const;

const WIDE_NODES = [
  [80, 90, '#34D399'],
  [240, 210, '#34D399'],
  [460, 140, '#22D3EE'],
  [720, 260, '#34D399'],
  [980, 120, '#22D3EE'],
  [1240, 240, '#34D399'],
  [1390, 130, '#22D3EE'],
  [170, 430, '#34D399'],
  [420, 520, '#22D3EE'],
  [690, 610, '#34D399'],
  [920, 490, '#22D3EE'],
  [1180, 680, '#34D399'],
  [1360, 560, '#22D3EE'],
  [90, 710, '#22D3EE'],
  [420, 790, '#34D399'],
  [1020, 820, '#22D3EE'],
  [1320, 840, '#34D399'],
] as const;

const COMPACT_LINKS = [
  { d: 'M30 64 L96 140', c: '#34D399', o: 0.36, dur: '3.2s' },
  { d: 'M278 52 L220 150', c: '#22D3EE', o: 0.34, dur: '2.9s' },
  { d: 'M96 140 L220 150', c: '#34D399', o: 0.28, dur: '4.1s' },
  { d: 'M220 150 L292 260', c: '#22D3EE', o: 0.36, dur: '3.4s' },
  { d: 'M96 140 L38 286', c: '#10B981', o: 0.32, dur: '3.7s' },
  { d: 'M38 286 L160 356', c: '#22D3EE', o: 0.28, dur: '3.5s' },
  { d: 'M292 260 L256 420', c: '#34D399', o: 0.36, dur: '3.1s' },
  { d: 'M38 286 L24 468', c: '#34D399', o: 0.3, dur: '4.0s' },
  { d: 'M256 420 L160 356', c: '#10B981', o: 0.26, dur: '3.6s' },
  { d: 'M24 468 L108 552', c: '#22D3EE', o: 0.36, dur: '2.8s' },
  { d: 'M256 420 L290 564', c: '#22D3EE', o: 0.36, dur: '3.3s' },
  { d: 'M108 552 L290 564', c: '#34D399', o: 0.28, dur: '4.2s' },
] as const;

const COMPACT_NODES = [
  [30, 64, '#34D399'],
  [96, 140, '#34D399'],
  [278, 52, '#22D3EE'],
  [220, 150, '#22D3EE'],
  [292, 260, '#22D3EE'],
  [38, 286, '#34D399'],
  [160, 356, '#34D399'],
  [256, 420, '#34D399'],
  [24, 468, '#22D3EE'],
  [108, 552, '#22D3EE'],
  [290, 564, '#34D399'],
] as const;

export function KjvpnAnimatedBackdrop({
  variant = 'panel',
  fixed = false,
  reduced = false,
}: KjvpnAnimatedBackdropProps) {
  const isPanel = variant === 'panel';
  const links = isPanel ? WIDE_LINKS : COMPACT_LINKS;
  const nodes = isPanel ? WIDE_NODES : COMPACT_NODES;
  const viewBox = isPanel ? '0 0 1440 900' : '0 0 320 640';

  const bgGradient = isPanel
    ? 'bg-gradient-to-br from-[#0A1F26] via-[#0D1621] to-[#081A22]'
    : 'bg-gradient-to-b from-[#082128] via-[#0B1520] to-[#071A22]';

  const svgOpacity = isPanel ? 'opacity-70' : 'opacity-95';

  return (
    <div
      aria-hidden="true"
      className={`${fixed ? 'fixed' : 'absolute'} inset-0 z-0 pointer-events-none overflow-hidden ${bgGradient}`}
    >
      {/* Breathing aurora glows (emerald & cyan) */}
      <div
        className={`absolute -top-24 -right-20 rounded-full bg-[#10B981]/22 blur-3xl ${
          isPanel ? 'w-[420px] h-[420px]' : 'w-64 h-64'
        } ${reduced ? '' : 'animate-pulse [animation-duration:4.5s]'}`}
      />
      <div
        className={`absolute top-1/3 -left-24 rounded-full bg-[#22D3EE]/16 blur-3xl ${
          isPanel ? 'w-[380px] h-[380px]' : 'w-56 h-56'
        } ${reduced ? '' : 'animate-pulse [animation-duration:5.5s]'}`}
      />
      <div
        className={`absolute -bottom-24 right-1/4 rounded-full bg-[#34D399]/14 blur-3xl ${
          isPanel ? 'w-[360px] h-[360px]' : 'w-52 h-52'
        } ${reduced ? '' : 'animate-pulse [animation-duration:6.2s]'}`}
      />

      {/* Constellation SVG network with traveling pulses */}
      <svg
        className={`absolute inset-0 w-full h-full ${svgOpacity}`}
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid slice"
      >
        <g strokeLinecap="round">
          {links.map((l, i) => (
            <g key={i}>
              <path
                d={l.d}
                stroke={l.c}
                strokeOpacity={isPanel ? l.o * 0.85 : l.o}
                strokeWidth={isPanel ? '1.35' : '1.25'}
                fill="none"
              />
              {!reduced && (
                <>
                  <circle r={isPanel ? '2.8' : '2.6'} fill="#F1F5F9" opacity={isPanel ? '0.75' : '0.9'}>
                    <animateMotion
                      path={l.d}
                      dur={l.dur}
                      repeatCount="indefinite"
                      begin={`${(i * 0.38).toFixed(2)}s`}
                    />
                  </circle>
                  <circle r={isPanel ? '7.5' : '6.5'} fill={l.c} opacity={isPanel ? '0.25' : '0.34'}>
                    <animateMotion
                      path={l.d}
                      dur={l.dur}
                      repeatCount="indefinite"
                      begin={`${(i * 0.38).toFixed(2)}s`}
                    />
                  </circle>
                </>
              )}
            </g>
          ))}
        </g>
        {nodes.map(([cx, cy, color], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={isPanel ? '9' : '8'} fill={color} fillOpacity="0.16">
              {!reduced && (
                <>
                  <animate
                    attributeName="r"
                    values={isPanel ? '7;13;7' : '6;11;6'}
                    dur={`${2.8 + (i % 4) * 0.55}s`}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="fill-opacity"
                    values="0.10;0.32;0.10"
                    dur={`${2.8 + (i % 4) * 0.55}s`}
                    repeatCount="indefinite"
                  />
                </>
              )}
            </circle>
            <circle cx={cx} cy={cy} r={isPanel ? '3.2' : '3'} fill={color} fillOpacity="0.85" />
          </g>
        ))}
      </svg>
    </div>
  );
}

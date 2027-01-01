import { useMemo, useState } from 'react';
import { formatIDR } from '../lib/api';
import { useTheme } from '../lib/theme';

export interface TrendPoint {
  date: string;
  label: string;
  orders: number;
  spend: number;
}

interface ActivityAreaChartProps {
  data: TrendPoint[];
  metric: 'orders' | 'spend';
  lang: 'id' | 'en';
}

export function ActivityAreaChart({ data, metric, lang }: ActivityAreaChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const isEn = lang === 'en';
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 640;
  const height = 220;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { points, maxVal, linePath, areaPath, gridTicks } = useMemo(() => {
    const values = data.map((d) => (metric === 'orders' ? d.orders : d.spend));
    const rawMax = Math.max(0, ...values);
    const computedMax =
      metric === 'orders'
        ? Math.max(4, Math.ceil(rawMax / 2) * 2)
        : Math.max(10000, Math.ceil(rawMax / 10000) * 10000);

    const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;
    const pts = data.map((d, i) => {
      const val = metric === 'orders' ? d.orders : d.spend;
      const x = padLeft + i * stepX;
      const y = padTop + plotH - (val / computedMax) * plotH;
      return { ...d, val, x, y };
    });

    // Smooth cubic Bezier path
    let lPath = '';
    if (pts.length > 0) {
      lPath = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const cx = (prev.x + curr.x) / 2;
        lPath += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
      }
    }

    const baseLineY = padTop + plotH;
    const aPath =
      pts.length > 0
        ? `${lPath} L ${pts[pts.length - 1].x} ${baseLineY} L ${pts[0].x} ${baseLineY} Z`
        : '';

    const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      ratio,
      y: padTop + plotH - ratio * plotH,
      value: computedMax * ratio,
    }));

    return {
      points: pts,
      maxVal: computedMax,
      linePath: lPath,
      areaPath: aPath,
      gridTicks: ticks,
    };
  }, [data, metric, plotH, plotW]);

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(12,15,20,0.07)';
  const labelColor = isDark ? '#7C869B' : '#647084';

  function formatTick(v: number) {
    if (metric === 'orders') return `${Math.round(v)}`;
    if (v === 0) return '0';
    if (v >= 1000) return `${Math.round(v / 1000)}k`;
    return `${Math.round(v)}`;
  }

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[220px] w-full overflow-visible"
        role="img"
        aria-label={isEn ? '7-day activity chart' : 'Grafik aktivitas 7 hari'}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="bnAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F7931A" stopOpacity={isDark ? 0.36 : 0.24} />
            <stop offset="65%" stopColor="#F7931A" stopOpacity={isDark ? 0.08 : 0.05} />
            <stop offset="100%" stopColor="#F7931A" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="bnLineStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFB04C" />
            <stop offset="50%" stopColor="#F7931A" />
            <stop offset="100%" stopColor="#FF9F2E" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed gridlines */}
        {gridTicks.map((t) => (
          <g key={t.ratio}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={width - padRight}
              y2={t.y}
              stroke={gridColor}
              strokeDasharray={t.ratio === 0 ? undefined : '4 5'}
              strokeWidth="1"
            />
            <text
              x={padLeft - 8}
              y={t.y + 3.5}
              textAnchor="end"
              fill={labelColor}
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatTick(t.value)}
            </text>
          </g>
        ))}

        {/* Area & Glowing Line */}
        {areaPath && <path d={areaPath} fill="url(#bnAreaFill)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="url(#bnLineStroke)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Vertical Hover Guide */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padTop}
            x2={activePoint.x}
            y2={padTop + plotH}
            stroke="#F7931A"
            strokeOpacity="0.45"
            strokeDasharray="3 4"
            strokeWidth="1"
          />
        )}

        {/* Interactive Nodes & X Labels */}
        {points.map((pt, i) => {
          const isHovered = hoverIdx === i;
          return (
            <g
              key={pt.date}
              onMouseEnter={() => setHoverIdx(i)}
              onFocus={() => setHoverIdx(i)}
              className="cursor-pointer"
            >
              <rect
                x={pt.x - plotW / Math.max(1, points.length * 2)}
                y={padTop}
                width={plotW / Math.max(1, points.length)}
                height={plotH + padBottom}
                fill="transparent"
              />
              {isHovered && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="10"
                  fill="#F7931A"
                  fillOpacity="0.18"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 4.5 : pt.val > 0 ? 3.5 : 2.5}
                fill={isDark ? '#0F1218' : '#FFFFFF'}
                stroke="#F7931A"
                strokeWidth={isHovered ? 2.5 : 2}
              />
              <text
                x={pt.x}
                y={height - 10}
                textAnchor="middle"
                fill={isHovered ? '#F7931A' : labelColor}
                fontSize="10.5"
                fontWeight={isHovered ? 600 : 500}
                fontFamily="DM Sans, sans-serif"
              >
                {pt.label}
              </text>
            </g>
          );
        })}

        {/* Quiet baseline max indicator */}
        {maxVal > 0 && <title>{metric === 'orders' ? 'Orders' : 'Spend'}</title>}
      </svg>

      {/* Floating Crisp Tooltip */}
      {activePoint && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-[#E2E6EE] bg-[#FFFFFF]/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md dark:border-[#2A3346] dark:bg-[#121722]/95"
          style={{ left: `${Math.min(88, Math.max(14, (activePoint.x / width) * 100))}%` }}
        >
          <p className="text-[10px] font-medium text-[#525B6B] dark:text-[#8F99AC]">
            {activePoint.label} · {activePoint.date.slice(5)}
          </p>
          <p className="font-mono text-xs font-bold text-[#0C0F14] dark:text-white tabular-nums">
            {metric === 'orders'
              ? `${activePoint.orders} ${isEn ? 'orders' : 'pesanan'}`
              : formatIDR(activePoint.spend)}
          </p>
        </div>
      )}
    </div>
  );
}

interface OrderStatusDonutProps {
  active: number;
  completed: number;
  cancelled: number;
  expired: number;
  lang: 'id' | 'en';
}

export function OrderStatusDonut({
  active,
  completed,
  cancelled,
  expired,
  lang,
}: OrderStatusDonutProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const isEn = lang === 'en';

  const total = active + completed + cancelled + expired;
  const radius = 58;
  const stroke = 13;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    {
      key: 'completed',
      label: isEn ? 'Completed' : 'Selesai',
      value: completed,
      color: '#10B981',
    },
    {
      key: 'active',
      label: isEn ? 'Active' : 'Aktif',
      value: active,
      color: '#F7931A',
    },
    {
      key: 'cancelled',
      label: isEn ? 'Refunded' : 'Batal / Refund',
      value: cancelled,
      color: isDark ? '#64748B' : '#94A3B8',
    },
    {
      key: 'expired',
      label: isEn ? 'Expired' : 'Kedaluwarsa',
      value: expired,
      color: '#EF4444',
    },
  ];

  let offset = 0;
  const arcs = segments
    .filter((s) => s.value > 0 && total > 0)
    .map((s) => {
      const len = (s.value / total) * circumference;
      const arc = { ...s, len, offset };
      offset += len;
      return arc;
    });

  const successRate = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
      <div className="relative h-[148px] w-[148px] shrink-0">
        <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
          <circle
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            stroke={isDark ? 'rgba(255,255,255,0.07)' : 'rgba(12,15,20,0.07)'}
            strokeWidth={stroke}
          />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(0, arc.len - 2)} ${circumference}`}
              strokeDashoffset={-arc.offset}
              strokeLinecap="round"
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-2xl font-bold text-[#0C0F14] dark:text-white tabular-nums">
            {total > 0 ? `${successRate}%` : '0'}
          </span>
          <span className="text-[10px] font-medium text-[#525B6B] dark:text-[#8F99AC]">
            {total > 0
              ? isEn
                ? 'Success rate'
                : 'Tingkat sukses'
              : isEn
                ? 'Total orders'
                : 'Total pesanan'}
          </span>
        </div>
      </div>

      <ul className="w-full flex-1 space-y-2.5 text-xs">
        {segments.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <li key={s.key} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: s.color }}
                />
                <span className="truncate text-[#525B6B] dark:text-[#A3ADBF]">{s.label}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                <span className="font-bold text-[#0C0F14] dark:text-white">{s.value}</span>
                <span className="w-8 text-right text-[11px] text-[#7C8596]">{pct}%</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface KpiSparklineProps {
  values: number[];
  color?: string;
}

export function KpiSparkline({ values, color = '#F7931A' }: KpiSparklineProps) {
  const safeValues = values.length > 1 ? values : [0, 0, 0, 0, 0, 0, 0];
  const max = Math.max(1, ...safeValues);
  const w = 84;
  const h = 28;
  const stepX = w / (safeValues.length - 1);

  const path = safeValues
    .map((v, i) => {
      const x = i * stepX;
      const y = h - 3 - (v / max) * (h - 6);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const lastY = h - 3 - (safeValues[safeValues.length - 1] / max) * (h - 6);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-[84px] shrink-0 overflow-visible" aria-hidden="true">
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      <circle cx={w} cy={lastY} r="2.75" fill={color} />
    </svg>
  );
}

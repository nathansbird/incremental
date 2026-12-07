import { useId, useState, type ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatValue, type BarChart as BarSpec, type Chart, type DonutChart, type Format, type LineChart as LineSpec, type Series, type StatsChart } from '../../../shared/brief'
import { shortDate } from '../lib/date'
import { Donut } from './charts'

const OPACITY = [1, 0.5, 0.8, 0.35]
const FILL = [0.85, 0.45, 0.28, 0.14]
const DASH = [undefined, undefined, '5 4', '2 4']
const DURATION = 1200

const look = (s: Series, i: number) => ({ opacity: OPACITY[i], dash: s.dashed ? '5 4' : DASH[i] })
const name = (s: Series) => s.label ?? s.key
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const xLabel = (v: unknown) => (isDate(v) ? shortDate(v as string) : String(v ?? ''))

interface TipProps {
  active?: boolean
  label?: unknown
  payload?: readonly { name?: unknown; value?: unknown; dataKey?: unknown }[]
}

function Tip({ active, label, payload, series, format, unit, bars }: TipProps & { series: Series[]; format?: Format; unit?: string; bars?: boolean }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tip">
      <div className="tip-date">{xLabel(label)}</div>
      {payload.map((p) => {
        const i = series.findIndex((s) => s.key === p.dataKey)
        return (
          <div key={String(p.dataKey)} className="tip-row">
            <span className="bc-tip-name">
              {series.length > 1 && <Swatch s={series[i]} i={i} bar={bars} />}
              {String(p.name)}
            </span>
            <span className="mono">{typeof p.value === 'number' ? formatValue(p.value, format, unit) : '–'}</span>
          </div>
        )
      })}
    </div>
  )
}

function Swatch({ s, i, bar }: { s: Series; i: number; bar?: boolean }) {
  const { opacity, dash } = look(s, i)
  return (
    <svg className="bc-swatch" width="16" height="8" aria-hidden>
      {bar ? (
        <rect x="4" y="0" width="8" height="8" rx="2" fill="currentColor" fillOpacity={FILL[i]} />
      ) : (
        <line x1="0" x2="16" y1="4" y2="4" stroke="currentColor" strokeOpacity={opacity} strokeWidth="2" strokeDasharray={dash} />
      )}
    </svg>
  )
}

function Legend({ series, bars }: { series: Series[]; bars?: boolean }) {
  if (series.length < 2) return null
  return (
    <ul className="bc-legend">
      {series.map((s, i) => (
        <li key={s.key}>
          <Swatch s={s} i={i} bar={bars} />
          {name(s)}
        </li>
      ))}
    </ul>
  )
}

function Frame({ title, caption, children, className = '' }: { title?: string; caption?: string; children: ReactNode; className?: string }) {
  return (
    <figure className={`bc ${className}`}>
      {title && <figcaption className="label bc-title">{title}</figcaption>}
      {children}
      {caption && <p className="bc-caption">{caption}</p>}
    </figure>
  )
}

const axis = { axisLine: false, tickLine: false, tickMargin: 10 } as const

function Trend({ chart }: { chart: LineSpec }) {
  const id = useId().replace(/[^\w-]/g, '')
  const { x, series, data, format, unit, baseline } = chart
  const area = chart.type === 'area'
  const Chart = area ? AreaChart : LineChart
  const y = (v: number) => formatValue(v, format, unit)
  return (
    <Frame title={chart.title} caption={chart.caption}>
      <ResponsiveContainer width="100%" height={240}>
        <Chart data={data} margin={{ top: 12, right: 0, bottom: 0, left: 0 }}>
          {area && (
            <defs>
              {series.map((s, i) => (
                <linearGradient key={s.key} id={`${id}-${i}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="currentColor" stopOpacity={i === 0 ? 0.16 : 0.07} />
                  <stop offset="1" stopColor="currentColor" stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
          )}
          <CartesianGrid vertical={false} />
          <XAxis dataKey={x} {...axis} tickFormatter={xLabel} interval="preserveStartEnd" minTickGap={28} />
          <YAxis {...axis} orientation="right" width={56} tickCount={4} tickFormatter={y} domain={['auto', 'auto']} />
          {baseline !== undefined && <ReferenceLine y={baseline} className="bc-baseline" ifOverflow="extendDomain" />}
          <Tooltip cursor={{ className: 'bc-cursor' }} content={(p) => <Tip {...(p as TipProps)} series={series} format={format} unit={unit} />} isAnimationActive={false} />
          {series.map((s, i) => {
            const { opacity, dash } = look(s, i)
            const common = {
              dataKey: s.key,
              name: name(s),
              type: 'monotone' as const,
              stroke: 'currentColor',
              strokeOpacity: opacity,
              strokeWidth: i === 0 ? 2 : 1.5,
              strokeDasharray: dash,
              dot: false,
              activeDot: { r: 4.5, className: 'bc-dot' },
              connectNulls: true,
              className: i === 0 ? 'bc-glow' : undefined,
              animationDuration: DURATION,
              animationBegin: 200 + i * 150,
              animationEasing: 'ease-out' as const
            }
            return area ? <Area key={s.key} {...common} fill={`url(#${id}-${i})`} /> : <Line key={s.key} {...common} />
          })}
        </Chart>
      </ResponsiveContainer>
      <Legend series={series} />
    </Frame>
  )
}

function Bars({ chart }: { chart: BarSpec }) {
  const { x, series, data, format, unit, stacked, horizontal } = chart
  const v = (n: number) => formatValue(n, format, unit)
  const height = horizontal ? Math.max(120, data.length * (stacked || series.length === 1 ? 34 : 22 * series.length + 12) + 36) : 240
  return (
    <Frame title={chart.title} caption={chart.caption}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={data}
          layout={horizontal ? 'vertical' : 'horizontal'}
          margin={{ top: 12, right: horizontal ? 12 : 0, bottom: 0, left: 0 }}
          barCategoryGap={horizontal ? 8 : '24%'}
          barGap={3}
        >
          <CartesianGrid vertical={!!horizontal} horizontal={!horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" {...axis} tickCount={4} tickFormatter={v} />
              <YAxis type="category" dataKey={x} {...axis} width={128} tickFormatter={xLabel} />
            </>
          ) : (
            <>
              <XAxis dataKey={x} {...axis} tickFormatter={xLabel} interval="preserveStartEnd" minTickGap={16} />
              <YAxis {...axis} orientation="right" width={56} tickCount={4} tickFormatter={v} />
            </>
          )}
          <Tooltip cursor={{ className: 'bc-band' }} content={(p) => <Tip {...(p as TipProps)} series={series} format={format} unit={unit} bars />} isAnimationActive={false} />
          {series.map((s, i) => {
            const top = !stacked || i === series.length - 1
            const r = 3
            return (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={name(s)}
                stackId={stacked ? 'stack' : undefined}
                fill="currentColor"
                fillOpacity={FILL[i]}
                maxBarSize={horizontal ? 18 : 32}
                radius={top ? (horizontal ? [0, r, r, 0] : [r, r, 0, 0]) : 0}
                activeBar={{ fillOpacity: Math.min(1, FILL[i] + 0.15) }}
                animationDuration={DURATION}
                animationBegin={200 + i * 120}
                animationEasing="ease-out"
              />
            )
          })}
        </BarChart>
      </ResponsiveContainer>
      <Legend series={series} bars />
    </Frame>
  )
}

function Ring({ chart }: { chart: DonutChart }) {
  const [active, setActive] = useState<string | null>(null)
  const total = chart.data.reduce((s, d) => s + d.value, 0)
  const slices = chart.data.map((d, i) => ({ id: `${i}`, label: d.label, value: d.value }))
  const center = chart.center ?? { value: formatValue(total, chart.format, chart.unit), label: 'total' }
  return (
    <Frame title={chart.title} caption={chart.caption} className="bc-donut">
      <div className="bc-donut-body">
        <Donut
          slices={slices}
          size={220}
          active={active}
          onActive={setActive}
          center={
            <>
              <div className="bc-donut-num mono">{typeof center.value === 'number' ? formatValue(center.value, chart.format, chart.unit) : center.value}</div>
              {center.label && <div className="label">{center.label}</div>}
            </>
          }
        />
        <ul className="legend">
          {slices.map((s) => (
            <li
              key={s.id}
              className={active && active !== s.id ? 'dim' : ''}
              onMouseEnter={() => setActive(s.id)}
              onMouseLeave={() => setActive(null)}
            >
              <span className="legend-name">{s.label}</span>
              <span className="mono legend-meta">{formatValue(s.value, chart.format, chart.unit)}</span>
              <span className="mono legend-pct">{Math.round((s.value / (total || 1)) * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
    </Frame>
  )
}

function Stats({ chart }: { chart: StatsChart }) {
  return (
    <Frame title={chart.title} caption={chart.caption}>
      <div className="bc-stats" style={{ gridTemplateColumns: `repeat(${chart.items.length}, minmax(0, 1fr))` }}>
        {chart.items.map((s, i) => (
          <div key={i} className="bc-stat">
            <div className="label">{s.label}</div>
            <div className="stat mono">{typeof s.value === 'number' ? formatValue(s.value, s.format, s.unit) : s.value}</div>
            {(s.delta !== undefined || s.note) && (
              <div className="bc-stat-meta">
                {s.delta !== undefined && (
                  <span className={`mono ${s.delta >= 0 ? 'up' : 'down'}`}>
                    {s.delta >= 0 ? '+' : '−'}
                    {formatValue(Math.abs(s.delta), 'percent')}
                  </span>
                )}
                {s.note && <span>{s.note}</span>}
              </div>
            )}
            {s.trend && (
              <div className="bc-spark">
                <ResponsiveContainer width="100%" height={36}>
                  <LineChart data={s.trend.map((v, j) => ({ j, v }))} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                    <YAxis hide domain={['dataMin', 'dataMax']} />
                    <Line
                      dataKey="v"
                      type="monotone"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      dot={false}
                      className="bc-glow"
                      animationDuration={DURATION}
                      animationBegin={300 + i * 120}
                      animationEasing="ease-out"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        ))}
      </div>
    </Frame>
  )
}

export function BriefChart({ chart }: { chart: Chart }) {
  if (chart.type === 'bar') return <Bars chart={chart} />
  if (chart.type === 'donut') return <Ring chart={chart} />
  if (chart.type === 'stats') return <Stats chart={chart} />
  return <Trend chart={chart} />
}

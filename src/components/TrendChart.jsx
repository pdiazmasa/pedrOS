import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatShort, fromISO } from '../lib/dates'

const TICK = { fill: 'hsl(var(--muted-foreground))', fontSize: 11 }

/** Líneas sobre un eje de tiempo real. points: [{ date, ...valores }], series: [{ key, name, color?, dashed?, step?, faint?, stacked?, tooltipOnly? }] */
export default function TrendChart({ points, series, format, reversed = false, tickFormat, tickWidth = 36, className = 'h-52', yAxis }) {
  const data = points.map((point) => ({ ...point, time: fromISO(point.date).getTime() }))
  const toLabel = (time) => formatShort(new Date(time).toLocaleDateString('sv-SE'))
  const isLong = data.length > 1 && data.at(-1).time - data[0].time > 300 * 86400000
  const toTick = (time) => (isLong ? new Date(time).toLocaleDateString('es-ES', { month: 'short', year: '2-digit' }) : toLabel(time))
  const yTick = tickFormat ?? ((value) => format(value).replace(' kg', ''))

  return (
    <div className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={toTick} tick={TICK} axisLine={false} tickLine={false} minTickGap={48} />
          <YAxis domain={yAxis?.domain ?? ['auto', 'auto']} ticks={yAxis?.ticks} allowDataOverflow={Boolean(yAxis)} reversed={reversed} tickFormatter={yTick} tick={TICK} axisLine={false} tickLine={false} width={tickWidth} />
          <Tooltip
            labelFormatter={toLabel}
            formatter={(value, name) => [format(value), name]}
            contentStyle={{ background: 'hsl(var(--surface-elevated))', border: '1px solid hsl(var(--border))', borderRadius: 'var(--radius)', fontSize: 12 }}
            labelStyle={{ color: 'hsl(var(--muted-foreground))' }}
            itemStyle={{ color: 'hsl(var(--foreground))' }}
            itemSorter={null}
            cursor={{ stroke: 'hsl(var(--border))' }}
          />
          {series.map(({ key, name, faint, color = 'hsl(var(--link))', dashed, step, stacked, tooltipOnly }) => {
            if (tooltipOnly) return <Line key={key} dataKey={key} name={name} stroke="none" dot={false} activeDot={false} isAnimationActive={false} />
            if (stacked) {
              return <Area key={key} dataKey={key} name={name} stackId="stack" type="linear" isAnimationActive={false} stroke={color} strokeWidth={2} fill={color} fillOpacity={0.12} />
            }
            const stroke = faint ? 'hsl(var(--muted-foreground))' : color
            return (
              <Line
                key={key}
                dataKey={key}
                name={name}
                type={step ? 'stepAfter' : 'monotone'}
                isAnimationActive={false}
                connectNulls
                stroke={stroke}
                strokeOpacity={faint ? 0 : 1}
                strokeWidth={2}
                strokeDasharray={dashed ? '5 4' : undefined}
                dot={faint || data.length < 20 ? { r: faint ? 2 : 3, fill: stroke, strokeWidth: 0, fillOpacity: 1 } : false}
              />
            )
          })}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

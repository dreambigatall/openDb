import { useMemo } from 'react'

type VisualizationType = 'bar' | 'line' | 'pie' | 'metric'

interface ChartRendererProps {
  type: VisualizationType
  data: Record<string, unknown>[]
  width?: number
  height?: number
}

interface DataPoint {
  label: string
  value: number
}

function extractDataPoints(rows: Record<string, unknown>[], maxItems = 10): DataPoint[] {
  if (rows.length === 0) return []

  // Try to find label and value columns
  const firstRow = rows[0]
  if (!firstRow) return []

  const keys = Object.keys(firstRow)

  // Find a string column for labels and number column for values
  let labelKey = ''
  let valueKey = ''

  for (const k of keys) {
    const v = firstRow[k]
    if (typeof v === 'string' && !labelKey) labelKey = k
    if (typeof v === 'number' && !valueKey) valueKey = k
    if (labelKey && valueKey) break
  }

  // Fallback: use first column as label, second as value
  if (!labelKey || !valueKey) {
    labelKey = keys[0] ?? ''
    valueKey = keys[1] ?? keys[0] ?? ''
  }

  const points: DataPoint[] = []
  for (const row of rows.slice(0, maxItems)) {
    const label = String(row[labelKey] ?? 'N/A')
    const rawValue = row[valueKey]
    let value = 0
    if (typeof rawValue === 'number') value = rawValue
    else if (typeof rawValue === 'string') value = parseFloat(rawValue) || 0

    points.push({ label, value })
  }

  return points
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return n.toFixed(n % 1 === 0 ? 0 : 2)
}

const colors = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#84CC16',
]

export function ChartRenderer({ type, data, width = 400, height = 200 }: ChartRendererProps) {
  const points = useMemo(() => extractDataPoints(data), [data])

  if (points.length === 0) {
    return <div className="text-gray-400 text-sm">No data to visualize</div>
  }

  switch (type) {
    case 'metric':
      return <MetricView points={points} />
    case 'bar':
      return <BarChart points={points} width={width} height={height} />
    case 'line':
      return <LineChart points={points} width={width} height={height} />
    case 'pie':
      return <PieChart points={points} width={width} height={height} />
    default:
      return null
  }
}

function MetricView({ points }: { points: DataPoint[] }) {
  const value = points[0]?.value ?? 0
  const label = points[0]?.label ?? ''

  return (
    <div className="flex flex-col items-center justify-center py-4">
      <span className="text-4xl font-bold text-brand-600">{formatNumber(value)}</span>
      {label && <span className="text-sm text-gray-500 mt-1">{label}</span>}
    </div>
  )
}

function BarChart({
  points,
  width,
  height,
}: {
  points: DataPoint[]
  width: number
  height: number
}) {
  const maxValue = Math.max(...points.map((p) => p.value), 1)
  const barWidth = Math.max(8, Math.min(40, (width - 40) / points.length - 8))
  const chartHeight = height - 40

  return (
    <svg width={width} height={height} className="overflow-visible">
      {/* Y-axis labels */}
      {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => (
        <text key={i} x={0} y={chartHeight - chartHeight * ratio + 4} fontSize="10" fill="#9CA3AF">
          {formatNumber(maxValue * ratio)}
        </text>
      ))}

      {/* Bars */}
      {points.map((p, i) => {
        const barHeight = (p.value / maxValue) * chartHeight
        return (
          <g key={i} transform={`translate(${30 + i * (barWidth + 8)}, 0)`}>
            <rect
              x={0}
              y={chartHeight - barHeight}
              width={barWidth}
              height={barHeight}
              fill={colors[i % colors.length]}
              rx={3}
              className="hover:opacity-80 transition-opacity"
            />
            <text
              x={barWidth / 2}
              y={chartHeight + 14}
              fontSize="9"
              fill="#6B7280"
              textAnchor="middle"
              transform={`rotate(45, ${barWidth / 2}, ${chartHeight + 14})`}
            >
              {p.label.length > 12 ? p.label.slice(0, 12) + '...' : p.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function LineChart({
  points,
  width,
  height,
}: {
  points: DataPoint[]
  width: number
  height: number
}) {
  const maxValue = Math.max(...points.map((p) => p.value), 1)
  const minValue = Math.min(...points.map((p) => p.value), 0)
  const range = maxValue - minValue || 1

  const padding = 30
  const chartWidth = width - padding * 2
  const chartHeight = height - 40

  const pointsStr = points
    .map((p, i) => {
      const x = padding + (i / Math.max(points.length - 1, 1)) * chartWidth
      const y = chartHeight - ((p.value - minValue) / range) * chartHeight + 10
      return `${x},${y}`
    })
    .join(' ')

  const areaStr = points
    .map((p, i) => {
      const x = padding + (i / Math.max(points.length - 1, 1)) * chartWidth
      const y = chartHeight - ((p.value - minValue) / range) * chartHeight + 10
      return `${x},${y}`
    })
    .join(' ')

  return (
    <svg width={width} height={height} className="overflow-visible">
      {/* Grid lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => (
        <line
          key={i}
          x1={padding}
          y1={10 + chartHeight * (1 - ratio)}
          x2={width - padding}
          y2={10 + chartHeight * (1 - ratio)}
          stroke="#E5E7EB"
          strokeDasharray="4 4"
        />
      ))}

      {/* Area fill */}
      <polygon
        points={`${padding},${chartHeight + 10} ${areaStr} ${padding + chartWidth},${chartHeight + 10}`}
        fill="url(#gradient)"
        opacity={0.3}
      />

      {/* Line */}
      <polyline
        points={pointsStr}
        fill="none"
        stroke={colors[0]}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Data points */}
      {points.map((p, i) => {
        const x = padding + (i / Math.max(points.length - 1, 1)) * chartWidth
        const y = chartHeight - ((p.value - minValue) / range) * chartHeight + 10
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={4} fill="white" stroke={colors[0]} strokeWidth={2} />
            <text x={x} y={y - 10} fontSize="9" fill="#6B7280" textAnchor="middle">
              {formatNumber(p.value)}
            </text>
          </g>
        )
      })}

      {/* X-axis labels */}
      <text x={padding} y={height - 5} fontSize="9" fill="#9CA3AF">
        {points[0]?.label}
      </text>
      <text x={width - padding} y={height - 5} fontSize="9" fill="#9CA3AF" textAnchor="end">
        {points[points.length - 1]?.label}
      </text>

      <defs>
        <linearGradient id="gradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={colors[0]} />
          <stop offset="100%" stopColor="white" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function PieChart({
  points,
  width,
  height,
}: {
  points: DataPoint[]
  width: number
  height: number
}) {
  const total = points.reduce((sum, p) => sum + Math.abs(p.value), 0)
  const radius = Math.min(width, height) / 2 - 20
  const cx = width / 2
  const cy = height / 2

  let currentAngle = -90

  return (
    <svg width={width} height={height} className="overflow-visible">
      {points.map((p, i) => {
        const percentage = total > 0 ? p.value / total : 0
        const angle = percentage * 360
        const startAngle = currentAngle
        const endAngle = currentAngle + angle
        currentAngle = endAngle

        const startRad = (startAngle * Math.PI) / 180
        const endRad = (endAngle * Math.PI) / 180

        const x1 = cx + radius * Math.cos(startRad)
        const y1 = cy + radius * Math.sin(startRad)
        const x2 = cx + radius * Math.cos(endRad)
        const y2 = cy + radius * Math.sin(endRad)

        const largeArc = angle > 180 ? 1 : 0

        const path = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`

        return (
          <g key={i}>
            <path
              d={path}
              fill={colors[i % colors.length]}
              className="hover:opacity-80 transition-opacity"
            />
            {percentage > 0.08 && (
              <text
                x={cx + radius * 0.65 * Math.cos(((startAngle + angle / 2) * Math.PI) / 180)}
                y={cy + radius * 0.65 * Math.sin(((startAngle + angle / 2) * Math.PI) / 180)}
                fontSize="10"
                fill="white"
                textAnchor="middle"
                fontWeight="bold"
              >
                {(percentage * 100).toFixed(0)}%
              </text>
            )}
          </g>
        )
      })}

      {/* Legend */}
      <g transform={`translate(${width - 100}, 10)`}>
        {points.slice(0, 5).map((p, i) => (
          <g key={i} transform={`translate(0, ${i * 18})`}>
            <rect x={0} y={0} width={12} height={12} fill={colors[i % colors.length]} rx={2} />
            <text x={18} y={10} fontSize="9" fill="#374151">
              {p.label.length > 10 ? p.label.slice(0, 10) + '...' : p.label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}

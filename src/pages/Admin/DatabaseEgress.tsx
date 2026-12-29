import { useEffect, useRef } from "react"
import { useResource } from "@/hooks/useResource"
import { Card, GhostButton, PageTitle, StatCard, StatGrid } from "@/components/ui"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

interface DatabaseEgressRoute {
  method: string
  path: string
  requests: number
  queryCount: number
  estimatedResultBytes: number
}

interface DatabaseEgressSummary {
  instanceStartedAt: string
  totalEstimatedResultBytes: number
  totalQueries: number
  routes: DatabaseEgressRoute[]
}

const emptySummary: DatabaseEgressSummary = {
  instanceStartedAt: "",
  totalEstimatedResultBytes: 0,
  totalQueries: 0,
  routes: [],
}

const chartColors = ["#3a7d4e", "#5b8def", "#d59b36", "#8a6fd1", "#d66b5d", "#92a39a"]

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(2)} ${units[unit]}`
}

export default function DatabaseEgress() {
  const { data, loading, error, reload } = useResource<DatabaseEgressSummary>(
    "/system/egress",
    emptySummary,
  )
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  useEffect(() => {
    const interval = window.setInterval(() => reloadRef.current(), 10_000)
    return () => window.clearInterval(interval)
  }, [])

  const chartRoutes = data.routes
    .filter((route) => route.estimatedResultBytes > 0)
    .slice(0, 8)
    .map((route) => ({
      ...route,
      label: `${route.method} ${route.path}`,
    }))
  const leadingRoutes = chartRoutes.slice(0, 5)
  const remainingBytes = chartRoutes
    .slice(5)
    .reduce((total, route) => total + route.estimatedResultBytes, 0)
    + data.routes
      .filter((route) => route.estimatedResultBytes > 0)
      .slice(8)
      .reduce((total, route) => total + route.estimatedResultBytes, 0)
  const shareChartData = [
    ...leadingRoutes,
    ...(remainingBytes > 0
      ? [{
          label: "Other routes / jobs",
          estimatedResultBytes: remainingBytes,
          requests: 0,
          queryCount: 0,
          method: "OTHER",
          path: "",
        }]
      : []),
  ]
  const hasChartData = chartRoutes.length > 0
    && data.totalEstimatedResultBytes > 0
  const numberOfRoutesWithData = data.routes.filter(
    (route) => route.estimatedResultBytes > 0,
  )

  return (
    <div className="min-w-0 pb-2">
      <PageTitle
        title="Database Egress"
        subtitle="See which backend routes return the most data from PostgreSQL."
        action={
          <GhostButton onClick={reload} disabled={loading}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            >
              <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {loading ? "Refreshing..." : "Refresh"}
          </GhostButton>
        }
      />

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700"
        >
          {error}
        </p>
      )}

      <StatGrid className="mb-4 grid-cols-1 sm:grid-cols-3">
        <StatCard
          label="Estimated DB result data"
          value={formatBytes(data.totalEstimatedResultBytes)}
          detail="Since this instance started"
        />
        <StatCard
          label="Database queries"
          value={data.totalQueries.toLocaleString()}
          detail="Results observed by the backend"
        />
        <StatCard
          label="Routes / jobs tracked"
          value={data.routes.length.toLocaleString()}
          detail="Including background transfers"
        />
      </StatGrid>

      <div className="mb-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.85fr)]">
        <Card className="min-w-0 p-4 sm:p-5">
          <div>
            <h2 className="text-[15px] font-semibold text-[#18251c]">
              Estimated data by route
            </h2>
            <p className="mt-1 text-[12px] text-[#718176]">
              Top routes and jobs by cumulative query-result size.
            </p>
          </div>
          {hasChartData ? (
            <div className="mt-4 h-[300px] min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={chartRoutes}
                  layout="vertical"
                  margin={{ top: 4, right: 18, bottom: 4, left: 4 }}
                >
                  <CartesianGrid
                    horizontal={false}
                    stroke="#edf1ee"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    type="number"
                    tickFormatter={(value) => formatBytes(Number(value))}
                    tick={{ fill: "#8fa394", fontSize: 10 }}
                    axisLine={{ stroke: "#eef1ef" }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={150}
                    tickFormatter={(value) => {
                      const label = String(value)
                      return label.length > 23
                        ? `${label.slice(0, 22)}…`
                        : label
                    }}
                    tick={{ fill: "#718176", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#f6f9f7" }}
                    formatter={(value) => [formatBytes(Number(value)), "Result data"]}
                    contentStyle={{
                      border: "1px solid #e7ece8",
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Bar
                    dataKey="estimatedResultBytes"
                    name="Result data"
                    fill="#3a7d4e"
                    radius={[0, 5, 5, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-[12px] text-[#8fa394]">
              {loading
                ? "Loading chart data..."
                : "No estimated result data to graph yet."}
            </p>
          )}
        </Card>

        <Card className="min-w-0 p-4 sm:p-5">
          <div>
            <h2 className="text-[15px] font-semibold text-[#18251c]">
              Share of tracked data
            </h2>
            <p className="mt-1 text-[12px] text-[#718176]">
              Top five routes compared with the remaining routes.
            </p>
          </div>
          {hasChartData ? (
            <>
              <div className="mt-3 h-[220px] min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie
                      data={shareChartData}
                      dataKey="estimatedResultBytes"
                      nameKey="label"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {shareChartData.map((route, index) => (
                        <Cell
                          key={route.label}
                          fill={chartColors[index % chartColors.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, name) => [
                        formatBytes(Number(value)),
                        String(name),
                      ]}
                      contentStyle={{
                        border: "1px solid #e7ece8",
                        borderRadius: 12,
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                {shareChartData.map((route, index) => {
                  const share =
                    (route.estimatedResultBytes /
                      data.totalEstimatedResultBytes) *
                    100
                  return (
                    <div
                      key={route.label}
                      className="flex items-center justify-between gap-3 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              chartColors[index % chartColors.length],
                          }}
                        />
                        <span className="truncate text-[#5a6b5e]">
                          {route.label}
                        </span>
                      </div>
                      <span className="shrink-0 font-medium text-[#26352b]">
                        {share.toFixed(1)}%
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <p className="py-16 text-center text-[12px] text-[#8fa394]">
              {loading
                ? "Loading chart data..."
                : "No estimated result data to graph yet."}
            </p>
          )}
        </Card>
      </div>

      <Card className="mb-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[#18251c]">
              Highest data-returning routes
            </h2>
            <p className="mt-1 text-[12px] text-[#718176]">
              Ranked by estimated query-result size. Background jobs are listed separately.
              This view refreshes every 10 seconds.
            </p>
          </div>
          {data.instanceStartedAt && (
            <p className="text-[11px] text-[#8fa394]">
              Tracking since {new Date(data.instanceStartedAt).toLocaleString()}
            </p>
          )}
        </div>

        {loading && data.routes.length === 0 ? (
          <p className="mt-6 text-center text-[12px] text-[#8fa394]">
            Loading database egress estimates...
          </p>
        ) : numberOfRoutesWithData.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#eef1ef] text-[10px] uppercase tracking-wide text-[#8fa394]">
                  <th className="py-2 pr-3 font-semibold">Route / job</th>
                  <th className="py-2 px-3 text-right font-semibold">Requests / runs</th>
                  <th className="py-2 px-3 text-right font-semibold">Queries</th>
                  <th className="py-2 px-3 text-right font-semibold">Share</th>
                  <th className="py-2 pl-3 text-right font-semibold">Estimated data</th>
                </tr>
              </thead>
              <tbody>
                {numberOfRoutesWithData.map((route) => {
                  const share =
                    data.totalEstimatedResultBytes > 0
                      ? (route.estimatedResultBytes /
                          data.totalEstimatedResultBytes) *
                        100
                      : 0
                  return (
                    <tr
                      key={`${route.method} ${route.path}`}
                      className="border-b border-[#f2f4f2] last:border-0"
                    >
                      <td className="py-3 pr-3 font-mono text-[#2d3830]">
                        {route.method} {route.path}
                      </td>
                      <td className="py-3 px-3 text-right text-[#5a6b5e]">
                        {route.requests.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right text-[#5a6b5e]">
                        {route.queryCount.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right text-[#5a6b5e]">
                        {share.toFixed(1)}%
                      </td>
                      <td className="py-3 pl-3 text-right font-medium text-[#2f7043]">
                        {formatBytes(route.estimatedResultBytes)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-6 rounded-xl bg-[#f7f9f7] px-4 py-8 text-center text-[12px] text-[#8fa394]">
            {loading
              ? "Loading database egress estimates..."
              : "No database query results have been tracked since this instance started."}
          </p>
        )}
      </Card>

      <Card className="border-[#e7ece8] bg-[#f8faf8] p-4 sm:p-5">
        <h2 className="text-[13px] font-semibold text-[#26352b]">
          How to read this estimate
        </h2>
        <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-[#718176]">
          <li>
            Query-result bytes are estimated from serialized rows. Backup transfers use
            the dump file size.
          </li>
          <li>
            This is not Supabase’s exact billable egress; protocol overhead and traffic
            outside this backend are not included.
          </li>
          <li>
            Metrics are held in memory for this Railway instance and reset when it
            restarts. Supabase Usage remains the source for billed totals.
          </li>
        </ul>
      </Card>
    </div>
  )
}

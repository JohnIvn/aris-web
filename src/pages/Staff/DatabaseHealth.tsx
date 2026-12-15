import { useResource } from "@/hooks/useResource";

export default function DatabaseHealth() {
  const metrics = useResource("/system/database/metrics", {
    clusterStatus: "", clusterDetail: "", databaseSizeBytes: 0, activeConnections: 0, maxConnections: 0,
  });
  const checks = useResource<{ id: string; name: string; status: string; desc: string }[]>("/system/database/health-checks", []);
  return <section className="max-w-3xl space-y-4 p-4">
    <header className="flex justify-between items-center"><h1 className="text-2xl font-semibold">Database health</h1>
      <button disabled={metrics.loading || checks.loading} onClick={() => { metrics.reload(); checks.reload(); }}>Refresh</button>
    </header>
    {metrics.error && <p role="alert">{metrics.error}</p>}
    {metrics.loading ? <p>Loading metrics?</p> : !metrics.error && <div className="rounded-xl border bg-white p-4 space-y-1">
      <h2 className="font-semibold">{metrics.data.clusterStatus}</h2><p>{metrics.data.clusterDetail}</p>
      <p>Connections: {metrics.data.activeConnections} / {metrics.data.maxConnections}</p>
      <p>Database size: {(metrics.data.databaseSizeBytes / 1048576).toFixed(1)} MiB</p>
    </div>}
    {checks.error && <p role="alert">{checks.error}</p>}
    {checks.data.map(check => <article key={check.id} className="rounded-xl border bg-white p-4">
      <strong>{check.name} ? {check.status}</strong><p>{check.desc}</p>
    </article>)}
  </section>;
}

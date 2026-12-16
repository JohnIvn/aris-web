import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader } from "@/components/ui";
import { analyze, type ReportSlug, type Row } from "./reportAnalytics";

type Summary = ReturnType<typeof analyze>;
type ChartProps = {
  slug: ReportSlug; period: string; rows: Row[]; summary: Summary; prior: Summary | null;
  group: string; day: string; pickGroup: (value: string) => void; pickDay: (value: string) => void;
};
const green = "#37764f", blue = "#4684aa", amber = "#b87524", violet = "#8365a5";
const tick = { fontSize: 11, fill: "#617167" };
const submissionColors: Record<string, string> = {
  "Both submitted": green, "AR only": blue, "DTR only": amber, "Neither submitted": "#af6860",
};

export function cutoffDays(period: string) {
  const start = new Date(period + "T00:00:00Z");
  const end = new Date(start);
  if (start.getUTCDate() === 1) end.setUTCDate(15);
  else end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const days: string[] = [];
  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    days.push(date.toISOString().slice(0, 10));
  }
  return days;
}

function Plot({ children, height = 245 }: { children: React.ReactElement; height?: number }) {
  return <div className="min-w-0 text-xs" style={{ height }}><ResponsiveContainer width="100%" height="100%" minWidth={0}>{children}</ResponsiveContainer></div>;
}
const byDay = (value: string) => String(Number(value.slice(-2)));

export default function ReportGraph({ slug, period, rows, summary, prior, group, day, pickGroup, pickDay }: ChartProps) {
  const { groups } = summary;
  const days = cutoffDays(period);
  let title = summary.title;
  let description = "";
  let graph: React.ReactNode;
  switch (slug) {
    case "cutoff-completion": {
      description = "Select a submission combination to see the faculty list.";
      graph = <div className="grid items-center gap-4 sm:grid-cols-2">
        <div className="relative">
          <Plot height={220}><PieChart><Pie data={groups} nameKey="label" dataKey="value" innerRadius="64%" outerRadius="86%" paddingAngle={2}
            onClick={(_, index) => pickGroup(groups[index].label)} cursor="pointer" isAnimationActive={false}>
            {groups.map(g => <Cell key={g.label} fill={submissionColors[g.label]} opacity={group && group !== g.label ? .35 : 1} />)}
          </Pie><Tooltip /></PieChart></Plot>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <strong className="text-3xl text-[#192e20]">{rows.length}</strong><span className="text-xs text-[#65776a]">faculty</span>
          </div>
        </div>
        <div className="grid gap-2">{groups.map(g => <button key={g.label} aria-pressed={group === g.label} onClick={() => pickGroup(g.label)}
          className="flex items-center gap-2 rounded-xl bg-[#f5f8f6] px-3 py-3 text-left text-xs hover:bg-[#e9f1eb]">
          <span className="h-2.5 w-2.5 rounded-full" style={{background: submissionColors[g.label]}} />{g.label}
          <strong className="ml-auto">{g.value}</strong></button>)}</div>
      </div>;
      break;
    }
    case "teaching-coverage": {
      description = "Teaching hours for each course in the selected and preceding cutoffs.";
      const before = new Map(prior?.groups.map(g => [g.label, g.value]));
      const now = new Map(groups.map(g => [g.label, g.value]));
      const courses = [...new Set([...now.keys(), ...before.keys()])].map(label => ({
        label, Current: now.get(label) ?? 0, Previous: before.get(label) ?? 0,
      }));
      graph = <div className="max-h-96 overflow-y-auto"><Plot height={Math.max(200, courses.length * 46 + 60)}>
        <BarChart layout="vertical" data={courses} margin={{left: 6, right: 18}}>
          <CartesianGrid horizontal={false} stroke="#e5ece7" /><XAxis type="number" tick={tick} unit=" h" />
          <YAxis type="category" dataKey="label" width={106} tick={tick} interval={0} tickFormatter={v => v.length > 16 ? v.slice(0, 15) + "…" : v} />
          <Tooltip /><Legend /><Bar dataKey="Current" fill={green} radius={[0,4,4,0]} cursor="pointer" onClick={(_, i) => pickGroup(courses[i].label)} />
          {prior && <Bar dataKey="Previous" fill="#a6bfcf" radius={[0,4,4,0]} />}
        </BarChart></Plot></div>;
      break;
    }
    case "attendance-exceptions": {
      title = "Daily attendance exceptions";
      description = "Each series counts one issue type. A single DTR entry can have multiple issues.";
      const data = days.map(date => ({ date, counts: Object.fromEntries(groups.map(g => [g.label, g.rows.filter(r => r.Date === date).length])) }));
      graph = <Plot><BarChart data={data}><CartesianGrid vertical={false} stroke="#e5ece7" />
        <XAxis dataKey="date" tickFormatter={byDay} tick={tick} /><YAxis allowDecimals={false} tick={tick} width={32} />
        <Tooltip /><Legend />{groups.map(g => <Bar key={g.label} name={g.label} dataKey={r => r.counts[g.label]} stackId="issues"
          fill={g.label === "Missing time in" ? blue : g.label === "Missing time out" ? amber : violet}
          cursor="pointer" onClick={(_, i) => { pickGroup(g.label); pickDay(data[i].date); }} />)}
      </BarChart></Plot>;
      break;
    }
    case "meeting-coverage": {
      title = "Meetings across the cutoff";
      description = "Daily meeting records and sessions marked completed or summarized.";
      const data = days.map(date => {
        const sessions = rows.filter(r => r.Date === date);
        return { date, Recorded: sessions.length, Completed: sessions.filter(r => ["completed","summarized"].includes(String(r.Status).toLowerCase())).length };
      });
      graph = <Plot><AreaChart data={data} onClick={state => { if (typeof state.activeLabel === "string") pickDay(state.activeLabel); }}><CartesianGrid vertical={false} stroke="#e5ece7" />
        <XAxis dataKey="date" tickFormatter={byDay} tick={tick} /><YAxis allowDecimals={false} width={32} tick={tick} />
        <Tooltip /><Legend /><Area dataKey="Recorded" stroke={blue} fill="#dfedf4" activeDot={{ r: 5 }} />
        <Area dataKey="Completed" stroke={green} fill="#b9d7c3" activeDot={{ r: 5 }} />
      </AreaChart></Plot>;
      break;
    }
    case "approval-turnaround": {
      title = "Age of the pending queue";
      description = "Pending documents by review stage and calendar days since submission.";
      const buckets = ["0–2 days", "3–7 days", "8+ days", "Undated"];
      const data = groups.map(g => {
        const counts = [0,0,0,0];
        for (const row of g.rows) {
          const age = row["Days pending"];
          counts[age == null ? 3 : Number(age) <= 2 ? 0 : Number(age) <= 7 ? 1 : 2]++;
        }
        return { stage: g.label, ...Object.fromEntries(buckets.map((key,i) => [key, counts[i]])) };
      });
      graph = <div className="max-h-96 overflow-y-auto"><Plot height={Math.max(200, data.length * 38 + 70)}>
        <BarChart data={data} layout="vertical"><CartesianGrid horizontal={false} stroke="#e5ece7" />
          <XAxis type="number" allowDecimals={false} tick={tick} /><YAxis type="category" dataKey="stage" width={118} tick={tick} interval={0} />
          <Tooltip /><Legend />{buckets.map((key,i) => <Bar key={key} dataKey={key} stackId="age" fill={[green,amber,"#ae625a","#94a39a"][i]}
            cursor="pointer" onClick={(_, index) => pickGroup(data[index].stage)} />)}
        </BarChart></Plot></div>;
      break;
    }
    case "meeting-actions": {
      title = "Deadlines by task owner";
      description = "Compare assigned workload and identify owners whose actions still need deadlines.";
      const data = groups.map(g => {
        const dated = g.rows.filter(r => String(r.Due ?? "").trim()).length;
        return { owner: g.label, "With deadline": dated, "Missing deadline": g.value - dated };
      });
      graph = <div className="overflow-x-auto"><div style={{minWidth: Math.max(260, data.length * 90)}}><Plot>
        <BarChart data={data}><CartesianGrid vertical={false} stroke="#e5ece7" />
          <XAxis dataKey="owner" tick={tick} interval={0} tickFormatter={v => v.length > 12 ? v.slice(0,11) + "…" : v} />
          <YAxis allowDecimals={false} width={32} tick={tick} /><Tooltip /><Legend />
          {["With deadline","Missing deadline"].map((key,i) => <Bar key={key} dataKey={key} fill={i ? amber : violet} stackId="tasks"
            maxBarSize={44} cursor="pointer" onClick={(_, index) => pickGroup(data[index].owner)} />)}
        </BarChart></Plot></div></div>;
      break;
    }
    case "faculty-timeline": {
      title = "Faculty activity by day";
      description = "Distinct faculty with an AR, DTR, or meeting record on each date.";
      const sources = ["AR","DTR","Meeting"];
      const data = days.map(date => ({ date, ...Object.fromEntries(sources.map(source => [source,
        new Set(rows.filter(r => r.Date === date && r.Record === source && r["Employee ID"]).map(r => r["Employee ID"])).size])) }));
      graph = <Plot><LineChart data={data} onClick={state => { if (typeof state.activeLabel === "string") pickDay(state.activeLabel); }}><CartesianGrid vertical={false} stroke="#e5ece7" />
        <XAxis dataKey="date" tickFormatter={byDay} tick={tick} /><YAxis allowDecimals={false} width={32} tick={tick} />
        <Tooltip /><Legend />{sources.map((key,i) => <Line key={key} dataKey={key} stroke={[green,blue,violet][i]} strokeWidth={2.5}
          strokeDasharray={["","6 3","2 3"][i]} dot={{r: 2}} activeDot={{ r: 5 }} />)}
      </LineChart></Plot>;
      break;
    }
  }
  const daily = ["attendance-exceptions","meeting-coverage","faculty-timeline"].includes(slug);
  const hasData = slug === "teaching-coverage" ? groups.length || prior?.groups.length : daily ? rows.length : groups.length;
  return <Card className="min-w-0">
    <CardHeader title={title} titleColor="#314c3a" description={description} />
    <div className="mt-5">{hasData ? graph : <p className="rounded-xl bg-[#f6f8f7] px-4 py-8 text-center text-sm text-[#68776d]">No qualifying records for this graph.</p>}</div>
    {slug !== "cutoff-completion" && rows.length > 0 && <div className="mt-3 flex flex-wrap gap-2 border-t border-[#edf1ee] pt-3">
      <select aria-label={summary.title} className="max-w-full rounded-lg border border-[#dce5df] px-2 py-1.5 text-xs" value={group} onChange={e => pickGroup(e.target.value)}>
        <option value="">{summary.title} · All</option>{groups.map(g => <option key={g.label}>{g.label}</option>)}
      </select>
      {daily && <select aria-label="Supporting records date" className="rounded-lg border border-[#dce5df] px-2 py-1.5 text-xs" value={day} onChange={e => pickDay(e.target.value)}>
        <option value="">All dates</option>{days.map(date => <option key={date}>{date}</option>)}
      </select>}
    </div>}
  </Card>;
}

import { useEffect, useRef, useState } from "react";
import { Card, CardHeader, PrimaryButton, StatCard } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";

type ScheduleDay = {
  weekday: number;
  expected_start: string;
  expected_end: string;
  grace_minutes: number;
};
type AttendancePolicy = {
  professor_id: string;
  employee_id: string;
  professor_name: string;
  department: string | null;
  required_weekly_hours: number | null;
  schedule: ScheduleDay[];
};
type AttendanceDay = {
  date: string;
  expectedStart: string;
  expectedEnd: string;
  graceMinutes: number;
  timeIn: string | null;
  timeOut: string | null;
  renderedHours: number;
  status: string;
  issues: string[];
};
type ProfessorWeek = {
  professorId: string;
  employeeId: string;
  name: string;
  department: string | null;
  requiredWeeklyHours: number | null;
  renderedHours: number;
  remainingHours: number | null;
  compliant: boolean | null;
  days: AttendanceDay[];
};
type AttendanceWeek = {
  weekStart: string;
  weekEnd: string;
  professors: ProfessorWeek[];
};

const emptyPolicies: AttendancePolicy[] = [];
const emptyWeek: AttendanceWeek = {
  weekStart: "",
  weekEnd: "",
  professors: [],
};
const weekdays = [
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
  [0, "Sunday"],
] as const;
const control =
  "h-9 rounded-lg border border-[#dce5df] bg-white px-2.5 text-sm text-[#314c3a]";
const numberFormat = new Intl.NumberFormat("en-PH", {
  maximumFractionDigits: 1,
});

function manilaToday() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Manila",
  }).format(new Date());
}

function mondayOf(date: string) {
  const monday = new Date(`${date}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

function hours(value: number) {
  return `${numberFormat.format(value)} h`;
}

function statusColor(status: string) {
  if (status === "Compliant" || status === "Complete") {
    return "bg-[#edf6ef] text-[#287344]";
  }
  if (
    status === "Needs setup" ||
    status === "In progress" ||
    status === "Week in progress" ||
    status === "Scheduled"
  ) {
    return "bg-[#f4f6f4] text-[#617066]";
  }
  return "bg-[#fff2e8] text-[#a64b18]";
}

export default function AttendanceMonitoring() {
  const [weekDate, setWeekDate] = useState(manilaToday);
  const [selectedProfessor, setSelectedProfessor] = useState("");
  const [requiredHours, setRequiredHours] = useState("");
  const [schedule, setSchedule] = useState<ScheduleDay[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const policies = useResource<AttendancePolicy[]>(
    "/analytics/attendance-monitoring/policies",
    emptyPolicies,
  );
  const week = useResource<AttendanceWeek>(
    `/analytics/attendance-monitoring/week?start=${weekDate}`,
    emptyWeek,
  );
  const reloadWeek = useRef(week.reload);
  reloadWeek.current = week.reload;

  useEffect(() => {
    const timer = window.setInterval(() => reloadWeek.current(), 60_000);
    return () => window.clearInterval(timer);
  }, [weekDate]);

  useEffect(() => {
    if (
      !selectedProfessor &&
      policies.data.length > 0
    ) {
      setSelectedProfessor(policies.data[0].professor_id);
    }
  }, [policies.data, selectedProfessor]);

  const selected = policies.data.find(
    (professor) => professor.professor_id === selectedProfessor,
  );

  useEffect(() => {
    setRequiredHours(
      selected?.required_weekly_hours == null
        ? ""
        : String(selected.required_weekly_hours),
    );
    setSchedule(selected?.schedule.map((day) => ({ ...day })) ?? []);
    setMessage("");
    setError("");
  }, [selected]);

  async function savePolicy() {
    if (!selected) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      await saveResource(
        `/analytics/attendance-monitoring/policies/${selected.professor_id}`,
        {
          required_weekly_hours: Number(requiredHours),
          schedule: schedule.map((day) => ({
            ...day,
            grace_minutes: Number(day.grace_minutes),
          })),
        },
        "PUT",
      );
      setMessage("Attendance rules saved.");
      policies.reload();
      week.reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to save attendance rules.",
      );
    } finally {
      setSaving(false);
    }
  }

  function toggleDay(weekday: number, enabled: boolean) {
    setSchedule((current) => {
      if (!enabled) return current.filter((day) => day.weekday !== weekday);
      return [
        ...current,
        {
          weekday,
          expected_start: "",
          expected_end: "",
          grace_minutes: 0,
        },
      ].sort((a, b) => weekdays.findIndex(([day]) => day === a.weekday) -
        weekdays.findIndex(([day]) => day === b.weekday));
    });
  }

  function updateDay(weekday: number, changes: Partial<ScheduleDay>) {
    setSchedule((current) =>
      current.map((day) =>
        day.weekday === weekday ? { ...day, ...changes } : day,
      ),
    );
  }

  const configured = week.data.professors.filter(
    (professor) => professor.requiredWeeklyHours != null,
  );
  const exceptions = week.data.professors.reduce(
    (total, professor) =>
      total +
      professor.days.reduce(
        (count, day) => count + day.issues.length,
        0,
      ),
    0,
  );
  const belowHours = week.data.professors.filter(
    (professor) => professor.compliant === false,
  ).length;
  const validHours =
    requiredHours !== "" &&
    Number.isFinite(Number(requiredHours)) &&
    Number(requiredHours) > 0 &&
    Number(requiredHours) <= 168;
  const validSchedule =
    schedule.length > 0 &&
    schedule.every(
      (day) =>
        /^\d{2}:\d{2}$/.test(day.expected_start) &&
        /^\d{2}:\d{2}$/.test(day.expected_end) &&
        day.expected_end > day.expected_start,
    );

  return (
    <div className="mb-5 space-y-3">
      <Card>
        <CardHeader
          title="Weekly professor attendance"
          titleColor="#314c3a"
          description="Rendered hours and attendance exceptions are calculated from DTR entries and linked biometric punches."
          action={
            <label className="flex items-center gap-2 text-xs text-[#5a6b5e]">
              Week of
              <input
                type="date"
                className={control}
                value={weekDate}
                onChange={(event) => {
                  if (event.target.value) {
                    setWeekDate(mondayOf(event.target.value));
                  }
                }}
              />
            </label>
          }
        />
        {week.loading ? (
          <p role="status" className="py-5 text-sm text-[#5a6b5e]">
            Loading weekly attendance…
          </p>
        ) : week.error ? (
          <p role="alert" className="py-5 text-sm text-red-700">
            Unable to load weekly attendance.
          </p>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <StatCard
                label="Configured professors"
                value={`${configured.length} / ${week.data.professors.length}`}
                detail="Have weekly hours and a work schedule"
              />
              <StatCard
                label="Attendance exceptions"
                value={exceptions}
                detail="Missing or out-of-schedule time records"
              />
              <StatCard
                label="Below weekly hours"
                value={belowHours}
                detail="Completed weeks only"
              />
            </div>
            <p className="mt-3 text-[11px] text-[#718576]">
              Rules must be configured per professor. In-app alerts go to active staff assigned the HR role and are checked every minute.
            </p>
          </>
        )}
      </Card>

      <Card>
        <CardHeader
          title={`Attendance · ${week.data.weekStart || "selected week"} – ${week.data.weekEnd || ""}`}
          titleColor="#314c3a"
        />
        {week.loading ? (
          <p className="py-5 text-sm text-[#5a6b5e]">Loading…</p>
        ) : week.error ? (
          <button
            type="button"
            className="py-5 text-sm text-[#3a7d4e] underline"
            onClick={week.reload}
          >
            Retry loading weekly attendance
          </button>
        ) : week.data.professors.length === 0 ? (
          <p className="py-5 text-sm text-[#5a6b5e]">
            No professors are available.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-[12px] text-[#3d4a41]">
              <thead className="border-y border-[#e2e8e4] bg-[#f7f9f8] text-[11px] text-[#6b7a6f]">
                <tr>
                  <th className="px-3 py-2.5">Professor</th>
                  <th className="px-3 py-2.5">Rendered / required</th>
                  <th className="px-3 py-2.5">Remaining</th>
                  <th className="px-3 py-2.5">Weekly status</th>
                  <th className="px-3 py-2.5">Daily records</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee]">
                {week.data.professors.map((professor) => {
                  const status =
                    professor.requiredWeeklyHours == null
                      ? "Needs setup"
                      : professor.compliant == null
                        ? "Week in progress"
                        : professor.compliant
                          ? "Compliant"
                          : "Below required";
                  return (
                    <tr key={professor.professorId}>
                      <td className="px-3 py-3">
                        <div className="font-semibold">{professor.name}</div>
                        <div className="text-[11px] text-[#718576]">
                          {professor.employeeId}
                          {professor.department
                            ? ` · ${professor.department}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        {hours(professor.renderedHours)} /{" "}
                        {professor.requiredWeeklyHours == null
                          ? "Not set"
                          : hours(professor.requiredWeeklyHours)}
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        {professor.remainingHours == null
                          ? "—"
                          : hours(professor.remainingHours)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusColor(status)}`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <details>
                          <summary className="cursor-pointer text-[#3a7d4e]">
                            {professor.days.length} scheduled day(s)
                          </summary>
                          <div className="mt-2 space-y-1">
                            {professor.days.map((day) => (
                              <div
                                key={day.date}
                                className="grid gap-1 rounded-lg bg-[#f7f9f8] p-2 sm:grid-cols-[1fr_1fr_auto]"
                              >
                                <span>
                                  {day.date}: {day.timeIn ?? "—"} –{" "}
                                  {day.timeOut ?? "—"}
                                </span>
                                <span>
                                  {hours(day.renderedHours)} · expected{" "}
                                  {day.expectedStart}–{day.expectedEnd}
                                </span>
                                <span
                                  className={`w-fit rounded-full px-2 py-0.5 text-[10px] ${statusColor(day.status)}`}
                                >
                                  {day.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Professor attendance rules"
          titleColor="#314c3a"
          description="Set each professor’s weekly required hours, scheduled workdays, expected times, and grace period."
        />
        {policies.loading ? (
          <p role="status" className="py-5 text-sm text-[#5a6b5e]">
            Loading professor list…
          </p>
        ) : policies.error ? (
          <p role="alert" className="py-5 text-sm text-red-700">
            Unable to load professor attendance rules.
          </p>
        ) : policies.data.length === 0 ? (
          <p className="py-5 text-sm text-[#5a6b5e]">
            No professors are available.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <label className="grid max-w-xl gap-1.5 text-xs font-semibold text-[#526559]">
              Professor
              <select
                className={control}
                value={selectedProfessor}
                onChange={(event) => setSelectedProfessor(event.target.value)}
              >
                {policies.data.map((professor) => (
                  <option
                    key={professor.professor_id}
                    value={professor.professor_id}
                  >
                    {professor.professor_name} · {professor.employee_id}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid w-48 gap-1.5 text-xs font-semibold text-[#526559]">
              Required hours per week
              <input
                className={control}
                type="number"
                min="0.01"
                max="168"
                step="0.25"
                value={requiredHours}
                onChange={(event) => setRequiredHours(event.target.value)}
              />
            </label>
            <div className="overflow-x-auto">
              <table className="w-full max-w-4xl text-left text-xs">
                <thead className="border-y border-[#e2e8e4] bg-[#f7f9f8] text-[#6b7a6f]">
                  <tr>
                    <th className="px-2 py-2">Workday</th>
                    <th className="px-2 py-2">Expected time-in</th>
                    <th className="px-2 py-2">Expected time-out</th>
                    <th className="px-2 py-2">Grace minutes</th>
                  </tr>
                </thead>
                <tbody>
                  {weekdays.map(([weekday, label]) => {
                    const day = schedule.find(
                      (entry) => entry.weekday === weekday,
                    );
                    return (
                      <tr
                        key={weekday}
                        className="border-b border-[#edf1ee] text-[#526559]"
                      >
                        <td className="px-2 py-2">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={!!day}
                              onChange={(event) =>
                                toggleDay(weekday, event.target.checked)
                              }
                            />
                            {label}
                          </label>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`${label} expected time-in`}
                            className={control}
                            type="time"
                            disabled={!day}
                            value={day?.expected_start ?? ""}
                            onChange={(event) =>
                              updateDay(weekday, {
                                expected_start: event.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`${label} expected time-out`}
                            className={control}
                            type="time"
                            disabled={!day}
                            value={day?.expected_end ?? ""}
                            onChange={(event) =>
                              updateDay(weekday, {
                                expected_end: event.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`${label} grace minutes`}
                            className={`${control} w-24`}
                            type="number"
                            min="0"
                            max="120"
                            step="1"
                            disabled={!day}
                            value={day?.grace_minutes ?? 0}
                            onChange={(event) =>
                              updateDay(weekday, {
                                grace_minutes: Number(event.target.value),
                              })
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {message && (
              <p role="status" className="text-sm text-[#287344]">
                {message}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <PrimaryButton
              disabled={saving || !validHours || !validSchedule}
              onClick={() => void savePolicy()}
            >
              {saving ? "Saving…" : "Save attendance rules"}
            </PrimaryButton>
          </div>
        )}
      </Card>
    </div>
  );
}

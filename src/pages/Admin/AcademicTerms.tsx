import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck2,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  RotateCcw,
  Save,
  Sun,
} from "lucide-react";
import {
  Badge,
  Card,
  CardHeader,
  GhostButton,
  PageTitle,
  PrimaryButton,
} from "@/components/ui";
import { apiClient } from "@/services/apiClient";

type Semester = "1st" | "2nd" | "Summer";

type AcademicTerm = {
  id: string;
  academic_year: string;
  semester: Semester;
  start_date: string;
  end_date: string;
  updated_at?: string;
};

const SEMESTERS: Semester[] = ["1st", "2nd", "Summer"];

const SEMESTER_META: Record<
  Semester,
  {
    label: string;
    hint: string;
    Icon: typeof BookOpen;
  }
> = {
  "1st": {
    label: "1st Semester",
    hint: "First regular academic term",
    Icon: BookOpen,
  },
  "2nd": {
    label: "2nd Semester",
    hint: "Second regular academic term",
    Icon: Layers,
  },
  Summer: {
    label: "Summer Term",
    hint: "Mid-year / short term",
    Icon: Sun,
  },
};

function defaultAcademicYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  return now.getMonth() >= 5 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

function formatReadableDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

function countDaysInclusive(start: string, end: string): number | null {
  if (!start || !end || end < start) return null;
  const s = new Date(`${start}T00:00:00`).getTime();
  const e = new Date(`${end}T00:00:00`).getTime();
  return Math.round((e - s) / 86_400_000) + 1;
}

export default function AcademicTerms() {
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>(defaultAcademicYear);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [pickerBaseYear, setPickerBaseYear] = useState<number>(
    () => Number(defaultAcademicYear().split("-")[0]) - 4,
  );
  const yearPickerRef = useRef<HTMLDivElement>(null);
  const [drafts, setDrafts] = useState<
    Record<Semester, { start_date: string; end_date: string }>
  >({
    "1st": { start_date: "", end_date: "" },
    "2nd": { start_date: "", end_date: "" },
    Summer: { start_date: "", end_date: "" },
  });
  const [loading, setLoading] = useState(true);
  const [savingSem, setSavingSem] = useState<Semester | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!yearPickerOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        yearPickerRef.current &&
        !yearPickerRef.current.contains(e.target as Node)
      ) {
        setYearPickerOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setYearPickerOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [yearPickerOpen]);

  function selectStartYear(startYear: number) {
    const sy = `${startYear}-${startYear + 1}`;
    setSelectedYear(sy);
    setYearPickerOpen(false);
    setNotice(null);
    setError(null);
  }

  async function loadTerms() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiClient.get<AcademicTerm[]>("/academic-terms");
      setTerms(Array.isArray(data) ? data : []);
    } catch {
      setError("Failed to load semester schedules.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTerms();
  }, []);

  useEffect(() => {
    const next: Record<Semester, { start_date: string; end_date: string }> = {
      "1st": { start_date: "", end_date: "" },
      "2nd": { start_date: "", end_date: "" },
      Summer: { start_date: "", end_date: "" },
    };
    for (const t of terms) {
      if (t.academic_year === selectedYear && SEMESTERS.includes(t.semester)) {
        next[t.semester] = {
          start_date: t.start_date,
          end_date: t.end_date,
        };
      }
    }
    setDrafts(next);
  }, [terms, selectedYear]);

  function findOverlap(
    semester: Semester,
    startDate: string,
    endDate: string,
  ): string | null {
    if (!startDate || !endDate) return null;
    for (const other of SEMESTERS) {
      if (other === semester) continue;
      const otherDraft = drafts[other];
      if (!otherDraft.start_date || !otherDraft.end_date) continue;
      if (
        startDate <= otherDraft.end_date &&
        endDate >= otherDraft.start_date
      ) {
        return `${SEMESTER_META[other].label} (${formatReadableDate(otherDraft.start_date)} – ${formatReadableDate(otherDraft.end_date)})`;
      }
    }
    for (const t of terms) {
      if (t.academic_year === selectedYear) continue;
      if (startDate <= t.end_date && endDate >= t.start_date) {
        return `${SEMESTER_META[t.semester].label} AY ${t.academic_year} (${formatReadableDate(t.start_date)} – ${formatReadableDate(t.end_date)})`;
      }
    }
    return null;
  }

  async function handleSave(semester: Semester) {
    const draft = drafts[semester];
    const label = SEMESTER_META[semester].label;
    if (!draft.start_date || !draft.end_date) {
      setError(`Please set both start and end dates for ${label}.`);
      return;
    }
    if (draft.end_date < draft.start_date) {
      setError(`End date must be on or after start date for ${label}.`);
      return;
    }
    const overlap = findOverlap(semester, draft.start_date, draft.end_date);
    if (overlap) {
      setError(`${label} dates cannot intersect with ${overlap}.`);
      return;
    }

    setSavingSem(semester);
    setError(null);
    setNotice(null);
    try {
      await apiClient.put("/academic-terms", {
        academic_year: selectedYear,
        semester,
        start_date: draft.start_date,
        end_date: draft.end_date,
      });
      await loadTerms();
      setNotice(`Saved ${label} for AY ${selectedYear}.`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || `Failed to save ${label}.`;
      setError(msg);
    } finally {
      setSavingSem(null);
    }
  }

  async function handleClear(semester: Semester) {
    const label = SEMESTER_META[semester].label;
    setSavingSem(semester);
    setError(null);
    setNotice(null);
    try {
      await apiClient.delete("/academic-terms", {
        params: { academic_year: selectedYear, semester },
      });
      await loadTerms();
      setNotice(`Cleared ${label} for AY ${selectedYear}.`);
    } catch {
      setError(`Failed to clear ${label}.`);
    } finally {
      setSavingSem(null);
    }
  }

  const configuredYears = useMemo(
    () =>
      [...new Set(terms.map((t) => t.academic_year))].sort((a, b) =>
        b.localeCompare(a),
      ),
    [terms],
  );

  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col gap-5">
      <PageTitle
        title="Semester Dates"
        subtitle="Set non-overlapping start and end dates per term. Unset terms repeat indefinitely on calendars."
        action={
          <div ref={yearPickerRef} className="relative">
            <button
              type="button"
              onClick={() => {
                if (!yearPickerOpen) {
                  const currentStart = Number(selectedYear.split("-")[0]);
                  if (Number.isFinite(currentStart)) {
                    setPickerBaseYear(currentStart - 4);
                  }
                }
                setYearPickerOpen((o) => !o);
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#e2e8e4] bg-white px-3.5 py-2 text-[13px] transition-colors hover:border-[#3a7d4e] hover:bg-[#fafbfa]"
            >
              <CalendarRange className="h-4 w-4 text-[#3a7d4e]" />
              <span className="text-[12px] font-medium text-[#5a6b5e]">
                School Year
              </span>
              <span className="font-bold text-[#111c14]">{selectedYear}</span>
              <ChevronDown
                className={`h-4 w-4 text-[#5a6b5e] transition-transform ${
                  yearPickerOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {yearPickerOpen && (
              <div
                className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-[#e2e8e4] bg-white p-3.5"
                style={{ boxShadow: "0 12px 32px rgba(16,32,20,0.12)" }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Previous years"
                    onClick={() => setPickerBaseYear((y) => y - 12)}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#e2e8e4] text-[#3d4a41] hover:bg-[#f4f6f5]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-[12.5px] font-bold text-[#111c14]">
                    {pickerBaseYear} – {pickerBaseYear + 11}
                  </span>
                  <button
                    type="button"
                    aria-label="Next years"
                    onClick={() => setPickerBaseYear((y) => y + 12)}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#e2e8e4] text-[#3d4a41] hover:bg-[#f4f6f5]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {Array.from({ length: 12 }, (_, idx) => {
                    const startY = pickerBaseYear + idx;
                    const sy = `${startY}-${startY + 1}`;
                    const isSelected = sy === selectedYear;
                    const count = terms.filter(
                      (t) => t.academic_year === sy,
                    ).length;

                    return (
                      <button
                        key={sy}
                        type="button"
                        onClick={() => selectStartYear(startY)}
                        className={`flex cursor-pointer flex-col items-center rounded-xl border px-2 py-2 transition-colors ${
                          isSelected
                            ? "border-[#3a7d4e] bg-[#3a7d4e] text-white"
                            : "border-transparent bg-[#fafbfa] text-[#111c14] hover:border-[#cfe5d6] hover:bg-[#eaf4ee]"
                        }`}
                      >
                        <span className="text-[12.5px] font-bold tabular-nums">
                          {startY}
                        </span>
                        <span
                          className={`text-[10px] font-medium tabular-nums ${
                            isSelected
                              ? "text-white/85"
                              : count > 0
                              ? "text-[#2f7043]"
                              : "text-[#8fa394]"
                          }`}
                        >
                          {sy}
                          {count > 0 ? ` · ${count}/3` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        }
      />

      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#f5c6c6] bg-[#fbecec] px-4 py-3 text-[13px] font-medium text-[#c0392b]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#cfe5d6] bg-[#eaf4ee] px-4 py-3 text-[13px] font-medium text-[#2f7043]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <Card className="flex flex-1 flex-col">
        <CardHeader
          title={`AY ${selectedYear} Schedule`}
          titleColor="#111c14"
          action={
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#eaf4ee] px-2.5 py-1 text-[11.5px] font-semibold text-[#2f7043]">
              <CalendarCheck2 className="h-3.5 w-3.5" />
              {
                SEMESTERS.filter((s) =>
                  terms.some(
                    (t) => t.academic_year === selectedYear && t.semester === s,
                  ),
                ).length
              }
              /3 Configured
            </div>
          }
          className="mb-2"
        />

        {loading ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <p className="text-[13px] text-[#8fa394]">
              Loading semester dates…
            </p>
          </div>
        ) : (
          <div className="flex flex-1 flex-col justify-evenly divide-y divide-[#eef1ef]">
            {SEMESTERS.map((sem) => {
              const { label, hint, Icon } = SEMESTER_META[sem];
              const existing = terms.find(
                (t) => t.academic_year === selectedYear && t.semester === sem,
              );
              const draft = drafts[sem];
              const isSaving = savingSem === sem;
              const days = countDaysInclusive(draft.start_date, draft.end_date);
              const weeks =
                days !== null ? Math.max(1, Math.round(days / 7)) : null;
              const invalidRange =
                Boolean(draft.start_date && draft.end_date) &&
                draft.end_date < draft.start_date;
              const overlap =
                !invalidRange && draft.start_date && draft.end_date
                  ? findOverlap(sem, draft.start_date, draft.end_date)
                  : null;
              const isDirty =
                (existing?.start_date ?? "") !== draft.start_date ||
                (existing?.end_date ?? "") !== draft.end_date;

              return (
                <div key={sem} className="py-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-[240px] items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eaf4ee] text-[#3a7d4e]">
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-bold text-[#111c14]">
                            {label}
                          </span>
                          <Badge tone={existing ? "green" : "gray"}>
                            {existing ? "Configured" : "No limit"}
                          </Badge>
                          {isDirty && <Badge tone="amber">Unsaved</Badge>}
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#8fa394]">
                          {days !== null ? (
                            <>
                              <Clock className="h-3.5 w-3.5 text-[#3a7d4e]" />
                              <span>
                                {days} days · ~{weeks} wk
                                {weeks === 1 ? "" : "s"}
                              </span>
                            </>
                          ) : (
                            <span>{hint}</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-[460px]">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#5a6b5e]">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={draft.start_date}
                          onChange={(e) => {
                            setNotice(null);
                            setError(null);
                            setDrafts((prev) => ({
                              ...prev,
                              [sem]: {
                                ...prev[sem],
                                start_date: e.target.value,
                              },
                            }));
                          }}
                          className="w-full rounded-xl border border-[#e2e8e4] bg-[#fafbfa] px-3 py-2 text-[13px] font-medium text-[#111c14] focus:border-[#3a7d4e] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#5a6b5e]">
                          End Date
                        </label>
                        <input
                          type="date"
                          value={draft.end_date}
                          min={draft.start_date || undefined}
                          onChange={(e) => {
                            setNotice(null);
                            setError(null);
                            setDrafts((prev) => ({
                              ...prev,
                              [sem]: {
                                ...prev[sem],
                                end_date: e.target.value,
                              },
                            }));
                          }}
                          className="w-full rounded-xl border border-[#e2e8e4] bg-[#fafbfa] px-3 py-2 text-[13px] font-medium text-[#111c14] focus:border-[#3a7d4e] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      {existing && (
                        <GhostButton
                          onClick={() => void handleClear(sem)}
                          disabled={isSaving}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <RotateCcw className="h-3.5 w-3.5" />
                            Clear
                          </span>
                        </GhostButton>
                      )}
                      <PrimaryButton
                        onClick={() => void handleSave(sem)}
                        disabled={
                          isSaving ||
                          invalidRange ||
                          Boolean(overlap) ||
                          !draft.start_date ||
                          !draft.end_date
                        }
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Save className="h-3.5 w-3.5" />
                          {isSaving ? "Saving…" : "Save"}
                        </span>
                      </PrimaryButton>
                    </div>
                  </div>

                  {(invalidRange || overlap) && (
                    <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-[#c0392b]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {invalidRange
                        ? "End date must be on or after the start date."
                        : `Intersects with ${overlap}.`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {configuredYears.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#eef1ef] pt-4 text-[12px] text-[#5a6b5e]">
            <span className="font-medium">Saved years:</span>
            {configuredYears.map((yr) => {
              const count = terms.filter((t) => t.academic_year === yr).length;
              const active = yr === selectedYear;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => {
                    setSelectedYear(yr);
                    setNotice(null);
                    setError(null);
                  }}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-[#3a7d4e] bg-[#eaf4ee] text-[#2f7043]"
                      : "border-[#e2e8e4] bg-white text-[#3d4a41] hover:bg-[#fafbfa]"
                  }`}
                >
                  {yr} ({count}/3)
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

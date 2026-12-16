import { useState } from "react";
import { Card, GhostButton, PrimaryButton, SearchInput } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";

type Config = { deadline: string; faculty_ids: string[] };
type Faculty = { id: string; name: string; employee_id: string };
export default function CutoffSettings({
  period,
  onSave,
}: {
  period: string;
  onSave: () => void;
}) {
  const settings = useResource<{ config: Config | null; faculty: Faculty[] }>(
    `/analytics/cutoff/${period}/settings`,
    { config: null, faculty: [] },
  );
  const [draft, setDraft] = useState<Config | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const config = settings.data.config;
  async function save() {
    setSaving(true);
    setError("");
    try {
      await saveResource(`/analytics/cutoff/${period}/settings`, draft, "PUT");
      setDraft(null);
      settings.reload();
      onSave();
    } catch {
      setError("Unable to save cutoff settings.");
    } finally {
      setSaving(false);
    }
  }
  if (settings.loading) return <Card>Loading filing settings…</Card>;
  if (settings.error)
    return (
      <Card>
        Filing settings unavailable.{" "}
        <GhostButton onClick={settings.reload}>Retry</GhostButton>
      </Card>
    );
  if (!draft)
    return (
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            {config
              ? `Official deadline ${config.deadline} · ${config.faculty_ids.length} expected faculty`
              : "Set the official deadline and filing roster to calculate timeliness."}
          </p>
          <GhostButton
            onClick={() =>
              setDraft(config ?? { deadline: "", faculty_ids: [] })
            }
          >
            {config ? "Edit filing settings" : "Set filing requirements"}
          </GhostButton>
        </div>
      </Card>
    );
  const visible = settings.data.faculty.filter((f) =>
    (f.name + " " + f.employee_id).toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <Card>
      <div className="grid gap-3">
        <label className="text-sm">
          Official filing deadline{" "}
          <input
            type="date"
            value={draft.deadline}
            className="rounded-lg border p-2"
            onChange={(e) => setDraft({ ...draft, deadline: e.target.value })}
          />
        </label>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Find expected faculty"
        />
        <div className="flex gap-2">
          <GhostButton
            onClick={() =>
              setDraft({
                ...draft,
                faculty_ids: [
                  ...new Set([
                    ...draft.faculty_ids,
                    ...visible.map((f) => f.id),
                  ]),
                ],
              })
            }
          >
            Select all shown
          </GhostButton>
          <span className="self-center text-xs">
            {draft.faculty_ids.length} selected
          </span>
        </div>
        <div className="grid max-h-48 gap-1 overflow-auto">
          {visible.map((f) => (
            <label key={f.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.faculty_ids.includes(f.id)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    faculty_ids: e.target.checked
                      ? [...draft.faculty_ids, f.id]
                      : draft.faculty_ids.filter((id) => id !== f.id),
                  })
                }
              />
              {f.name} · {f.employee_id}
            </label>
          ))}
        </div>
        <div className="flex gap-2">
          <PrimaryButton
            disabled={saving || !draft.deadline || !draft.faculty_ids.length}
            onClick={save}
          >
            Save cutoff settings
          </PrimaryButton>
          <GhostButton disabled={saving} onClick={() => setDraft(null)}>
            Cancel
          </GhostButton>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </Card>
  );
}

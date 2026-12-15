import { Pencil, Plus, ShieldCheck } from "lucide-react";
import { Badge, Card, GhostButton, Modal, PageTitle, PrimaryButton } from "@/components/ui";
import { useRef, useState, type FormEvent } from "react";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";

const permissions = [
  ["manage_curriculum", "Manage curriculum"],
  ["approve_ar", "Approve accomplishment reports"],
  ["approve_dtr", "Approve DTRs"],
  ["manage_support_tickets", "Manage support tickets"],
  ["link_biometric_ids", "Link biometric IDs"],
  ["configure_payroll_rates", "Configure payroll rates"],
  ["view_database_health", "View database health"],
] as const;

export type StaffRole = { id: string; name: string; permissions: string[] };

export default function StaffRoles() {
  const { data: roles, error, loading, reload } = useResource<StaffRole[]>("/staff/roles", []);
  const [draft, setDraft] = useState<StaffRole | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const form = useRef<HTMLFormElement>(null);

  function closeEditor() {
    if (saving) return;
    setDraft(null);
    setMessage("");
  }

  function edit(role: StaffRole) {
    setMessage("");
    setDraft(role);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    setMessage("");
    setSaving(true);
    try {
      if (draft.id) {
        await saveResource(`/staff/roles/${draft.id}`, { permissions: draft.permissions }, "PATCH");
      } else {
        await saveResource("/staff/roles", { name: draft.name.trim(), permissions: draft.permissions });
      }
      setMessage("Role saved.");
      setDraft(null);
      reload();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Unable to save role.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="min-w-0 pb-4">
      <PageTitle
        title="Staff Roles"
        subtitle="Choose which actions staff can perform in ARIS."
        action={
          <PrimaryButton onClick={() => edit({ id: "", name: "", permissions: [] })}>
            <Plus size={16} aria-hidden="true" /> New role
          </PrimaryButton>
        }
      />

      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!draft && message && <p role="status" className="mb-4 rounded-xl bg-[#edf7ef] px-4 py-3 text-sm text-[#316740]">{message}</p>}

      <Card className="overflow-hidden p-0">
        <div className="hidden grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)_auto] gap-4 border-b border-[#e2e8e4] bg-[#f7f9f8] px-5 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#617568] sm:grid">
          <span>Role</span><span>Permissions</span><span>Actions</span>
        </div>
        {loading ? <p role="status" className="p-5 text-sm text-[#617568]">Loading roles...</p>
          : roles.length === 0 && !error ? <p className="p-5 text-sm text-[#617568]">No staff roles yet.</p>
          : <ul className="divide-y divide-[#e2e8e4]">
            {roles.map(role => {
              const granted = permissions.filter(([key]) => role.permissions.includes(key));
              return (
                <li key={role.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-4 sm:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)_auto] sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#edf5ef] text-[#3a7d4e]">
                      <ShieldCheck size={16} aria-hidden="true" />
                    </span>
                    <span className="break-words text-[13px] font-semibold text-[#111c14]">{role.name}</span>
                  </div>
                  <div className="col-span-2 row-start-2 flex flex-wrap gap-1.5 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                    {granted.length ? granted.map(([key, label]) => <Badge key={key} tone="green">{label}</Badge>)
                      : <span className="text-[12px] text-[#617568]">No permissions assigned</span>}
                  </div>
                  <div className="col-start-2 row-start-1 justify-self-end sm:col-start-3">
                    <GhostButton onClick={() => edit(role)}>
                      <Pencil size={14} aria-hidden="true" /> Edit<span className="sr-only"> {role.name}</span>
                    </GhostButton>
                  </div>
                </li>
              );
            })}
          </ul>}
      </Card>

      {draft && (
        <Modal isOpen onClose={closeEditor} title={draft.id ? "Edit role" : "New role"} size="lg" align="left"
          actions={<>
            <GhostButton disabled={saving} onClick={closeEditor}>Cancel</GhostButton>
            <PrimaryButton disabled={saving || !draft.name.trim()} onClick={() => form.current?.requestSubmit()}>
              {saving ? "Saving..." : "Save role"}
            </PrimaryButton>
          </>}>
          <form ref={form} onSubmit={save} className="space-y-4">
            <label className="block text-[12px] font-semibold text-[#405347]">
              Role name
              <input required readOnly={!!draft.id} disabled={saving} value={draft.name}
                onChange={event => setDraft({ ...draft, name: event.target.value })}
                className="mt-1 block h-10 w-full rounded-xl border border-[#dce5df] px-3 text-[13px] font-normal text-[#111c14] outline-none focus:border-[#3a7d4e] read-only:bg-[#f7f9f8]" />
            </label>
            <fieldset disabled={saving}>
              <legend className="mb-2 text-[12px] font-semibold text-[#405347]">Permissions</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {permissions.map(([key, label]) => {
                  const checked = draft.permissions.includes(key);
                  return (
                    <label key={key} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] ${checked ? "border-[#b3d0bb] bg-[#f1f7f2] text-[#315f3f]" : "border-[#e2e8e4] text-[#405347]"}`}>
                      <input type="checkbox" checked={checked} className="size-4 shrink-0 accent-[#3a7d4e]"
                        onChange={event => setDraft({ ...draft, permissions: event.target.checked
                          ? [...draft.permissions, key] : draft.permissions.filter(permission => permission !== key) })} />
                      {label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {message && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>}
          </form>
        </Modal>
      )}
    </section>
  );
}

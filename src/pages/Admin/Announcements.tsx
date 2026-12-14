import { useState, useMemo, useEffect, type ReactNode } from "react";
import { useNavigate, useLocation } from "react-router";
import { BRAND } from "@/config/navigation";
import {
  Card,
  PageTitle,
  PrimaryButton,
  GhostButton,
  Badge,
  Tabs,
  initialsColor,
  SearchInput,
  StatCard,
  StatGrid,
  Modal,
  Toggle,
} from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";

export type Announcement = {
  id: string;
  title: string;
  body: string;
  tag: string;
  category?: string;
  audience: string;
  pinned: boolean;
  isPinned?: boolean;
  status: "draft" | "scheduled" | "sent" | "archived" | string;
  publishedAt: string | null;
  expiresAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  initials: string;
  // Optional: set by the backend when the post was created by an automation
  scheduleId?: string | null;
  automated?: boolean;
};

export type AnnouncementTemplate = {
  id: string;
  name: string;
  title: string;
  body: string;
  category: string;
  audience: string;
  isPinned?: boolean;
  builtin?: boolean;
};

export type ScheduleFrequency = "once" | "daily" | "weekly" | "monthly";

export type AnnouncementSchedule = {
  id: string;
  title: string;
  body: string;
  category: string;
  audience: string;
  isPinned: boolean;
  frequency: ScheduleFrequency;
  time: string; // "HH:mm"
  daysOfWeek: number[]; // 0 = Sun ... 6 = Sat (weekly)
  dayOfMonth: number; // 1-31 (monthly)
  startDate: string; // "YYYY-MM-DD"
  endDate?: string | null;
  active: boolean;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
};

type PageView = "feed" | "automated";

const audienceColor: Record<string, string> = {
  Everyone: "#3a7d4e",
  HR: "#8a63c4",
  Checker: "#3f8ecc",
  Accounting: "#d99a2b",
  Secretary: "#c0653f",
  Professors: "#2b6ca3",
};

const audienceOptions = [
  "Everyone",
  "HR",
  "Checker",
  "Accounting",
  "Secretary",
  "Professors",
];

const categoryOptions = [
  { key: "AR / DTR", desc: "Submission & verification", tone: "green" as const, color: "#3a7d4e" },
  { key: "System", desc: "Maintenance & operations", tone: "amber" as const, color: "#d99a2b" },
  { key: "AI / ML", desc: "Analytics & anomalies", tone: "blue" as const, color: "#3f8ecc" },
  { key: "General", desc: "General information & notices", tone: "gray" as const, color: "#5a6b5e" },
  { key: "Urgent", desc: "High priority immediate attention", tone: "red" as const, color: "#c0392b" },
];

// Ready-made announcements (no typing needed). Custom ones are loaded from the backend.
const builtinTemplates: AnnouncementTemplate[] = [
  {
    id: "builtin:ar-deadline",
    name: "AR submission deadline",
    title: "AR submission closes soon",
    body: "Reminder: Please submit your Accomplishment Reports before the deadline. Late submissions may not be processed for this period.",
    category: "AR / DTR",
    audience: "Professors",
    isPinned: false,
    builtin: true,
  },
  {
    id: "builtin:dtr-reminder",
    name: "DTR verification reminder",
    title: "DTR verification reminder",
    body: "Please review and verify your Daily Time Record entries. Report any discrepancies to HR as soon as possible.",
    category: "AR / DTR",
    audience: "Everyone",
    isPinned: false,
    builtin: true,
  },
  {
    id: "builtin:maintenance",
    name: "System maintenance",
    title: "Scheduled system maintenance",
    body: "The system will undergo scheduled maintenance. Some features may be unavailable during this time. Please save your work beforehand.",
    category: "System",
    audience: "Everyone",
    isPinned: false,
    builtin: true,
  },
  {
    id: "builtin:holiday",
    name: "Holiday / no classes notice",
    title: "Holiday notice",
    body: "Please be advised that the office will be closed for the upcoming holiday. Regular operations resume on the next working day.",
    category: "General",
    audience: "Everyone",
    isPinned: false,
    builtin: true,
  },
  {
    id: "builtin:urgent",
    name: "Urgent notice",
    title: "Urgent: immediate attention required",
    body: "This is an urgent notice. Please read and act on the instructions below immediately.",
    category: "Urgent",
    audience: "Everyone",
    isPinned: true,
    builtin: true,
  },
];

const frequencyLabels: Record<ScheduleFrequency, string> = {
  once: "Once (specific date)",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const toneForCategory = (category: string): "green" | "amber" | "blue" | "red" | "gray" => {
  if (category === "System") return "amber";
  if (category === "AI / ML") return "blue";
  if (category === "Urgent") return "red";
  if (category === "General") return "gray";
  return "green";
};

const statusToneMap: Record<string, "green" | "gray" | "blue" | "amber"> = {
  sent: "green",
  draft: "gray",
  scheduled: "blue",
  archived: "amber",
};

const statusLabelMap: Record<string, string> = {
  sent: "Sent",
  draft: "Draft",
  scheduled: "Scheduled",
  archived: "Archived",
};

const formatPublishedAt = (value: string | null | undefined) => {
  if (!value) return "Unpublished";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unknown date"
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

// ---- helpers for the schedule features ----
const pad2 = (n: number) => String(n).padStart(2, "0");

// ISO string -> value usable by <input type="datetime-local"> (local time)
const toLocalInput = (value: string | null | undefined) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

const toDateInput = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const formatTime12 = (time: string) => {
  const [h, m] = (time || "08:00").split(":").map(Number);
  const hour = ((h + 11) % 12) + 1;
  return `${hour}:${pad2(m || 0)} ${h >= 12 ? "PM" : "AM"}`;
};

const describeSchedule = (s: AnnouncementSchedule) => {
  const at = formatTime12(s.time);
  if (s.frequency === "once") return `Once on ${s.startDate} at ${at}`;
  if (s.frequency === "daily") return `Every day at ${at}`;
  if (s.frequency === "weekly") {
    const days = [...(s.daysOfWeek || [])].sort().map((d) => weekdayLabels[d]).join(", ");
    return `Every ${days || "week"} at ${at}`;
  }
  return `Monthly on day ${s.dayOfMonth} at ${at}`;
};

// Next run (display only; the backend is the one that actually fires it)
const computeNextRun = (s: AnnouncementSchedule): Date | null => {
  if (!s.active || !s.startDate) return null;
  const [h, m] = (s.time || "08:00").split(":").map(Number);
  const now = new Date();
  const start = new Date(`${s.startDate}T00:00:00`);
  const end = s.endDate ? new Date(`${s.endDate}T23:59:59`) : null;
  const cursor = new Date(Math.max(now.getTime(), start.getTime()));
  cursor.setHours(0, 0, 0, 0);
  for (let i = 0; i < 800; i++) {
    const cand = new Date(cursor);
    cand.setDate(cursor.getDate() + i);
    cand.setHours(h, m, 0, 0);
    if (cand <= now || cand < start) continue;
    if (end && cand > end) return null;
    if (s.frequency === "once") {
      if (toDateInput(cand) === s.startDate) return cand;
      continue;
    }
    if (s.frequency === "daily") return cand;
    if (s.frequency === "weekly" && (s.daysOfWeek || []).includes(cand.getDay())) return cand;
    if (s.frequency === "monthly" && cand.getDate() === s.dayOfMonth) return cand;
  }
  return null;
};

// Prefer the server's value; fall back to the local estimate
const nextRunOf = (s: AnnouncementSchedule): Date | null => {
  if (!s.active) return null;
  if (s.nextRunAt) {
    const d = new Date(s.nextRunAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return computeNextRun(s);
};

const formatNextShort = (d: Date) =>
  d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Small icon button used in rows/cards
function IconButton({
  title,
  onClick,
  danger,
  children,
}: {
  title: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors sm:h-9 sm:w-9 ${
        danger
          ? "text-[#c0392b] hover:bg-red-50"
          : "text-[#5a6b5e] hover:bg-[#f4f6f5] hover:text-[#111c14]"
      }`}
      style={{ borderColor: "#e2e8e4" }}
    >
      {children}
    </button>
  );
}

const EditIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5">
    <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

const CopyIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5">
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const ClockIcon = ({ className = "w-3 h-3" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

// Small reusable template picker used by both modals
function TemplatePicker({
  templates,
  selectedId,
  onSelect,
  onSaveCurrent,
  onDeleteSelected,
  busy,
}: {
  templates: AnnouncementTemplate[];
  selectedId: string;
  onSelect: (id: string) => void;
  onSaveCurrent: () => void;
  onDeleteSelected: () => void;
  busy: boolean;
}) {
  const builtin = templates.filter((t) => t.builtin);
  const custom = templates.filter((t) => !t.builtin);
  const selected = templates.find((t) => t.id === selectedId);
  return (
    <div className="p-3 rounded-xl bg-[#f7f9f8] border border-[#e2e8e4]">
      <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
        Use a ready-made template
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          value={selectedId}
          onChange={(e) => onSelect(e.target.value)}
          className="h-10 w-full min-w-0 flex-1 rounded-xl border bg-white px-3 text-[13px] outline-none"
          style={{ borderColor: "#e2e8e4", color: "#111c14" }}
        >
          <option value="">— Select a template —</option>
          <optgroup label="Built-in">
            {builtin.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </optgroup>
          {custom.length > 0 && (
            <optgroup label="My templates">
              {custom.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </optgroup>
          )}
        </select>
        <GhostButton onClick={onSaveCurrent}>{busy ? "Saving…" : "Save current as template"}</GhostButton>
        {selected && !selected.builtin && (
          <button
            type="button"
            onClick={onDeleteSelected}
            className="h-9 px-3 rounded-xl text-[12.5px] font-medium text-[#c0392b] hover:bg-red-50"
          >
            Delete template
          </button>
        )}
      </div>
    </div>
  );
}

export default function Announcements() {
  const navigate = useNavigate();
  const location = useLocation();

  // Data fetching
  const { data: rawPosts, setData: setPosts, loading, error, reload } =
    useResource<Announcement[]>("/announcements", []);

  // Custom templates + automated schedules
  const { data: rawTemplates, setData: setCustomTemplates, reload: reloadTemplates } =
    useResource<AnnouncementTemplate[]>("/announcement-templates", []);
  const {
    data: rawSchedules,
    setData: setSchedules,
    loading: schedulesLoading,
    error: schedulesError,
    reload: reloadSchedules,
  } = useResource<AnnouncementSchedule[]>("/announcement-schedules", []);

  // Normalization: Ensure all items conform to standard structure
  const posts: Announcement[] = useMemo(() => {
    return (rawPosts || []).map((p) => ({
      ...p,
      id: String(p.id),
      tag: p.tag || p.category || "General",
      category: p.category || p.tag || "General",
      audience: p.audience || "Everyone",
      pinned: Boolean(p.pinned ?? p.isPinned),
      status: p.status || "sent",
      initials: p.initials || (p.title ? p.title.slice(0, 2).toUpperCase() : "AN"),
    }));
  }, [rawPosts]);

  const templates: AnnouncementTemplate[] = useMemo(() => {
    const custom = (rawTemplates || []).map((t) => ({
      ...t,
      id: String(t.id),
      builtin: false,
      category: t.category || "General",
      audience: t.audience || "Everyone",
    }));
    return [...builtinTemplates, ...custom];
  }, [rawTemplates]);

  const schedules: AnnouncementSchedule[] = useMemo(() => {
    return (rawSchedules || []).map((s) => ({
      ...s,
      id: String(s.id),
      category: s.category || "General",
      audience: s.audience || "Everyone",
      isPinned: Boolean(s.isPinned),
      frequency: s.frequency || "once",
      time: s.time || "08:00",
      daysOfWeek: Array.isArray(s.daysOfWeek) ? s.daysOfWeek : [],
      dayOfMonth: s.dayOfMonth || 1,
      active: s.active !== false,
    }));
  }, [rawSchedules]);

  // Upcoming runs, soonest first (active schedules only)
  const upcomingAll = useMemo(() => {
    return schedules
      .map((s) => ({ s, next: nextRunOf(s) }))
      .filter((x): x is { s: AnnouncementSchedule; next: Date } => x.next !== null)
      .sort((a, b) => a.next.getTime() - b.next.getTime());
  }, [schedules]);

  const activeSchedulesCount = schedules.filter((s) => s.active).length;
  const pausedSchedulesCount = schedules.length - activeSchedulesCount;

  // Page view (Feed / Automated)
  const [view, setView] = useState<PageView>("feed");

  // Filters & search state
  const [tab, setTab] = useState("All");
  const [search, setSearch] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Modals state
  const [activeItem, setActiveItem] = useState<Announcement | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  // Edit / Create Form state
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [formId, setFormId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formBody, setFormBody] = useState("");
  const [formCategory, setFormCategory] = useState("AR / DTR");
  const [formAudience, setFormAudience] = useState("Everyone");
  const [formStatus, setFormStatus] = useState<"sent" | "draft" | "scheduled" | "archived">("sent");
  const [formPinned, setFormPinned] = useState(false);
  const [formExpiresAt, setFormExpiresAt] = useState("");
  const [formStartsAt, setFormStartsAt] = useState("");
  const [formTemplateId, setFormTemplateId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);

  // Automated (recurring) schedule modal state
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleDeleteOpen, setScheduleDeleteOpen] = useState(false);
  const [activeSchedule, setActiveSchedule] = useState<AnnouncementSchedule | null>(null);
  const [sfMode, setSfMode] = useState<"create" | "edit">("create");
  const [sfId, setSfId] = useState<string | null>(null);
  const [sfTitle, setSfTitle] = useState("");
  const [sfBody, setSfBody] = useState("");
  const [sfCategory, setSfCategory] = useState("AR / DTR");
  const [sfAudience, setSfAudience] = useState("Everyone");
  const [sfPinned, setSfPinned] = useState(false);
  const [sfFrequency, setSfFrequency] = useState<ScheduleFrequency>("weekly");
  const [sfTime, setSfTime] = useState("08:00");
  const [sfDays, setSfDays] = useState<number[]>([1]);
  const [sfDayOfMonth, setSfDayOfMonth] = useState(1);
  const [sfStartDate, setSfStartDate] = useState("");
  const [sfEndDate, setSfEndDate] = useState("");
  const [sfActive, setSfActive] = useState(true);
  const [sfTemplateId, setSfTemplateId] = useState("");
  const [sfError, setSfError] = useState<string | null>(null);
  const [sfSaving, setSfSaving] = useState(false);

  // Status message for feedback
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const tabs = ["All", "AR / DTR", "System", "AI / ML", "General", "Urgent"];

  // Page-level tabs (Feed / Automated)
  const feedTabLabel = "Feed";
  const automatedTabLabel = `Automated (${schedules.length})`;
  const pageTabs = [feedTabLabel, automatedTabLabel];

  // Filtered rows
  const visible = useMemo(() => {
    return posts.filter((p) => {
      const matchCategory = tab === "All" || p.tag === tab;
      const matchAudience = audienceFilter === "All" || p.audience === audienceFilter;
      const matchStatus = statusFilter === "All" || p.status.toLowerCase() === statusFilter.toLowerCase();
      const matchSearch =
        search.trim() === "" ||
        `${p.title} ${p.body} ${p.audience} ${p.tag}`
          .toLowerCase()
          .includes(search.toLowerCase());
      return matchCategory && matchAudience && matchStatus && matchSearch;
    });
  }, [posts, tab, audienceFilter, statusFilter, search]);

  // Summary counts
  const totalCount = posts.length;
  const sentCount = posts.filter((p) => p.status === "sent").length;
  const pinnedCount = posts.filter((p) => p.pinned).length;
  const draftOrScheduledCount = posts.filter(
    (p) => p.status === "draft" || p.status === "scheduled"
  ).length;

  // Handlers for Create / Edit Modal
  const closeEditModal = () => {
    setEditModalOpen(false);
    if (location.pathname.endsWith("/new")) {
      navigate("/announcements", { replace: true });
    }
  };

  useEffect(() => {
    if (location.pathname.endsWith("/new")) {
      setView("feed");
      openCreateModal();
    }
  }, [location.pathname]);

  const openCreateModal = () => {
    setFormMode("create");
    setFormId(null);
    setFormTitle("");
    setFormBody("");
    setFormCategory("AR / DTR");
    setFormAudience("Everyone");
    setFormStatus("sent");
    setFormPinned(false);
    setFormExpiresAt("");
    setFormStartsAt("");
    setFormTemplateId("");
    setFormError(null);
    setEditModalOpen(true);
  };

  const openEditModal = (item: Announcement) => {
    setFormMode("edit");
    setFormId(item.id);
    setFormTitle(item.title);
    setFormBody(item.body);
    setFormCategory(item.tag || item.category || "AR / DTR");
    setFormAudience(item.audience || "Everyone");
    setFormStatus((item.status as "sent" | "draft" | "scheduled" | "archived") || "sent");
    setFormPinned(item.pinned);
    setFormExpiresAt(item.expiresAt ? item.expiresAt.slice(0, 16) : "");
    setFormStartsAt(item.status === "scheduled" ? toLocalInput(item.publishedAt) : "");
    setFormTemplateId("");
    setFormError(null);
    setEditModalOpen(true);
  };

  // ---- Templates ----
  const applyTemplateToForm = (id: string) => {
    setFormTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setFormTitle(t.title);
    setFormBody(t.body);
    setFormCategory(t.category);
    setFormAudience(t.audience);
    setFormPinned(Boolean(t.isPinned));
  };

  const applyTemplateToSchedule = (id: string) => {
    setSfTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setSfTitle(t.title);
    setSfBody(t.body);
    setSfCategory(t.category);
    setSfAudience(t.audience);
    setSfPinned(Boolean(t.isPinned));
  };

  const saveTemplate = async (
    source: { title: string; body: string; category: string; audience: string; isPinned: boolean },
    onError: (msg: string) => void
  ) => {
    if (!source.title.trim() || !source.body.trim()) {
      onError("Title and message body are required to save a template.");
      return;
    }
    setTemplateSaving(true);
    try {
      const created = await saveResource<AnnouncementTemplate>(
        "/announcement-templates",
        {
          name: source.title.trim(),
          title: source.title.trim(),
          body: source.body.trim(),
          category: source.category,
          audience: source.audience,
          isPinned: source.isPinned,
        },
        "POST"
      );
      setCustomTemplates([created, ...(rawTemplates || [])]);
      setActionNotice("Template saved.");
      reloadTemplates();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to save template.");
    } finally {
      setTemplateSaving(false);
    }
  };

  const deleteTemplate = async (id: string) => {
    try {
      await saveResource(`/announcement-templates/${id}`, undefined, "DELETE");
      setCustomTemplates((rawTemplates || []).filter((t) => String(t.id) !== id));
      setActionNotice("Template deleted.");
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to delete template.");
    }
  };

  const saveAnnouncement = async () => {
    if (!formTitle.trim() || !formBody.trim()) {
      setFormError("Title and message body are required.");
      return;
    }
    if (formStatus === "scheduled" && !formStartsAt) {
      setFormError("Please set a start date/time for a scheduled announcement.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const startsAtDate = formStartsAt ? new Date(formStartsAt) : null;
      const isFuture = Boolean(startsAtDate && startsAtDate.getTime() > Date.now());
      // A "sent" announcement with a future start date becomes "scheduled" until it is released
      const effectiveStatus = formStatus === "sent" && isFuture ? "scheduled" : formStatus;

      const payload = {
        title: formTitle.trim(),
        body: formBody.trim(),
        category: formCategory,
        audience: formAudience,
        status: effectiveStatus,
        isPinned: formPinned,
        expiresAt: formExpiresAt ? new Date(formExpiresAt).toISOString() : null,
        ...(startsAtDate ? { publishedAt: startsAtDate.toISOString() } : {}),
      };

      if (formMode === "create") {
        const created = await saveResource<Announcement>("/announcements", payload, "POST");
        setPosts([created, ...posts]);
        setActionNotice(
          effectiveStatus === "scheduled"
            ? "Announcement scheduled. It will be released on the chosen date and time."
            : "Notification/announcement created successfully."
        );
      } else if (formId) {
        const updated = await saveResource<Announcement>(`/announcements/${formId}`, payload, "PATCH");
        setPosts(posts.map((p) => (p.id === formId ? { ...p, ...updated } : p)));
        setActionNotice("Announcement updated successfully.");
      }
      closeEditModal();
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save announcement.");
    } finally {
      setSaving(false);
    }
  };

  // Handler for Pin Toggle
  const togglePin = async (item: Announcement) => {
    const nextPinned = !item.pinned;
    // Optimistic update
    setPosts(posts.map((p) => (p.id === item.id ? { ...p, pinned: nextPinned } : p)));
    try {
      await saveResource(`/announcements/${item.id}/pin`, { isPinned: nextPinned }, "PATCH");
      setActionNotice(`Announcement ${nextPinned ? "pinned to top" : "unpinned"}.`);
    } catch {
      // Revert on failure
      setPosts(posts.map((p) => (p.id === item.id ? { ...p, pinned: !nextPinned } : p)));
      setActionNotice("Failed to update pin status.");
    }
  };

  // Handler for Delete
  const confirmDelete = async () => {
    if (!activeItem) return;
    try {
      await saveResource(`/announcements/${activeItem.id}`, undefined, "DELETE");
      setPosts(posts.filter((p) => p.id !== activeItem.id));
      setActionNotice("Announcement deleted successfully.");
      setDeleteModalOpen(false);
      setActiveItem(null);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to delete announcement.");
    }
  };

  // ---- Automated schedules ----
  const openCreateSchedule = (templateId?: string) => {
    setSfMode("create");
    setSfId(null);
    setSfTitle("");
    setSfBody("");
    setSfCategory("AR / DTR");
    setSfAudience("Everyone");
    setSfPinned(false);
    setSfFrequency("weekly");
    setSfTime("08:00");
    setSfDays([1]);
    setSfDayOfMonth(1);
    setSfStartDate(toDateInput(new Date()));
    setSfEndDate("");
    setSfActive(true);
    setSfTemplateId("");
    setSfError(null);
    if (templateId) {
      applyTemplateToSchedule(templateId);
    }
    setScheduleModalOpen(true);
  };

  const openEditSchedule = (s: AnnouncementSchedule) => {
    setSfMode("edit");
    setSfId(s.id);
    setSfTitle(s.title);
    setSfBody(s.body);
    setSfCategory(s.category);
    setSfAudience(s.audience);
    setSfPinned(s.isPinned);
    setSfFrequency(s.frequency);
    setSfTime(s.time);
    setSfDays(s.daysOfWeek.length ? s.daysOfWeek : [1]);
    setSfDayOfMonth(s.dayOfMonth);
    setSfStartDate(s.startDate ? s.startDate.slice(0, 10) : "");
    setSfEndDate(s.endDate ? s.endDate.slice(0, 10) : "");
    setSfActive(s.active);
    setSfTemplateId("");
    setSfError(null);
    setScheduleModalOpen(true);
  };

  // Open the create form pre-filled from an existing automation
  const openDuplicateSchedule = (s: AnnouncementSchedule) => {
    setSfMode("create");
    setSfId(null);
    setSfTitle(`Copy of ${s.title}`);
    setSfBody(s.body);
    setSfCategory(s.category);
    setSfAudience(s.audience);
    setSfPinned(s.isPinned);
    setSfFrequency(s.frequency);
    setSfTime(s.time);
    setSfDays(s.daysOfWeek.length ? s.daysOfWeek : [1]);
    setSfDayOfMonth(s.dayOfMonth);
    setSfStartDate(toDateInput(new Date()));
    setSfEndDate("");
    setSfActive(true);
    setSfTemplateId("");
    setSfError(null);
    setScheduleModalOpen(true);
  };

  const toggleScheduleDay = (d: number) => {
    setSfDays(sfDays.includes(d) ? sfDays.filter((x) => x !== d) : [...sfDays, d].sort());
  };

  const saveSchedule = async () => {
    if (!sfTitle.trim() || !sfBody.trim()) {
      setSfError("Title and message body are required.");
      return;
    }
    if (!sfTime) {
      setSfError("Please set the time of day.");
      return;
    }
    if (!sfStartDate) {
      setSfError(sfFrequency === "once" ? "Please choose the date." : "Please choose a start date.");
      return;
    }
    if (sfFrequency === "weekly" && sfDays.length === 0) {
      setSfError("Select at least one day of the week.");
      return;
    }
    if (sfFrequency === "monthly" && (sfDayOfMonth < 1 || sfDayOfMonth > 31)) {
      setSfError("Day of month must be between 1 and 31.");
      return;
    }
    if (sfEndDate && sfEndDate < sfStartDate) {
      setSfError("End date cannot be before the start date.");
      return;
    }
    setSfSaving(true);
    setSfError(null);
    try {
      const payload = {
        title: sfTitle.trim(),
        body: sfBody.trim(),
        category: sfCategory,
        audience: sfAudience,
        isPinned: sfPinned,
        frequency: sfFrequency,
        time: sfTime,
        daysOfWeek: sfFrequency === "weekly" ? sfDays : [],
        dayOfMonth: sfFrequency === "monthly" ? sfDayOfMonth : null,
        startDate: sfStartDate,
        endDate: sfFrequency === "once" ? null : sfEndDate || null,
        active: sfActive,
      };
      if (sfMode === "create") {
        const created = await saveResource<AnnouncementSchedule>("/announcement-schedules", payload, "POST");
        setSchedules([created, ...(rawSchedules || [])]);
        setActionNotice("Automated announcement created.");
      } else if (sfId) {
        const updated = await saveResource<AnnouncementSchedule>(
          `/announcement-schedules/${sfId}`,
          payload,
          "PATCH"
        );
        setSchedules((rawSchedules || []).map((s) => (String(s.id) === sfId ? { ...s, ...updated } : s)));
        setActionNotice("Automated announcement updated.");
      }
      setScheduleModalOpen(false);
      reloadSchedules();
    } catch (err) {
      setSfError(err instanceof Error ? err.message : "Failed to save automated announcement.");
    } finally {
      setSfSaving(false);
    }
  };

  const toggleScheduleActive = async (s: AnnouncementSchedule) => {
    const next = !s.active;
    setSchedules((rawSchedules || []).map((x) => (String(x.id) === s.id ? { ...x, active: next } : x)));
    try {
      await saveResource(`/announcement-schedules/${s.id}`, { active: next }, "PATCH");
      setActionNotice(`Automated announcement ${next ? "activated" : "paused"}.`);
    } catch {
      setSchedules((rawSchedules || []).map((x) => (String(x.id) === s.id ? { ...x, active: !next } : x)));
      setActionNotice("Failed to update automated announcement.");
    }
  };

  const confirmDeleteSchedule = async () => {
    if (!activeSchedule) return;
    try {
      await saveResource(`/announcement-schedules/${activeSchedule.id}`, undefined, "DELETE");
      setSchedules((rawSchedules || []).filter((s) => String(s.id) !== activeSchedule.id));
      setActionNotice("Automated announcement deleted.");
      setScheduleDeleteOpen(false);
      setActiveSchedule(null);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to delete automated announcement.");
    }
  };

  const groups = audienceOptions;

  const nextRunLabel = (s: AnnouncementSchedule) => {
    if (!s.active) return "Paused";
    const next = nextRunOf(s);
    return next ? next.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Finished";
  };

  const lastRunLabel = (s: AnnouncementSchedule) =>
    s.lastRunAt ? formatPublishedAt(s.lastRunAt) : "Never";

  const audiencePill = (audience: string) => (
    <span
      className="text-[12px] font-medium px-2 py-0.5 rounded-full"
      style={{
        color: audienceColor[audience] || "#3a7d4e",
        background: (audienceColor[audience] || "#3a7d4e") + "14",
      }}
    >
      {audience}
    </span>
  );

  return (
    <div className="pb-8 space-y-5">
      {/* Page Title & contextual action */}
      <PageTitle
        title="Announcements"
        subtitle="Create, edit, and broadcast system notifications and announcements to staff and faculty."
        action={
          view === "feed" ? (
            <PrimaryButton onClick={openCreateModal}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path d="M12 5v14M5 12h14" />
              </svg>
              New Announcement
            </PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => openCreateSchedule()}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path d="M12 5v14M5 12h14" />
              </svg>
              New Automated
            </PrimaryButton>
          )
        }
      />

      {/* Page-level tabs: Feed / Automated */}
      <div className="w-full overflow-x-auto sm:w-fit [&_button]:flex-shrink-0 [&_button]:whitespace-nowrap">
        <Tabs
          tabs={pageTabs}
          value={view === "feed" ? feedTabLabel : automatedTabLabel}
          onChange={(v) => setView(v === feedTabLabel ? "feed" : "automated")}
        />
      </div>

      {/* Action Notice feedback banner */}
      {actionNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl border text-[13px] bg-[#f0f9f3] text-[#2f7043] border-[#c2e4cc]"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
              <path d="M20 6L9 17l-5-5" />
            </svg>
            <span className="break-words">{actionNotice}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#2f7043] opacity-70 hover:bg-[#e3f3e8] hover:opacity-100 sm:ml-4 sm:h-9 sm:w-9"
          >
            ✕
          </button>
        </div>
      )}

      {/* ====================================================================== */}
      {/* FEED VIEW                                                              */}
      {/* ====================================================================== */}
      {view === "feed" && (
        <>
          {/* Stat Cards Overview */}
          <StatGrid columns={4}>
            <StatCard
              label="Total Broadcasts"
              value={totalCount}
              detail="All notifications in the system"
              hideDetailOnMobile
              badge={<Badge tone="gray">Total</Badge>}
            />
            <StatCard
              label="Active & Sent"
              value={sentCount}
              valueColor="#2f7043"
              detail="Currently live for recipients"
              hideDetailOnMobile
              badge={<Badge tone="green">Active</Badge>}
            />
            <StatCard
              label="Pinned Reminders"
              value={pinnedCount}
              valueColor="#3a7d4e"
              detail="Highlighted at top of feeds"
              hideDetailOnMobile
              badge={<Badge tone="blue">Pinned</Badge>}
            />
            <StatCard
              label="Drafts / Scheduled"
              value={draftOrScheduledCount}
              valueColor="#996515"
              detail="Upcoming or pending broadcast"
              hideDetailOnMobile
              badge={<Badge tone="amber">Pending</Badge>}
            />
          </StatGrid>

          {/* Search, Filter Bar */}
          <Card className="p-3 sm:p-4">
            <div className="grid min-w-0 grid-cols-2 gap-3 lg:flex lg:items-center lg:justify-between">
              <div className="col-span-2 grid min-w-0 grid-cols-2 gap-3 lg:flex lg:flex-1 lg:flex-wrap lg:items-center">
                <div className="col-span-2 min-w-0 lg:col-span-1">
                  <SearchInput
                    placeholder="Search announcements, tags, or message…"
                    value={search}
                    onChange={setSearch}
                    className="w-full lg:w-64"
                  />
                </div>
                <label className="flex min-w-0 flex-col gap-1 text-[12.5px] text-[#5a6b5e] lg:flex-row lg:items-center lg:gap-1.5">
                  <span className="font-medium">Audience</span>
                  <select
                    value={audienceFilter}
                    onChange={(e) => setAudienceFilter(e.target.value)}
                    className="h-11 w-full min-w-0 rounded-xl border bg-white px-2.5 text-[12.5px] text-[#111c14] outline-none lg:h-9 lg:w-auto"
                    style={{ borderColor: "#e2e8e4" }}
                  >
                    <option value="All">All Audiences</option>
                    {audienceOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-[12.5px] text-[#5a6b5e] lg:flex-row lg:items-center lg:gap-1.5">
                  <span className="font-medium">Status</span>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-11 w-full min-w-0 rounded-xl border bg-white px-2.5 text-[12.5px] text-[#111c14] outline-none lg:h-9 lg:w-auto"
                    style={{ borderColor: "#e2e8e4" }}
                  >
                    <option value="All">All Statuses</option>
                    <option value="sent">Sent / Published</option>
                    <option value="draft">Draft</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>

              {(search || audienceFilter !== "All" || statusFilter !== "All" || tab !== "All") && (
                <button
                  onClick={() => {
                    setSearch("");
                    setAudienceFilter("All");
                    setStatusFilter("All");
                    setTab("All");
                  }}
                  className="col-span-2 min-h-11 w-full self-end text-right text-[12px] font-medium text-[#c0392b] hover:underline lg:col-span-1 lg:w-auto lg:self-center"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </Card>

          {/* Main Grid: Feed + Right Stats Sidebar */}
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div>
              {/* Category Tabs */}
              <div className="mb-4 w-full sm:w-fit [&>div]:grid [&>div]:w-full [&>div]:grid-cols-3 [&>div>button]:justify-center [&>div>button]:text-center sm:[&>div]:flex sm:[&>div]:w-fit sm:[&>div]:grid-cols-none">
                <Tabs tabs={tabs} value={tab} onChange={setTab} />
              </div>

              {/* List Feed */}
              <div className="space-y-3">
                {loading && (
                  <Card className="text-center py-10">
                    <p className="text-[13px]" style={{ color: "#8fa394" }}>
                      Loading announcements…
                    </p>
                  </Card>
                )}
                {error && (
                  <Card className="text-center py-6 border border-red-200 bg-red-50">
                    <p role="alert" className="text-[13px] text-red-700 font-medium">
                      {error}
                    </p>
                  </Card>
                )}
                {!loading && !error && visible.length === 0 && (
                  <Card className="text-center py-12">
                    <div className="w-12 h-12 rounded-full mx-auto mb-3 flex items-center justify-center bg-[#f0f4f1] text-[#3a7d4e]">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-6 h-6">
                        <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                      </svg>
                    </div>
                    <p className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
                      No announcements found
                    </p>
                    <p className="text-[12.5px] mt-1" style={{ color: "#8fa394" }}>
                      Try adjusting your search criteria or create a new notification broadcast.
                    </p>
                  </Card>
                )}

                {visible.map((p) => {
                  const statusKey = p.status.toLowerCase();
                  const statusTone = statusToneMap[statusKey] || "gray";
                  const statusLabel = statusLabelMap[statusKey] || p.status;
                  const isAutomated = Boolean(p.automated || p.scheduleId);

                  return (
                    <Card
                      key={p.id}
                      className="flex flex-col sm:flex-row gap-4 transition-shadow hover:shadow-md border border-transparent hover:border-[#e2e8e4]"
                    >
                      {/* Avatar Icon */}
                      <div
                        className="w-10 h-10 rounded-2xl flex items-center justify-center text-white text-[12px] font-semibold flex-shrink-0"
                        style={{ background: initialsColor(p.title.length) }}
                      >
                        {p.initials}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <p
                              onClick={() => {
                                setActiveItem(p);
                                setDetailModalOpen(true);
                              }}
                              className="text-[15px] font-semibold cursor-pointer hover:text-[#3a7d4e] transition-colors truncate"
                              style={{ color: "#111c14" }}
                            >
                              {p.title}
                            </p>
                            {p.pinned && (
                              <span
                                title="Pinned Announcement"
                                className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#eaf4ee] text-[#2f7043]"
                              >
                                <svg viewBox="0 0 24 24" fill={BRAND} stroke="none" className="w-3 h-3">
                                  <path d="M9 4v6l-2 4h10l-2-4V4M12 18v4M8 4h8" />
                                </svg>
                                Pinned
                              </span>
                            )}
                            {isAutomated && (
                              <span
                                title="Posted automatically by a schedule"
                                className="inline-flex flex-shrink-0 items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#eaf1fa] text-[#2b6ca3]"
                              >
                                <ClockIcon />
                                Automated
                              </span>
                            )}
                          </div>

                          {/* Card Action Controls: Quick Pin, Edit, Delete */}
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => togglePin(p)}
                              title={p.pinned ? "Unpin this announcement" : "Pin this announcement"}
                              className="flex h-11 w-11 items-center justify-center rounded-xl border text-[#5a6b5e] transition-colors hover:bg-[#f4f6f5] hover:text-[#111c14] sm:h-9 sm:w-9"
                              style={{ borderColor: "#e2e8e4" }}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                fill={p.pinned ? BRAND : "none"}
                                stroke="currentColor"
                                strokeWidth="1.8"
                                className="w-3.5 h-3.5"
                              >
                                <path d="M9 4v6l-2 4h10l-2-4V4M12 18v4M8 4h8" />
                              </svg>
                            </button>
                            <IconButton title="Edit Announcement" onClick={() => openEditModal(p)}>
                              <EditIcon />
                            </IconButton>
                            <IconButton
                              title="Delete Announcement"
                              danger
                              onClick={() => {
                                setActiveItem(p);
                                setDeleteModalOpen(true);
                              }}
                            >
                              <TrashIcon />
                            </IconButton>
                          </div>
                        </div>

                        <p
                          onClick={() => {
                            setActiveItem(p);
                            setDetailModalOpen(true);
                          }}
                          className="text-[13px] leading-relaxed line-clamp-2 cursor-pointer"
                          style={{ color: "#5a6b5e" }}
                        >
                          {p.body}
                        </p>

                        <div className="flex flex-wrap items-center gap-2.5 mt-3 pt-2 border-t border-[#f0f4f1]">
                          <Badge tone={toneForCategory(p.tag)}>{p.tag}</Badge>
                          <Badge tone={statusTone} dot>
                            {statusLabel}
                          </Badge>
                          <span
                            className="flex items-center gap-1.5 text-[12px] font-medium px-2 py-0.5 rounded-full"
                            style={{
                              color: audienceColor[p.audience] || "#3a7d4e",
                              background: (audienceColor[p.audience] || "#3a7d4e") + "14",
                            }}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3 h-3">
                              <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            {p.audience}
                          </span>
                          <span className="text-[12px] ml-auto" style={{ color: "#8fa394" }}>
                            {formatPublishedAt(p.publishedAt)}
                          </span>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>

            {/* Right Sidebar */}
            <div className="space-y-4">
              {/* Upcoming automated */}
              <Card>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
                    Upcoming Automated
                  </p>
                  <Badge tone="blue">{activeSchedulesCount}</Badge>
                </div>
                {upcomingAll.length === 0 ? (
                  <p className="text-[12px]" style={{ color: "#8fa394" }}>
                    Nothing scheduled to post automatically.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {upcomingAll.slice(0, 3).map(({ s, next }) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setView("automated")}
                        className="flex w-full items-start gap-2 rounded-xl p-2 text-left transition-colors hover:bg-[#f7f9f8]"
                      >
                        <span className="mt-0.5 flex-shrink-0 text-[#3f8ecc]">
                          <ClockIcon className="w-3.5 h-3.5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12.5px] font-medium leading-snug line-clamp-1" style={{ color: "#3d4a41" }}>
                            {s.title}
                          </span>
                          <span className="block text-[11px] mt-0.5" style={{ color: "#8fa394" }}>
                            {formatNextShort(next)} • {s.audience}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setView("automated")}
                  className="mt-3 min-h-9 text-[12px] font-semibold hover:underline"
                  style={{ color: BRAND }}
                >
                  Manage all →
                </button>
              </Card>

              {/* Pinned Reminders Card */}
              <Card>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
                    Pinned Reminders
                  </p>
                  <Badge tone="blue">{posts.filter((p) => p.pinned).length}</Badge>
                </div>
                <div className="space-y-2.5">
                  {posts.filter((p) => p.pinned).length === 0 && (
                    <p className="text-[12px]" style={{ color: "#8fa394" }}>
                      No pinned announcements.
                    </p>
                  )}
                  {posts
                    .filter((p) => p.pinned)
                    .slice(0, 5)
                    .map((p) => (
                      <div
                        key={p.id}
                        onClick={() => {
                          setActiveItem(p);
                          setDetailModalOpen(true);
                        }}
                        className="flex items-start gap-2 p-2 rounded-xl hover:bg-[#f7f9f8] cursor-pointer transition-colors"
                      >
                        <span className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0" style={{ background: BRAND }} />
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium leading-snug line-clamp-1" style={{ color: "#3d4a41" }}>
                            {p.title}
                          </p>
                          <p className="text-[11px] mt-0.5" style={{ color: "#8fa394" }}>
                            {p.audience} • {formatPublishedAt(p.publishedAt)}
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </Card>

              {/* Recipient Groups Card */}
              <Card>
                <p className="text-[13px] font-semibold mb-3" style={{ color: "#111c14" }}>
                  Recipient Groups
                </p>
                <div className="space-y-2">
                  {groups.map((g) => {
                    const count = posts.filter((p) => p.audience === g).length;
                    const active = audienceFilter === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setAudienceFilter(active ? "All" : g)}
                        className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-[#f7f9f8] transition-colors text-left"
                        style={{ background: active ? (audienceColor[g] || BRAND) + "12" : "transparent" }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ background: audienceColor[g] || "#3a7d4e" }}
                        />
                        <span className="text-[13px] flex-1 font-medium" style={{ color: "#3d4a41" }}>
                          {g}
                        </span>
                        <span className="text-[12.5px] font-semibold tabular-nums" style={{ color: "#8fa394" }}>
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>

              {/* Broadcast Status Card */}
              <Card>
                <p className="text-[13px] font-semibold mb-3" style={{ color: "#111c14" }}>
                  Status Breakdown
                </p>
                <div className="space-y-2">
                  {[
                    { key: "sent", label: "Sent / Published", tone: "green" as const },
                    { key: "draft", label: "Drafts", tone: "gray" as const },
                    { key: "scheduled", label: "Scheduled", tone: "blue" as const },
                    { key: "archived", label: "Archived", tone: "amber" as const },
                  ].map((st) => {
                    const count = posts.filter((p) => p.status.toLowerCase() === st.key).length;
                    const active = statusFilter === st.key;
                    return (
                      <button
                        key={st.key}
                        type="button"
                        onClick={() => setStatusFilter(active ? "All" : st.key)}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#f7f9f8] transition-colors text-left"
                        style={{ background: active ? "#eef1ef" : "transparent" }}
                      >
                        <div className="flex items-center gap-2">
                          <Badge tone={st.tone} dot>
                            {st.label}
                          </Badge>
                        </div>
                        <span className="text-[12.5px] font-semibold tabular-nums" style={{ color: "#8fa394" }}>
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      {/* ====================================================================== */}
      {/* AUTOMATED VIEW                                                         */}
      {/* ====================================================================== */}
      {view === "automated" && (
        <>
          <StatGrid columns={4}>
            <StatCard
              label="Automations"
              value={schedules.length}
              detail="Total automated announcements"
              hideDetailOnMobile
              badge={<Badge tone="gray">Total</Badge>}
            />
            <StatCard
              label="Active"
              value={activeSchedulesCount}
              valueColor="#2f7043"
              detail="Currently posting on schedule"
              hideDetailOnMobile
              badge={<Badge tone="green">Active</Badge>}
            />
            <StatCard
              label="Paused"
              value={pausedSchedulesCount}
              valueColor="#996515"
              detail="Turned off, not deleted"
              hideDetailOnMobile
              badge={<Badge tone="amber">Paused</Badge>}
            />
            <StatCard
              label="Next Run"
              value={upcomingAll[0] ? formatNextShort(upcomingAll[0].next) : "—"}
              valueColor="#2b6ca3"
              detail={upcomingAll[0] ? upcomingAll[0].s.title : "No upcoming runs"}
              hideDetailOnMobile
              badge={<Badge tone="blue">Next</Badge>}
            />
          </StatGrid>

          <Card>
            <div className="mb-3">
              <p className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
                Automated Announcements
              </p>
              <p className="text-[12px]" style={{ color: "#8fa394" }}>
                Announcements that are posted automatically on a set day, date, and time.
              </p>
            </div>

            {schedulesLoading && (
              <p className="text-[13px] py-6 text-center" style={{ color: "#8fa394" }}>
                Loading automated announcements…
              </p>
            )}
            {schedulesError && (
              <p role="alert" className="text-[13px] py-3 text-red-700 font-medium">
                {schedulesError}
              </p>
            )}

            {/* Empty state */}
            {!schedulesLoading && !schedulesError && schedules.length === 0 && (
              <div className="py-10 text-center">
                <div className="w-12 h-12 rounded-full mx-auto mb-3 flex items-center justify-center bg-[#eaf1fa] text-[#2b6ca3]">
                  <ClockIcon className="w-6 h-6" />
                </div>
                <p className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
                  No automated announcements yet
                </p>
                <p className="mx-auto mt-1 max-w-md text-[12.5px]" style={{ color: "#8fa394" }}>
                  Post reminders automatically every day, week, or month, or once on a chosen date — for example a weekly DTR verification reminder.
                </p>
                <div className="mt-4 flex justify-center">
                  <PrimaryButton onClick={() => openCreateSchedule()}>Create automation</PrimaryButton>
                </div>
                <p className="mt-5 text-[11.5px] font-medium uppercase tracking-wide" style={{ color: "#b6c3ba" }}>
                  Or start from a template
                </p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {builtinTemplates.slice(0, 3).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openCreateSchedule(t.id)}
                      className="h-9 rounded-full border px-3 text-[12.5px] font-medium transition-colors hover:bg-[#f7f9f8]"
                      style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Desktop table */}
            {schedules.length > 0 && (
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[900px] text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#eef1ef]" style={{ color: "#8fa394" }}>
                      <th className="py-2 pr-3 font-medium">Announcement</th>
                      <th className="py-2 pr-3 font-medium">Audience</th>
                      <th className="py-2 pr-3 font-medium">Schedule</th>
                      <th className="py-2 pr-3 font-medium">Last run</th>
                      <th className="py-2 pr-3 font-medium">Next run</th>
                      <th className="py-2 pr-3 font-medium">Active</th>
                      <th className="py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedules.map((s) => (
                      <tr key={s.id} className="border-b border-[#f4f6f5] align-middle">
                        <td className="py-2.5 pr-3 max-w-[260px]">
                          <p className="font-semibold truncate" style={{ color: "#111c14" }}>{s.title}</p>
                          <div className="mt-1">
                            <Badge tone={toneForCategory(s.category)}>{s.category}</Badge>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">{audiencePill(s.audience)}</td>
                        <td className="py-2.5 pr-3" style={{ color: "#3d4a41" }}>{describeSchedule(s)}</td>
                        <td className="py-2.5 pr-3" style={{ color: "#5a6b5e" }}>{lastRunLabel(s)}</td>
                        <td className="py-2.5 pr-3" style={{ color: "#5a6b5e" }}>{nextRunLabel(s)}</td>
                        <td className="py-2.5 pr-3">
                          <Toggle on={s.active} onChange={() => toggleScheduleActive(s)} />
                        </td>
                        <td className="py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <IconButton title="Duplicate automation" onClick={() => openDuplicateSchedule(s)}>
                              <CopyIcon />
                            </IconButton>
                            <IconButton title="Edit automation" onClick={() => openEditSchedule(s)}>
                              <EditIcon />
                            </IconButton>
                            <IconButton
                              title="Delete automation"
                              danger
                              onClick={() => {
                                setActiveSchedule(s);
                                setScheduleDeleteOpen(true);
                              }}
                            >
                              <TrashIcon />
                            </IconButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Mobile / tablet cards */}
            {schedules.length > 0 && (
              <div className="space-y-3 lg:hidden">
                {schedules.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-2xl border p-3.5"
                    style={{ borderColor: "#eef1ef", opacity: s.active ? 1 : 0.8 }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold leading-snug" style={{ color: "#111c14" }}>
                          {s.title}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <Badge tone={toneForCategory(s.category)}>{s.category}</Badge>
                          {audiencePill(s.audience)}
                        </div>
                      </div>
                      <Toggle on={s.active} onChange={() => toggleScheduleActive(s)} />
                    </div>

                    <p className="mt-3 flex items-center gap-1.5 text-[12.5px]" style={{ color: "#3d4a41" }}>
                      <ClockIcon className="w-3.5 h-3.5" />
                      {describeSchedule(s)}
                    </p>

                    <div className="mt-2 grid grid-cols-2 gap-2 text-[12px]">
                      <div>
                        <span className="block font-semibold" style={{ color: "#3d4a41" }}>Next run</span>
                        <span style={{ color: "#8fa394" }}>{nextRunLabel(s)}</span>
                      </div>
                      <div>
                        <span className="block font-semibold" style={{ color: "#3d4a41" }}>Last run</span>
                        <span style={{ color: "#8fa394" }}>{lastRunLabel(s)}</span>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-end gap-1 border-t border-[#f0f4f1] pt-2.5">
                      <IconButton title="Duplicate automation" onClick={() => openDuplicateSchedule(s)}>
                        <CopyIcon />
                      </IconButton>
                      <IconButton title="Edit automation" onClick={() => openEditSchedule(s)}>
                        <EditIcon />
                      </IconButton>
                      <IconButton
                        title="Delete automation"
                        danger
                        onClick={() => {
                          setActiveSchedule(s);
                          setScheduleDeleteOpen(true);
                        }}
                      >
                        <TrashIcon />
                      </IconButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {/* CREATE / EDIT MODAL */}
      <Modal
        isOpen={editModalOpen}
        onClose={closeEditModal}
        title={formMode === "create" ? "New Announcement" : "Edit Announcement"}
        size="lg"
        align="left"
        fullScreenMobile
        actions={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto">
            <GhostButton onClick={closeEditModal}>Cancel</GhostButton>
            <PrimaryButton onClick={saveAnnouncement}>
              {saving ? (
                <span>Saving…</span>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                  {formMode === "create" ? "Create Broadcast" : "Save Changes"}
                </>
              )}
            </PrimaryButton>
          </div>
        }
      >
        <div className="space-y-4 pt-2">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[12.5px]">
              {formError}
            </div>
          )}

          <TemplatePicker
            templates={templates}
            selectedId={formTemplateId}
            onSelect={applyTemplateToForm}
            busy={templateSaving}
            onSaveCurrent={() =>
              saveTemplate(
                { title: formTitle, body: formBody, category: formCategory, audience: formAudience, isPinned: formPinned },
                setFormError
              )
            }
            onDeleteSelected={() => {
              deleteTemplate(formTemplateId);
              setFormTemplateId("");
            }}
          />

          <div>
            <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
              Announcement Title *
            </label>
            <input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. AR submission closes Friday 5 PM"
              className="w-full h-10 px-3.5 rounded-xl border bg-white text-[13.5px] outline-none focus:border-[#3a7d4e]"
              style={{ borderColor: "#e2e8e4", color: "#111c14" }}
            />
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
              Announcement Message Body *
            </label>
            <textarea
              value={formBody}
              onChange={(e) => setFormBody(e.target.value)}
              rows={4}
              placeholder="Write the detailed message, reminders, or instructions…"
              className="w-full px-3.5 py-2.5 rounded-xl border bg-white text-[13.5px] leading-relaxed outline-none resize-none focus:border-[#3a7d4e]"
              style={{ borderColor: "#e2e8e4", color: "#111c14" }}
            />
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1.5" style={{ color: "#3d4a41" }}>
              Category
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {categoryOptions.map((c) => {
                const on = formCategory === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setFormCategory(c.key)}
                    className="rounded-xl border px-3 py-2 text-left transition-all"
                    style={{ borderColor: on ? c.color : "#e2e8e4", background: on ? c.color + "12" : "#fff" }}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />
                      <span className="text-[12.5px] font-semibold" style={{ color: on ? c.color : "#111c14" }}>
                        {c.key}
                      </span>
                    </span>
                    <p className="text-[11px] mt-0.5 line-clamp-1" style={{ color: "#8fa394" }}>
                      {c.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1.5" style={{ color: "#3d4a41" }}>
              Target Audience
            </label>
            <div className="flex flex-wrap gap-2">
              {audienceOptions.map((a) => {
                const on = formAudience === a;
                const col = audienceColor[a] || BRAND;
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setFormAudience(a)}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-full border text-[12.5px] font-medium transition-all"
                    style={{
                      borderColor: on ? col : "#e2e8e4",
                      background: on ? col + "14" : "#fff",
                      color: on ? col : "#5a6b5e",
                    }}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: col }} />
                    {a}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                Status
              </label>
              <select
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as "sent" | "draft" | "scheduled" | "archived")
                }
                className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
                style={{ borderColor: "#e2e8e4", color: "#111c14" }}
              >
                <option value="sent">Sent / Published</option>
                <option value="draft">Draft</option>
                <option value="scheduled">Scheduled</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div>
              <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                Expiration Date (Optional)
              </label>
              <input
                type="datetime-local"
                value={formExpiresAt}
                onChange={(e) => setFormExpiresAt(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
                style={{ borderColor: "#e2e8e4", color: "#111c14" }}
              />
            </div>
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
              Start Date &amp; Time (Optional)
            </label>
            <input
              type="datetime-local"
              value={formStartsAt}
              onChange={(e) => setFormStartsAt(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
              style={{ borderColor: "#e2e8e4", color: "#111c14" }}
            />
            <p className="text-[11.5px] mt-1" style={{ color: "#8fa394" }}>
              Leave empty to publish right away. If set to a future time, the announcement is saved as Scheduled and released automatically then.
            </p>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9f8] border border-[#e2e8e4]">
            <div>
              <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
                Pin to top of feed
              </p>
              <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                Keep this notification highlighted at the top of recipient notification lists.
              </p>
            </div>
            <Toggle on={formPinned} onChange={setFormPinned} />
          </div>
        </div>
      </Modal>

      {/* AUTOMATED ANNOUNCEMENT MODAL */}
      <Modal
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title={sfMode === "create" ? "New Automated Announcement" : "Edit Automated Announcement"}
        size="lg"
        align="left"
        fullScreenMobile
        actions={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto">
            <GhostButton onClick={() => setScheduleModalOpen(false)}>Cancel</GhostButton>
            <PrimaryButton onClick={saveSchedule}>
              {sfSaving ? (
                <span>Saving…</span>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                  {sfMode === "create" ? "Create Automation" : "Save Changes"}
                </>
              )}
            </PrimaryButton>
          </div>
        }
      >
        <div className="space-y-4 pt-2">
          {sfError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[12.5px]">
              {sfError}
            </div>
          )}

          <TemplatePicker
            templates={templates}
            selectedId={sfTemplateId}
            onSelect={applyTemplateToSchedule}
            busy={templateSaving}
            onSaveCurrent={() =>
              saveTemplate(
                { title: sfTitle, body: sfBody, category: sfCategory, audience: sfAudience, isPinned: sfPinned },
                setSfError
              )
            }
            onDeleteSelected={() => {
              deleteTemplate(sfTemplateId);
              setSfTemplateId("");
            }}
          />

          <div>
            <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
              Announcement Title *
            </label>
            <input
              value={sfTitle}
              onChange={(e) => setSfTitle(e.target.value)}
              placeholder="e.g. Weekly DTR verification reminder"
              className="w-full h-10 px-3.5 rounded-xl border bg-white text-[13.5px] outline-none focus:border-[#3a7d4e]"
              style={{ borderColor: "#e2e8e4", color: "#111c14" }}
            />
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
              Announcement Message Body *
            </label>
            <textarea
              value={sfBody}
              onChange={(e) => setSfBody(e.target.value)}
              rows={4}
              placeholder="Write the message that will be posted automatically…"
              className="w-full px-3.5 py-2.5 rounded-xl border bg-white text-[13.5px] leading-relaxed outline-none resize-none focus:border-[#3a7d4e]"
              style={{ borderColor: "#e2e8e4", color: "#111c14" }}
            />
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1.5" style={{ color: "#3d4a41" }}>
              Category
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {categoryOptions.map((c) => {
                const on = sfCategory === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setSfCategory(c.key)}
                    className="rounded-xl border px-3 py-2 text-left transition-all"
                    style={{ borderColor: on ? c.color : "#e2e8e4", background: on ? c.color + "12" : "#fff" }}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />
                      <span className="text-[12.5px] font-semibold" style={{ color: on ? c.color : "#111c14" }}>
                        {c.key}
                      </span>
                    </span>
                    <p className="text-[11px] mt-0.5 line-clamp-1" style={{ color: "#8fa394" }}>
                      {c.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-[12.5px] font-medium block mb-1.5" style={{ color: "#3d4a41" }}>
              Target Audience
            </label>
            <div className="flex flex-wrap gap-2">
              {audienceOptions.map((a) => {
                const on = sfAudience === a;
                const col = audienceColor[a] || BRAND;
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setSfAudience(a)}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-full border text-[12.5px] font-medium transition-all"
                    style={{
                      borderColor: on ? col : "#e2e8e4",
                      background: on ? col + "14" : "#fff",
                      color: on ? col : "#5a6b5e",
                    }}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: col }} />
                    {a}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                Repeat
              </label>
              <select
                value={sfFrequency}
                onChange={(e) => setSfFrequency(e.target.value as ScheduleFrequency)}
                className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
                style={{ borderColor: "#e2e8e4", color: "#111c14" }}
              >
                {(Object.keys(frequencyLabels) as ScheduleFrequency[]).map((f) => (
                  <option key={f} value={f}>{frequencyLabels[f]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                Time of day
              </label>
              <input
                type="time"
                value={sfTime}
                onChange={(e) => setSfTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
                style={{ borderColor: "#e2e8e4", color: "#111c14" }}
              />
            </div>
          </div>

          {sfFrequency === "weekly" && (
            <div>
              <label className="text-[12.5px] font-medium block mb-1.5" style={{ color: "#3d4a41" }}>
                Days of the week
              </label>
              <div className="flex flex-wrap gap-2">
                {weekdayLabels.map((label, d) => {
                  const on = sfDays.includes(d);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleScheduleDay(d)}
                      className="h-8 px-3 rounded-full border text-[12.5px] font-medium transition-all"
                      style={{
                        borderColor: on ? BRAND : "#e2e8e4",
                        background: on ? BRAND + "14" : "#fff",
                        color: on ? BRAND : "#5a6b5e",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {sfFrequency === "monthly" && (
            <div>
              <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                Day of the month (1–31)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={sfDayOfMonth}
                onChange={(e) => setSfDayOfMonth(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none sm:w-40"
                style={{ borderColor: "#e2e8e4", color: "#111c14" }}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                {sfFrequency === "once" ? "Date *" : "Start date *"}
              </label>
              <input
                type="date"
                value={sfStartDate}
                onChange={(e) => setSfStartDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
                style={{ borderColor: "#e2e8e4", color: "#111c14" }}
              />
            </div>
            {sfFrequency !== "once" && (
              <div>
                <label className="text-[12.5px] font-medium block mb-1" style={{ color: "#3d4a41" }}>
                  End date (Optional)
                </label>
                <input
                  type="date"
                  value={sfEndDate}
                  onChange={(e) => setSfEndDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border bg-white text-[13px] outline-none"
                  style={{ borderColor: "#e2e8e4", color: "#111c14" }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9f8] border border-[#e2e8e4]">
            <div>
              <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
                Pin to top of feed
              </p>
              <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                Each automatically posted announcement will be pinned.
              </p>
            </div>
            <Toggle on={sfPinned} onChange={setSfPinned} />
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9f8] border border-[#e2e8e4]">
            <div>
              <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
                Active
              </p>
              <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                Turn off to pause this automation without deleting it.
              </p>
            </div>
            <Toggle on={sfActive} onChange={setSfActive} />
          </div>
        </div>
      </Modal>

      {/* DELETE AUTOMATED ANNOUNCEMENT MODAL */}
      <Modal
        isOpen={scheduleDeleteOpen && Boolean(activeSchedule)}
        onClose={() => setScheduleDeleteOpen(false)}
        title="Delete Automated Announcement?"
        size="sm"
        align="center"
        icon={
          <div className="w-12 h-12 rounded-full mx-auto flex items-center justify-center bg-red-100 text-[#c0392b]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
              <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </div>
        }
        actions={
          <div className="flex items-center justify-center gap-2 w-full">
            <GhostButton onClick={() => setScheduleDeleteOpen(false)}>Cancel</GhostButton>
            <button
              onClick={confirmDeleteSchedule}
              className="flex items-center gap-2 h-9 px-4 rounded-xl text-[13px] font-semibold text-white bg-[#c0392b] hover:bg-[#a5281c] transition-colors"
            >
              Delete Automation
            </button>
          </div>
        }
      >
        <p className="text-[13px]" style={{ color: "#5a6b5e" }}>
          Are you sure you want to delete{" "}
          <strong className="text-[#111c14]">"{activeSchedule?.title}"</strong>?
          It will stop posting automatically. Announcements it already posted are not removed.
        </p>
      </Modal>

      {/* DETAIL VIEW MODAL */}
      <Modal
        isOpen={detailModalOpen && Boolean(activeItem)}
        onClose={() => setDetailModalOpen(false)}
        title={activeItem?.title || "Announcement Details"}
        size="lg"
        align="left"
        fullScreenMobile
        actions={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              {activeItem && (
                <button
                  type="button"
                  onClick={() => {
                    const itm = activeItem;
                    setDetailModalOpen(false);
                    openEditModal(itm);
                  }}
                  className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium hover:bg-[#f7f9f8] sm:h-9 sm:w-auto"
                  style={{ borderColor: "#e2e8e4", color: "#111c14" }}
                >
                  <EditIcon />
                  Edit
                </button>
              )}
            </div>
            <PrimaryButton className="w-full justify-center sm:w-auto" onClick={() => setDetailModalOpen(false)}>Close</PrimaryButton>
          </div>
        }
      >
        {activeItem && (
          <div className="space-y-4 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={toneForCategory(activeItem.tag)}>{activeItem.tag}</Badge>
              <Badge
                tone={statusToneMap[activeItem.status.toLowerCase()] || "gray"}
                dot
              >
                {statusLabelMap[activeItem.status.toLowerCase()] || activeItem.status}
              </Badge>
              <span
                className="flex items-center gap-1.5 text-[12px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  color: audienceColor[activeItem.audience] || "#3a7d4e",
                  background: (audienceColor[activeItem.audience] || "#3a7d4e") + "14",
                }}
              >
                Audience: {activeItem.audience}
              </span>
              {activeItem.pinned && (
                <span className="text-[12px] font-semibold text-[#2f7043] flex items-center gap-1">
                  <svg viewBox="0 0 24 24" fill={BRAND} stroke="none" className="w-3 h-3">
                    <path d="M9 4v6l-2 4h10l-2-4V4M12 18v4M8 4h8" />
                  </svg>
                  Pinned
                </span>
              )}
              {Boolean(activeItem.automated || activeItem.scheduleId) && (
                <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2 py-0.5 rounded-full bg-[#eaf1fa] text-[#2b6ca3]">
                  <ClockIcon />
                  Automated
                </span>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-[#f7f9f8] border border-[#eef1ef]">
              <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap" style={{ color: "#111c14" }}>
                {activeItem.body}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 text-[12px] sm:grid-cols-2" style={{ color: "#8fa394" }}>
              <div>
                <span className="font-semibold block text-[#3d4a41]">Published Date:</span>
                <span>{formatPublishedAt(activeItem.publishedAt)}</span>
              </div>
              <div>
                <span className="font-semibold block text-[#3d4a41]">Expiration Date:</span>
                <span>{activeItem.expiresAt ? formatPublishedAt(activeItem.expiresAt) : "None"}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        isOpen={deleteModalOpen && Boolean(activeItem)}
        onClose={() => setDeleteModalOpen(false)}
        title="Delete Announcement?"
        size="sm"
        align="center"
        icon={
          <div className="w-12 h-12 rounded-full mx-auto flex items-center justify-center bg-red-100 text-[#c0392b]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
              <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </div>
        }
        actions={
          <div className="flex items-center justify-center gap-2 w-full">
            <GhostButton onClick={() => setDeleteModalOpen(false)}>Cancel</GhostButton>
            <button
              onClick={confirmDelete}
              className="flex items-center gap-2 h-9 px-4 rounded-xl text-[13px] font-semibold text-white bg-[#c0392b] hover:bg-[#a5281c] transition-colors"
            >
              Delete Announcement
            </button>
          </div>
        }
      >
        <p className="text-[13px]" style={{ color: "#5a6b5e" }}>
          Are you sure you want to delete{" "}
          <strong className="text-[#111c14]">"{activeItem?.title}"</strong>?
          This action will immediately remove the broadcast from recipient view.
        </p>
      </Modal>
    </div>
  );
}
import { useMemo, useState } from "react";
import { useAuth } from "@/app/authContext";
import { saveResource } from "@/services/dataSource";
import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router";
import { useResource } from "@/hooks/useResource";
import {
  ArDocumentPreviewSection,
  Badge,
  Card,
  CardHeader,
  GhostButton,
  Modal,
  PageTitle,
  SubmissionDetail,
  statusTone,
} from "@/components/ui";
import type { AuditApiResponse, AuditLog } from "./Audit";

type LocationState = {
  log?: AuditLog;
  idx?: number;
};

export default function AuditDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "administrator";
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  // Fallback fetch if navigated directly / refreshed without router state
  const { data: rawData, loading, error } = useResource<AuditApiResponse | AuditLog[]>(
    "/audit",
    [],
  );

  const resolved = useMemo(() => {
    if (loading && state?.log?.id === id && state?.log) {
      return { log: state.log, idx: state.idx ?? 0 };
    }
    const list: AuditLog[] = Array.isArray(rawData)
      ? rawData
      : rawData && Array.isArray((rawData as AuditApiResponse).logs)
        ? (rawData as AuditApiResponse).logs
        : [];
    const decoded = id ? decodeURIComponent(id) : "";
    const foundIdx = list.findIndex(
      (item) => item.id === decoded || item.record?.reference === decoded,
    );
    if (foundIdx === -1) return null;
    return { log: list[foundIdx], idx: foundIdx };
  }, [state, rawData, id, loading]);

  if (!resolved && loading) {
    return (
      <div className="space-y-4">
        <PageTitle
          title="Submission Detail"
          subtitle="Loading audit record..."
          action={
            <GhostButton onClick={() => navigate("/audit")}>
              <ArrowLeft size={15} /> Back to Audit Logs
            </GhostButton>
          }
        />
        <Card className="p-8 text-center text-[13px] text-[#8fa394]">
          Loading submission details...
        </Card>
      </div>
    );
  }

  if (!resolved) {
    return (
      <div className="space-y-4">
        <PageTitle
          title="Submission Not Found"
          subtitle={error || "The requested audit record could not be located."}
          action={
            <GhostButton onClick={() => navigate("/audit")}>
              <ArrowLeft size={15} /> Back to Audit Logs
            </GhostButton>
          }
        />
        <Card className="p-8 text-center text-[13px] text-[#8fa394]">
          Return to Audit Logs and select a submission to view its details.
        </Card>
      </div>
    );
  }

  const { log, idx } = resolved;
  const tone = statusTone[log.result] || "gray";

  async function deleteSubmission() {
    if (!log.id || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await saveResource(`/audit/${encodeURIComponent(log.id)}`, undefined, "DELETE");
      navigate("/audit", { replace: true });
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "Unable to delete the submission.");
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4 pb-6">
      <PageTitle
        title={`${log.type} Submission Detail · ${log.record.reference}`}
        subtitle={`${log.actor} · ${log.record.period}`}
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge tone={tone} dot>
              {log.result}
            </Badge>
            {isAdmin && log.id && (
              <GhostButton disabled={loading} onClick={() => {
                setDeleteError("");
                setShowDeleteConfirm(true);
              }}>
                Delete submission
              </GhostButton>
            )}
            <GhostButton onClick={() => navigate("/audit")}>
              <ArrowLeft size={15} /> Back to Audit Logs
            </GhostButton>
          </div>
        }
      />

      <Modal
        isOpen={showDeleteConfirm}
        title={`Delete ${log.type} submission?`}
        portalToBody
        closeOnBackdropClick={!deleting}
        onClose={() => setShowDeleteConfirm(false)}
        actions={
          <>
            <GhostButton disabled={deleting} onClick={() => setShowDeleteConfirm(false)}>Cancel</GhostButton>
            <button
              type="button"
              disabled={deleting}
              onClick={deleteSubmission}
              className="h-11 shrink-0 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 sm:h-9"
            >
              {deleting ? "Deleting…" : "Delete submission"}
            </button>
          </>
        }
      >
        <p>This permanently deletes submission <strong>{log.record.reference}</strong>. {log.actor} must submit a new {log.type} for {log.record.period}.</p>
        {deleteError && <p role="alert" className="mt-2 text-sm text-red-700">{deleteError}</p>}
      </Modal>
      {log.type === "AR" ? (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          {/* Left: Submission Detail */}
          <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
            <SubmissionDetail
              record={log.record}
              type={log.type}
              status={log.result}
              initials={log.init}
              colorIndex={idx}
              loggedAt={log.time}
              event={`${log.action} · ${log.target}`}
              showDocumentPreview={false}
            />
          </Card>

          {/* Right: Document Preview */}
          <Card className="min-w-0 p-4 sm:p-5 xl:sticky xl:top-4 xl:col-span-7">
            <CardHeader
              title="Document Preview"
              titleColor="#111c14"
              description="Rendered Word (.docx) Accomplishment Report."
            />
            <div className="mt-3">
              <ArDocumentPreviewSection record={log.record} embedded />
            </div>
          </Card>
        </div>
      ) : (
        <Card className="min-w-0 p-4 sm:p-5">
          <SubmissionDetail
            record={log.record}
            type={log.type}
            status={log.result}
            initials={log.init}
            colorIndex={idx}
            loggedAt={log.time}
            event={`${log.action} · ${log.target}`}
            showDocumentPreview={false}
          />
        </Card>
      )}
    </div>
  );
}

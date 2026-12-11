import { useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router";
import { useResource } from "@/hooks/useResource";
import {
  ArDocumentPreviewSection,
  Badge,
  Card,
  CardHeader,
  GhostButton,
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
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  // Fallback fetch if navigated directly / refreshed without router state
  const { data: rawData, loading, error } = useResource<AuditApiResponse | AuditLog[]>(
    "/audit",
    [],
  );

  const resolved = useMemo(() => {
    if (state?.log) {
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
  }, [state, rawData, id]);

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
            <GhostButton onClick={() => navigate("/audit")}>
              <ArrowLeft size={15} /> Back to Audit Logs
            </GhostButton>
          </div>
        }
      />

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

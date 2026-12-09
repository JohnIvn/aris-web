export type PipelineStage = {
  id: string;
  stage_key: string;
  label: string;
  role_name?: string;
  stage_order: number;
  document_type?: "AR" | "DTR" | "ALL";
  color?: string;
  is_final?: boolean;
  is_active: boolean;
  deleted_at?: string | null;
  report_count?: number;
};

export type PipelineLog = {
  type: "AR" | "DTR";
  stage?: string;
  stage_key?: string;
};

export type StageChartPoint = {
  name: string;
  code: string;
  ar: number;
  dtr: number;
  order: number;
};

export const DEFAULT_APPROVAL_STAGES: PipelineStage[] = [
  { id: "1", stage_key: "AR-AP-STG-1", label: "Checker", stage_order: 1, document_type: "ALL", is_active: true },
  { id: "2", stage_key: "AR-AP-STG-2", label: "Secretary", stage_order: 2, document_type: "ALL", is_active: true },
  { id: "3", stage_key: "AR-AP-STG-3", label: "HR", stage_order: 3, document_type: "ALL", is_active: true },
  { id: "4", stage_key: "AR-AP-STG-4", label: "Accounting", stage_order: 4, document_type: "ALL", is_active: true },
];

export function filterActiveFlowStages(stages: PipelineStage[]): PipelineStage[] {
  return stages
    .filter((s) => !s.deleted_at && s.is_active !== false)
    .sort((a, b) => a.stage_order - b.stage_order);
}

export function resolveCurrentApprovalFlow(
  flowStages: unknown,
  auditStages: unknown,
): PipelineStage[] {
  if (Array.isArray(flowStages)) {
    const active = filterActiveFlowStages(flowStages as PipelineStage[]);
    if (active.length > 0) return active;
  }
  if (Array.isArray(auditStages)) {
    const active = filterActiveFlowStages(auditStages as PipelineStage[]);
    if (active.length > 0) return active;
  }
  return DEFAULT_APPROVAL_STAGES;
}

function matchesLogToStage(log: PipelineLog, stage: PipelineStage): boolean {
  if (log.stage_key && stage.stage_key && log.stage_key === stage.stage_key) {
    return true;
  }
  if (log.stage && stage.label) {
    return log.stage.trim().toLowerCase() === stage.label.trim().toLowerCase();
  }
  return false;
}

function stagesForDocType(stages: PipelineStage[], docType: "AR" | "DTR"): PipelineStage[] {
  return stages
    .filter((s) => !s.document_type || s.document_type === docType || s.document_type === "ALL")
    .sort((a, b) => a.stage_order - b.stage_order);
}

export function buildStageChartData(
  stages: PipelineStage[],
  logs: PipelineLog[],
  typeFilter: "All" | "AR" | "DTR" = "All",
): StageChartPoint[] {
  const active = filterActiveFlowStages(stages);

  if (typeFilter === "AR" || typeFilter === "DTR") {
    const scoped = stagesForDocType(active, typeFilter);
    return scoped.map((stg) => ({
      name: stg.label,
      code: `Stage ${stg.stage_order}`,
      ar: typeFilter === "AR" ? logs.filter((l) => l.type === "AR" && matchesLogToStage(l, stg)).length : 0,
      dtr: typeFilter === "DTR" ? logs.filter((l) => l.type === "DTR" && matchesLogToStage(l, stg)).length : 0,
      order: stg.stage_order,
    }));
  }

  const arStages = stagesForDocType(active, "AR");
  const dtrStages = stagesForDocType(active, "DTR");

  type MergedEntry = {
    name: string;
    arStage?: PipelineStage;
    dtrStage?: PipelineStage;
    minOrder: number;
    seq: number;
  };

  const merged = new Map<string, MergedEntry>();
  let seq = 0;

  for (const stg of arStages) {
    const key = stg.label.trim().toLowerCase();
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        name: stg.label,
        arStage: stg,
        minOrder: stg.stage_order,
        seq: seq++,
      });
    } else {
      existing.arStage = stg;
      existing.minOrder = Math.min(existing.minOrder, stg.stage_order);
    }
  }

  for (const stg of dtrStages) {
    const key = stg.label.trim().toLowerCase();
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        name: stg.label,
        dtrStage: stg,
        minOrder: stg.stage_order,
        seq: seq++,
      });
    } else {
      existing.dtrStage = stg;
      existing.minOrder = Math.min(existing.minOrder, stg.stage_order);
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => a.minOrder - b.minOrder || a.seq - b.seq)
    .map((entry) => {
      const arOrder = entry.arStage?.stage_order;
      const dtrOrder = entry.dtrStage?.stage_order;
      const code =
        arOrder !== undefined && dtrOrder !== undefined && arOrder !== dtrOrder
          ? `AR S${arOrder} · DTR S${dtrOrder}`
          : `Stage ${arOrder ?? dtrOrder ?? 1}`;

      const arCount = entry.arStage
        ? logs.filter((l) => l.type === "AR" && matchesLogToStage(l, entry.arStage!)).length
        : 0;
      const dtrCount = entry.dtrStage
        ? logs.filter((l) => l.type === "DTR" && matchesLogToStage(l, entry.dtrStage!)).length
        : 0;

      return {
        name: entry.name,
        code,
        ar: arCount,
        dtr: dtrCount,
        order: entry.minOrder,
      };
    });
}

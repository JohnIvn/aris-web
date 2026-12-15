
import {
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  Fingerprint,
  RefreshCw,
  Wifi,
  WifiOff,
  Usb,
  Clock,
  Terminal,
  Plug,
  PlugZap,
  AlertTriangle,
  Key,
  Eye,
  EyeOff,
  Check,
  Trash2,
} from "lucide-react";
import { Badge, Card, PageTitle } from "@/components/ui";
import { apiClient } from "@/services/apiClient";
import { saveResource } from "@/services/dataSource";
import { useSerial } from "@/app/serialContext";

// ─── Types ───────────────────────────────────────────────────────────────────

type DeviceStatus = {
  connected: boolean;
  lastSeen: string | null;
  deviceId: string | null;
  ip: string | null;
  firmwareVersion: string | null;
};

type ProvisionerStatus = {
  running: boolean;
  pid: number | null;
};

const LS_PROVISIONER_KEY = "aris:provisioner:running";
const LS_PENDING_ENROLLMENT_CLEANUP_KEY = "aris:authenticator:pending-enrollment-cleanup";

function readPendingEnrollmentCleanupTag(): string | null {
  try {
    return localStorage.getItem(LS_PENDING_ENROLLMENT_CLEANUP_KEY);
  } catch (error) {
    console.warn("[Authenticator] Could not restore enrollment cleanup state:", error);
    return null;
  }
}

function storePendingEnrollmentCleanupTag(tag: string | null): void {
  try {
    if (tag) {
      localStorage.setItem(LS_PENDING_ENROLLMENT_CLEANUP_KEY, tag);
    } else {
      localStorage.removeItem(LS_PENDING_ENROLLMENT_CLEANUP_KEY);
    }
  } catch (error) {
    console.warn("[Authenticator] Could not persist enrollment cleanup state:", error);
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-[#edf0ed] last:border-0">
      <span className="text-[11px] text-[#8fa394] shrink-0">{label}</span>
      <span className="max-w-[60%] break-all text-right text-[12px] font-medium text-[#18251c] sm:max-w-[200px] sm:truncate">
        {value}
      </span>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Authenticator() {
  // ── Global Web Serial connection state ───────────────────────────────────
  const {
    serialSupported,
    availablePorts,
    selectedPortIdx,
    setSelectedPortIdx,
    usbState,
    usbError,
    connectedDevice,
    enrollmentToken,
    isTokenConfigured,
    saveEnrollmentToken,
    clearEnrollmentToken,
    refreshSerialPorts,
    requestPort,
    connect: handleConnect,
    disconnect: handleDisconnect,
    clearTemplates,
  } = useSerial();

  // ── Enrollment Token Local State ─────────────────────────────────────────
  const [tokenInput, setTokenInput] = useState(enrollmentToken);
  const [showToken, setShowToken] = useState(false);
  const [tokenSavedMessage, setTokenSavedMessage] = useState<string | null>(null);
  const [clearConfirmationOpen, setClearConfirmationOpen] = useState(false);
  const [clearConfirmationText, setClearConfirmationText] = useState("");
  const [clearingTemplates, setClearingTemplates] = useState(false);
  const [pendingEnrollmentCleanupTag, setPendingEnrollmentCleanupTag] = useState<string | null>(
    readPendingEnrollmentCleanupTag,
  );
  const [retryingEnrollmentCleanup, setRetryingEnrollmentCleanup] = useState(false);
  const [clearTemplatesMessage, setClearTemplatesMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(() =>
    pendingEnrollmentCleanupTag
      ? {
          type: "error",
          text: "Templates were already erased from the device, but enrollment cleanup is still pending. Retry to finish cleanup.",
        }
      : null,
  );

  useEffect(() => {
    setTokenInput(enrollmentToken);
  }, [enrollmentToken]);

  // ── Backend / network state ──────────────────────────────────────────────
  const [netStatus, setNetStatus] = useState<DeviceStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [refreshingPorts, setRefreshingPorts] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  // ── PowerShell provisioner ───────────────────────────────────────────────
  const [provisioner, setProvisioner] = useState<ProvisionerStatus>(() => {
    try {
      const cached = localStorage.getItem(LS_PROVISIONER_KEY);
      return cached
        ? (JSON.parse(cached) as ProvisionerStatus)
        : { running: false, pid: null };
    } catch {
      return { running: false, pid: null };
    }
  });

  // ── Fetch backend data ────────────────────────────────────────────────────
  const fetchNetStatus = useCallback(async () => {
    try {
      const res = await apiClient.get<DeviceStatus>("/system/hardware/status");
      setNetStatus(res.data);
      setStatusError(null);
    } catch {
      setStatusError("Could not fetch device status.");
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const fetchProvisioner = useCallback(async () => {
    try {
      const res = await apiClient.get<ProvisionerStatus>("/system/provisioner/status");
      const ps = res.data;
      setProvisioner(ps);
      localStorage.setItem(LS_PROVISIONER_KEY, JSON.stringify(ps));
    } catch {
      // keep last known value from localStorage
    }
  }, []);

  // ── Main page refresh ─────────────────────────────────────────────────────
  const refreshAll = useCallback(async () => {
    if (isRefreshingAll) return;

    setIsRefreshingAll(true);
    setLastRefreshed(new Date());

    try {
      await Promise.all([
        fetchNetStatus(),
        fetchProvisioner(),
        refreshSerialPorts(),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    } finally {
      setIsRefreshingAll(false);
    }
  }, [isRefreshingAll, fetchNetStatus, fetchProvisioner, refreshSerialPorts]);

  // ── Automatic status polling ──────────────────────────────────────────────
  useEffect(() => {
    void fetchNetStatus();
    void fetchProvisioner();

    const timer = setInterval(() => {
      void fetchNetStatus();
      void fetchProvisioner();
    }, 10_000);

    return () => clearInterval(timer);
  }, [fetchNetStatus, fetchProvisioner]);

  // ── USB port refresh ──────────────────────────────────────────────────────
  const refreshPorts = async () => {
    if (refreshingPorts) return;

    setRefreshingPorts(true);

    try {
      await Promise.all([
        refreshSerialPorts(),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    } finally {
      setRefreshingPorts(false);
    }
  };

  const usbConnected = usbState === "connected";

  // Overall biometric device connection status (USB or Network)
  const isDeviceOnline = usbConnected || (netStatus?.connected ?? false);

  const isConnecting = usbState === "connecting";

  const confirmClearTemplates = async () => {
    if (clearConfirmationText !== "ERASE" || !usbConnected || clearingTemplates) {
      return;
    }

    setClearingTemplates(true);
    setClearTemplatesMessage(null);
    let deviceTemplatesCleared = false;
    const authenticatorTag = connectedDevice?.deviceId ?? "auth-00001";
    try {
      await clearTemplates();
      deviceTemplatesCleared = true;
      setPendingEnrollmentCleanupTag(authenticatorTag);
      storePendingEnrollmentCleanupTag(authenticatorTag);
      const cleanup = await saveResource<{ cleared: number }>(
        "/biometrics/clear",
        { authenticator_tag: authenticatorTag },
      );
      setPendingEnrollmentCleanupTag(null);
      storePendingEnrollmentCleanupTag(null);
      setClearTemplatesMessage({
        type: "success",
        text: `All templates were cleared. ${cleanup.cleared} user enrollment(s) were unlinked; user accounts and attendance history were preserved.`,
      });
      setClearConfirmationOpen(false);
      setClearConfirmationText("");
    } catch (reason) {
      setClearTemplatesMessage({
        type: "error",
        text: deviceTemplatesCleared
          ? `Templates were erased from the device, but ARIS could not unlink the associated user enrollments. Retry to finish cleanup. ${
              reason instanceof Error ? reason.message : "Request failed."
            }`
          : reason instanceof Error
            ? reason.message
            : "Unable to clear templates.",
      });
      if (deviceTemplatesCleared) {
        setClearConfirmationOpen(false);
        setClearConfirmationText("");
      }
    } finally {
      setClearingTemplates(false);
    }
  };

  const retryEnrollmentCleanup = async () => {
    if (!pendingEnrollmentCleanupTag || retryingEnrollmentCleanup) return;

    setRetryingEnrollmentCleanup(true);
    try {
      const cleanup = await saveResource<{ cleared: number }>(
        "/biometrics/clear",
        { authenticator_tag: pendingEnrollmentCleanupTag },
      );
      setPendingEnrollmentCleanupTag(null);
      storePendingEnrollmentCleanupTag(null);
      setClearTemplatesMessage({
        type: "success",
        text: `${cleanup.cleared} user enrollment(s) were unlinked; user accounts and attendance history were preserved.`,
      });
    } catch (reason) {
      setClearTemplatesMessage({
        type: "error",
        text: `Templates are already erased from the device, but ARIS could not unlink the associated user enrollments. ${
          reason instanceof Error ? reason.message : "Request failed."
        }`,
      });
    } finally {
      setRetryingEnrollmentCleanup(false);
    }
  };
  return (
    <div className="min-w-0 pb-4">
      {/* ── Header ──────────────────────────────────────────── */}
      <div className="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <PageTitle
          title="Authenticator"
          subtitle="Detect and connect to the ARIS biometric ESP32 device via USB or Wi-Fi."
        />

        <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <span className="flex min-w-0 items-center gap-1 text-[11px] text-[#8fa394]">
            <Clock size={12} aria-hidden />
            {lastRefreshed.toLocaleTimeString()}
          </span>

          <button
            onClick={() => void refreshAll()}
            disabled={loadingStatus || isRefreshingAll}
            className="group flex shrink-0 items-center gap-1.5 rounded-xl border border-[#e2e8e4] bg-white px-3 py-1.5 text-[12px] font-medium text-[#3d4a41] transition-all duration-200 hover:border-[#cbdacf] hover:bg-[#f0f5f1] active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={13}
              aria-hidden
              className={`transition-transform duration-300 ${isRefreshingAll ? "animate-spin" : "group-hover:rotate-180"
                }`}
            />
            {isRefreshingAll ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* ── Main Refresh Loading Screen ────────────────────── */}
      {isRefreshingAll ? (
        <div
          className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#e7ece8] bg-white px-6 py-12 text-center"
          role="status"
          aria-live="polite"
        >
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#eaf4ee]">
            <RefreshCw
              size={30}
              strokeWidth={1.8}
              className="animate-spin text-[#3a7d4e]"
              aria-hidden
            />
          </div>

          <h2 className="text-[16px] font-semibold text-[#18251c]">
            Refreshing Authenticator
          </h2>

          <p className="mt-2 max-w-[320px] text-[12px] leading-relaxed text-[#8fa394]">
            Checking device connection, USB ports, and provisioner status.
            Please wait while we update the information.
          </p>

          <div className="mt-6 h-1 w-40 overflow-hidden rounded-full bg-[#eaf4ee]">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-[#3a7d4e]" />
          </div>

          <span className="mt-3 text-[10px] font-medium text-[#8fa394]">
            PLEASE WAIT...
          </span>
        </div>
      ) : (
        <>
          {/* ── PowerShell Provisioner Banner ─────────────────── */}
          <div
            className={`mb-3 flex flex-col items-start gap-3 rounded-2xl border px-4 py-3 sm:flex-row sm:items-center ${provisioner.running
                ? "border-[#3a7d4e] bg-[#eaf4ee]"
                : "border-[#e2e8e4] bg-white"
              }`}
          >
            <Terminal
              size={16}
              className={provisioner.running ? "text-[#3a7d4e]" : "text-[#9aaba0]"}
              aria-hidden
            />

            <div className="flex-1 min-w-0">
              <p className="text-[12px] font-semibold text-[#18251c]">
                ARIS Provisioner (PowerShell)
              </p>

              <p className="break-words text-[11px] text-[#8fa394]">
                {provisioner.running
                  ? `Running${provisioner.pid ? ` — PID ${provisioner.pid}` : ""}. Watching for new USB-serial COM ports.`
                  : "Not detected. Run ArisProvisioner.ps1 to automatically detect and provision the ESP32 device."}
              </p>
            </div>

            <div className="shrink-0">
              <Badge tone={provisioner.running ? "green" : "gray"} dot>
                {provisioner.running ? "Running" : "Stopped"}
              </Badge>
            </div>
          </div>

          {/* ── USB COM Port Connection ───────────────────────── */}
          <Card className="mb-3 !p-4 sm:!p-5">
            <div className="mb-3 flex min-w-0 flex-col items-start justify-between gap-2 sm:flex-row sm:gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-[#18251c] flex items-center gap-2">
                  <Usb size={15} className="text-[#3a7d4e]" aria-hidden />
                  USB Connection
                </h2>

                <p className="mt-0.5 text-[12px] text-[#8fa394]">
                  Connect directly to the ARIS biometric device via USB serial (Chrome / Edge only).
                </p>
              </div>

              <Badge tone={usbConnected ? "green" : usbState === "error" ? "red" : "gray"} dot>
                {isConnecting
                  ? "Connecting…"
                  : usbState === "disconnecting"
                    ? "Disconnecting…"
                    : usbConnected
                      ? "Connected"
                      : usbState === "error"
                        ? "Error"
                        : "Disconnected"}
              </Badge>
            </div>

            {!serialSupported && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
                <AlertTriangle size={13} aria-hidden />
                Web Serial API not supported in this browser. Use Chrome or Edge to connect via USB.
              </div>
            )}

            {usbError && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
                {usbError}
              </div>
            )}

            {serialSupported && (
              <>
                <div className="mb-2 flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                  <select
                    className={`flex-1 min-w-0 rounded-xl border bg-white px-3 py-1.5 text-[12px] text-[#3d4a41] focus:outline-none focus:ring-2 focus:ring-[#3a7d4e]/30 disabled:opacity-50 ${refreshingPorts
                        ? "animate-pulse border-[#3a7d4e]"
                        : "border-[#e2e8e4]"
                      }`}
                    value={selectedPortIdx}
                    onChange={(e) => setSelectedPortIdx(Number(e.target.value))}
                    disabled={usbConnected || isConnecting || refreshingPorts}
                  >
                    <option value={-1}>
                      {refreshingPorts
                        ? "Searching for available COM ports..."
                        : availablePorts.length === 0
                          ? "No ports found — click Add Port"
                          : "Select a COM port"}
                    </option>

                    {availablePorts.map((p, i) => (
                      <option key={i} value={i}>
                        {p.label}
                      </option>
                    ))}
                  </select>


                  <button
                    onClick={() => void refreshPorts()}
                    disabled={usbConnected || isConnecting || refreshingPorts}
                    className="group flex items-center gap-1 rounded-xl border border-[#e2e8e4] bg-white px-3 py-1.5 text-[12px] font-medium text-[#3d4a41] hover:bg-[#f7f9f8] transition-colors disabled:opacity-40"
                  >
                    <RefreshCw
                      size={12}
                      aria-hidden
                      className={`transition-transform duration-300 ${refreshingPorts ? "animate-spin" : "group-hover:rotate-180"
                        }`}
                    />
                    {refreshingPorts ? "Refreshing..." : "Refresh"}
                  </button>


                  <button
                    onClick={() => void requestPort()}
                    disabled={usbConnected || isConnecting || refreshingPorts}
                    className="flex items-center gap-1 rounded-xl border border-[#e2e8e4] bg-white px-3 py-1.5 text-[12px] font-medium text-[#3d4a41] hover:bg-[#f7f9f8] transition-colors disabled:opacity-40"
                  >
                    <Plug size={12} aria-hidden />
                    Add Port…
                  </button>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    onClick={() => void handleConnect()}
                    disabled={selectedPortIdx < 0 || usbConnected || isConnecting}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-1.5 text-[12px] font-semibold text-white transition-colors disabled:opacity-40 sm:w-auto"
                    style={{ background: "#3a7d4e" }}
                  >
                    <PlugZap size={13} aria-hidden />
                    {isConnecting ? "Connecting…" : "Connect"}
                  </button>

                  <button
                    onClick={() => void handleDisconnect()}
                    disabled={!usbConnected && usbState !== "error"}
                    className="flex w-full items-center justify-center gap-1 rounded-xl border border-[#e2e8e4] bg-white px-4 py-1.5 text-[12px] font-medium text-[#3d4a41] transition-colors hover:bg-[#f7f9f8] disabled:opacity-40 sm:w-auto"
                  >
                    Disconnect
                  </button>
                </div>

                {usbConnected && connectedDevice && (
                  <div className="mt-3 rounded-xl border border-[#e7ece8] bg-[#f8faf8] p-3 divide-y divide-[#edf0ed]">
                    <InfoRow label="Device ID" value={connectedDevice.deviceId ?? "—"} />
                    <InfoRow label="Firmware" value={connectedDevice.firmwareVersion ?? "—"} />
                    <InfoRow label="Sensor Model" value={connectedDevice.model ?? "—"} />
                    <InfoRow label="Sensor Status" value={connectedDevice.sensorStatus ?? "—"} />

                    <InfoRow
                      label="Enroll Auth Required"
                      value={
                        connectedDevice.enrollAuthRequired != null
                          ? connectedDevice.enrollAuthRequired
                            ? "Yes"
                            : "No"
                          : "—"
                      }
                    />
                  </div>
                )}

                {usbConnected && !connectedDevice && (
                  <p className="mt-3 text-[11px] text-[#8fa394]">
                    Port open — no ARIS handshake response yet.
                  </p>
                )}
              </>
            )}
          </Card>

          {/* ── Fingerprint Template Management ──────────────── */}
          <Card className="mb-3 !p-4 sm:!p-5">
            <div className="flex min-w-0 flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[#18251c]">
                  <Fingerprint size={15} className="text-[#3a7d4e]" aria-hidden />
                  Fingerprint Templates
                </h2>
                <p className="mt-0.5 text-[12px] text-[#8fa394]">
                  Erase all templates and unlink their user enrollments. User accounts and attendance history remain.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClearTemplatesMessage(null);
                  setClearConfirmationText("");
                  setClearConfirmationOpen(true);
                }}
                disabled={!usbConnected || clearingTemplates || Boolean(pendingEnrollmentCleanupTag)}
                className="flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-1.5 text-[12px] font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
              >
                <Trash2 size={13} aria-hidden />
                Clear all templates
              </button>
            </div>

            {clearTemplatesMessage && (
              <div
                role={clearTemplatesMessage.type === "error" ? "alert" : "status"}
                className={`mt-3 rounded-xl border px-3 py-2 text-[12px] ${
                  clearTemplatesMessage.type === "error"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-green-200 bg-green-50 text-green-700"
                }`}
              >
                <p>{clearTemplatesMessage.text}</p>
                {pendingEnrollmentCleanupTag && (
                  <button
                    type="button"
                    onClick={() => void retryEnrollmentCleanup()}
                    disabled={retryingEnrollmentCleanup}
                    className="mt-2 rounded-lg border border-red-300 bg-white px-3 py-1 font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                  >
                    {retryingEnrollmentCleanup ? "Retrying…" : "Retry enrollment cleanup"}
                  </button>
                )}
              </div>
            )}

            {clearConfirmationOpen && (
              <div
                className="mt-3 space-y-3 rounded-2xl border border-red-200 bg-red-50/60 p-3"
                role="alertdialog"
                aria-labelledby="clear-templates-title"
                aria-describedby="clear-templates-description"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-700" aria-hidden />
                  <div>
                    <p id="clear-templates-title" className="text-[12px] font-semibold text-red-800">
                      Clear every fingerprint template?
                    </p>
                    <p id="clear-templates-description" className="mt-0.5 text-[12px] text-red-700">
                      Everyone enrolled on this authenticator will lose biometric access. Their accounts and attendance history will remain. Type ERASE to continue.
                    </p>
                  </div>
                </div>

                <label className="block text-[11px] font-medium text-[#536258]">
                  Confirmation
                  <input
                    autoComplete="off"
                    value={clearConfirmationText}
                    onChange={(event) => setClearConfirmationText(event.target.value)}
                    disabled={clearingTemplates}
                    className="mt-1 w-full rounded-xl border border-[#e2e8e4] bg-white px-3 py-2 text-[12px] text-[#18251c] outline-none focus:border-red-300 focus:ring-2 focus:ring-red-100 sm:max-w-xs"
                    aria-label="Type ERASE to confirm clearing templates"
                  />
                </label>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setClearConfirmationOpen(false);
                      setClearConfirmationText("");
                    }}
                    disabled={clearingTemplates}
                    className="rounded-xl border border-[#e2e8e4] bg-white px-4 py-1.5 text-[12px] font-medium text-[#3d4a41] transition-colors hover:bg-[#f7f9f8] disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmClearTemplates()}
                    disabled={clearConfirmationText !== "ERASE" || !usbConnected || clearingTemplates}
                    className="rounded-xl bg-red-700 px-4 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {clearingTemplates ? "Clearing…" : "Clear templates"}
                  </button>
                </div>
              </div>
            )}
          </Card>

          {/* ── Enrollment Token Authorization ────────────────── */}
          <Card className="mb-3 !p-4 sm:!p-5">
            <div className="mb-3 flex min-w-0 flex-col items-start justify-between gap-2 sm:flex-row sm:gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-[#18251c] flex items-center gap-2">
                  <Key size={15} className="text-[#3a7d4e]" aria-hidden />
                  Enrollment Token
                </h2>

                <p className="mt-0.5 text-[12px] text-[#8fa394]">
                  Hardware authorization secret (corresponds to{" "}
                  <code className="rounded bg-[#f1f4f1] px-1 py-0.5 text-[11px] font-mono text-[#2f7043]">
                    ENROLL_AUTH_TOKEN
                  </code>{" "}
                  in the ESP32 firmware).
                </p>
              </div>

              <Badge tone={isTokenConfigured ? "green" : "gray"} dot>
                {isTokenConfigured ? "Configured" : "Not configured"}
              </Badge>
            </div>

            {connectedDevice && connectedDevice.enrollAuthRequired === false && (
              <p className="mb-3 text-[12px] text-[#8fa394]">
                The connected device does not require an authorization token for enrollment.
              </p>
            )}

            <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 w-full flex-1 sm:min-w-[240px]">
                <input
                  type={showToken ? "text" : "password"}
                  autoComplete="off"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Enter device enrollment token..."
                  className="w-full rounded-xl border border-[#e2e8e4] bg-white pl-3 pr-10 py-1.5 text-[12px] text-[#3d4a41] focus:outline-none focus:ring-2 focus:ring-[#3a7d4e]/30"
                />

                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8fa394] hover:text-[#3d4a41]"
                  title={showToken ? "Hide token" : "Show token"}
                >
                  {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              <button
                type="button"
                disabled={!tokenInput.trim()}
                onClick={() => {
                  saveEnrollmentToken(tokenInput);
                  setTokenSavedMessage("Token saved successfully.");
                  setTimeout(() => setTokenSavedMessage(null), 3000);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-1.5 text-[12px] font-semibold text-white transition-colors disabled:opacity-40 sm:w-auto"
                style={{ background: "#3a7d4e" }}
              >
                Save Token
              </button>

              <button
                type="button"
                disabled={!isTokenConfigured}
                onClick={() => {
                  clearEnrollmentToken();
                  setTokenInput("");
                  setTokenSavedMessage("Token removed.");
                  setTimeout(() => setTokenSavedMessage(null), 3000);
                }}
                className="flex w-full items-center justify-center gap-1 rounded-xl border border-[#e2e8e4] bg-white px-4 py-1.5 text-[12px] font-medium text-[#3d4a41] transition-colors hover:bg-[#f7f9f8] disabled:opacity-40 sm:w-auto"
              >
                Remove
              </button>
            </div>

            {tokenSavedMessage && (
              <p className="mt-2 text-[12px] text-[#3a7d4e] flex items-center gap-1 font-medium">
                <Check size={13} />
                {tokenSavedMessage}
              </p>
            )}
          </Card>

          {/* ── Biometric Device Status ───────── */}
          <Card className="!p-4 sm:!p-5">
            <div className="flex min-w-0 flex-col items-start justify-between gap-2 sm:flex-row sm:gap-3">
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold text-[#18251c]">
                  Biometric Status
                </h2>

                <p className="mt-0.5 text-[12px] text-[#8fa394]">
                  Overall connection and operational status of the biometric authenticator
                </p>
              </div>

              {loadingStatus && !usbConnected ? (
                <span className="text-[11px] text-[#8fa394]">Checking…</span>
              ) : (
                <Badge tone={isDeviceOnline ? "green" : "gray"} dot>
                  {isDeviceOnline ? "Online" : "Offline"}
                </Badge>
              )}
            </div>

            {statusError && !usbConnected && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700"
              >
                {statusError}
              </p>
            )}

            <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex min-h-[84px] min-w-0 items-center gap-3 rounded-2xl border border-[#e7ece8] p-3 sm:p-4">
                <span
                  className={`flex h-14 w-14 aspect-square shrink-0 items-center justify-center rounded-full ${isDeviceOnline
                      ? "bg-[#eaf4ee] text-[#3a7d4e]"
                      : "bg-[#f1f4f1] text-[#9aaba0]"
                    }`}
                >
                  {isDeviceOnline ? (
                    <Wifi size={28} strokeWidth={1.5} aria-hidden />
                  ) : (
                    <WifiOff size={28} strokeWidth={1.5} aria-hidden />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-[#718076]">
                    Connection Status
                  </p>

                  <p
                    className={`mt-0.5 text-[14px] font-semibold ${isDeviceOnline ? "text-[#347849]" : "text-[#8fa394]"
                      }`}
                  >
                    {loadingStatus && !usbConnected
                      ? "Checking…"
                      : isDeviceOnline
                        ? "Active"
                        : "Offline"}
                  </p>

                  <p className="mt-0.5 break-words text-[10px] text-[#8fa394]">
                    {usbConnected
                      ? `Direct USB serial connection (${connectedDevice?.deviceId || "ARIS Authenticator"})`
                      : netStatus?.connected
                        ? "Connected to ARIS server via Wi-Fi / network"
                        : "No active device connection detected"}
                  </p>
                </div>
              </div>

              <div className="flex min-h-[84px] min-w-0 items-center gap-3 rounded-2xl border border-[#e7ece8] p-3 sm:p-4">
                <span
                  className={`flex h-14 w-14 aspect-square shrink-0 items-center justify-center rounded-full ${isDeviceOnline
                      ? "bg-[#eaf4ee] text-[#3a7d4e]"
                      : "bg-[#f1f4f1] text-[#9aaba0]"
                    }`}
                >
                  <Fingerprint size={28} strokeWidth={1.5} aria-hidden />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-[#718076]">
                    Last Activity
                  </p>

                  <p
                    className={`mt-0.5 text-[14px] font-semibold ${isDeviceOnline ? "text-[#347849]" : "text-[#8fa394]"
                      }`}
                  >
                    {usbConnected
                      ? "Active Now"
                      : loadingStatus
                        ? "—"
                        : timeAgo(netStatus?.lastSeen ?? null)}
                  </p>

                  <p className="mt-0.5 break-words text-[10px] text-[#8fa394]">
                    {usbConnected
                      ? "Live USB connection"
                      : netStatus?.lastSeen
                        ? fmtDate(netStatus.lastSeen)
                        : "No connection recorded"}
                  </p>
                </div>
              </div>
            </div>

            {(usbConnected ||
              netStatus?.deviceId ||
              netStatus?.ip ||
              netStatus?.firmwareVersion) && (
                <div className="mt-3 rounded-xl border border-[#e7ece8] bg-[#f8faf8] p-3 divide-y divide-[#edf0ed]">
                  <InfoRow
                    label="Device ID"
                    value={
                      connectedDevice?.deviceId ??
                      netStatus?.deviceId ??
                      (usbConnected ? "ARIS-USB-Device" : "—")
                    }
                  />

                  {netStatus?.ip && (
                    <InfoRow label="IP Address" value={netStatus.ip} />
                  )}

                  <InfoRow
                    label="Firmware Version"
                    value={
                      connectedDevice?.firmwareVersion ??
                      netStatus?.firmwareVersion ??
                      "—"
                    }
                  />

                  {connectedDevice?.model && (
                    <InfoRow
                      label="Sensor Model"
                      value={connectedDevice.model}
                    />
                  )}

                  {connectedDevice?.sensorStatus && (
                    <InfoRow
                      label="Sensor Status"
                      value={connectedDevice.sensorStatus}
                    />
                  )}
                </div>
              )}
          </Card>
        </>
      )}
    </div>
  );
}

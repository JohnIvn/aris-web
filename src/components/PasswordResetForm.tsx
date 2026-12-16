import { useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { apiClient } from "@/services/apiClient";
import { PrimaryButton } from "@/components/ui";

const inputStyle = "mt-1 block h-11 w-full rounded-xl border border-[#e2e8e4] px-3 text-sm";

export default function PasswordResetForm({ initialEmail, close }: { initialEmail: string; close: () => void }) {
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (step === "request") {
        await apiClient.post("/auth/forgot-password", { email: email.trim() });
        setStep("reset");
      } else {
        const password = data.get("password");
        if (password !== data.get("confirm")) {
          setError("The passwords must match.");
          return;
        }
        await apiClient.post("/auth/reset-password", {
          email: email.trim(), code: String(data.get("code")).trim(), password,
        });
        setStep("done");
      }
    } catch (reason) {
      const response = isAxiosError(reason) ? reason.response : undefined;
      const message = response?.data?.message;
      const detail = Array.isArray(message) ? message.join(" ") : message;
      setError(response?.status === 400 && typeof detail === "string" && detail
        ? detail
        : "Unable to complete this request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "done") return (
    <div className="space-y-4">
      <p role="status">Password updated. Sign in with your new password.</p>
      <PrimaryButton onClick={close}>Back to sign in</PrimaryButton>
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      {step === "request" ? (
        <label className="block">Account email
          <input className={inputStyle} disabled={busy} required type="email" pattern={String.raw`.+@.+\..+`} title="Enter a full email address, such as name@example.com." autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        </label>
      ) : (
        <>
          <p role="status">Check {email} for your reset code. It expires in 15 minutes.</p>
          <label className="block">Six-digit reset code
            <input className={inputStyle} name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" />
          </label>
          <label className="block">New password (at least 8 characters)
            <input className={inputStyle} name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
          </label>
          <label className="block">Confirm new password
            <input className={inputStyle} name="confirm" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
          </label>
        </>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <PrimaryButton type="submit" disabled={busy}>{busy ? "Please wait…" : step === "request" ? "Email reset code" : "Update password"}</PrimaryButton>
      {step === "reset" && <button type="button" disabled={busy} className="underline" onClick={() => { setError(""); setStep("request"); }}>Request another code</button>}
    </form>
  );
}

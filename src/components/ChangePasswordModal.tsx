import { useEffect, useState, type FormEvent } from "react";
import { isPasswordValid } from "@/components/PasswordField";
import { GhostButton, Modal, PrimaryButton } from "@/components/ui";
import { saveResource } from "@/services/dataSource";

export default function ChangePasswordModal({
  isOpen,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPassword("");
    setConfirmPassword("");
    setError("");
  }, [isOpen]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isPasswordValid(password)) {
      setError("Use 8–15 characters with a capital letter, a number, and a symbol.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await saveResource("/users/me/password", { password, confirmPassword }, "POST");
      onClose();
      onSuccess?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to change password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={saving ? () => undefined : onClose} title="Change Password" align="left">
      <form className="w-full space-y-4" onSubmit={(event) => void submit(event)}>
        <p className="text-[12px] text-[#718076]">
          Choose a new password with 8–15 characters, including a capital letter, a number, and a symbol.
        </p>
        <div>
          <label htmlFor="new-password" className="mb-1 block text-[12px] font-medium text-[#536258]">
            New password
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            maxLength={15}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="h-11 w-full rounded-xl border border-[#d6ded8] bg-white px-3 text-[13px] outline-none focus:border-[#2d4a36]"
          />
        </div>
        <div>
          <label htmlFor="confirm-password" className="mb-1 block text-[12px] font-medium text-[#536258]">
            Confirm new password
          </label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            maxLength={15}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className="h-11 w-full rounded-xl border border-[#d6ded8] bg-white px-3 text-[13px] outline-none focus:border-[#2d4a36]"
          />
        </div>
        {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <GhostButton type="button" onClick={onClose} disabled={saving}>Cancel</GhostButton>
          <PrimaryButton type="submit" disabled={saving}>{saving ? "Saving..." : "Save password"}</PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}
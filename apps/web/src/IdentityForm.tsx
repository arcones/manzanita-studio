import { useState, type FormEvent } from "react";
import { acceptInvite, login, requestPasswordRecovery, updateUser } from "@netlify/identity";

type FormMode = "login" | "invite" | "recovery" | "reset";

const formLabels: Record<FormMode, string> = {
  login: "Entrar",
  invite: "Aceptar invitación",
  recovery: "Enviar enlace de recuperación",
  reset: "Guardar contraseña",
};

export function IdentityForm({ recovering, invitationToken }: { recovering: boolean; invitationToken?: string }) {
  const [mode, setMode] = useState<FormMode>(invitationToken ? "invite" : recovering ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function changeMode(next: FormMode) {
    setMode(next);
    setPassword("");
    setMessage("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      switch (mode) {
        case "login":
          await login(email.trim(), password);
          break;
        case "invite":
          if (!invitationToken) throw new Error();
          await acceptInvite(invitationToken, password);
          break;
        case "recovery":
          await requestPasswordRecovery(email.trim());
          changeMode("login");
          setMessage("Si la cuenta existe, recibirás un enlace para cambiar la contraseña.");
          return;
        case "reset":
          await updateUser({ password });
          break;
      }
      location.replace("/");
    } catch {
      setError(mode === "login"
        ? "No se pudo iniciar sesión. Revisa tus datos y confirma tu correo."
        : "No se pudo completar la solicitud. Inténtalo de nuevo.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <h2>{mode === "reset" ? "Elige una contraseña nueva" : formLabels[mode]}</h2>
      <form onSubmit={submit}>
        {(mode === "login" || mode === "recovery") && (
          <label>
            Correo electrónico
            <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
        )}
        {mode !== "recovery" && (
          <label>
            Contraseña
            <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"}
              required minLength={mode === "login" ? undefined : 8} value={password}
              onChange={(event) => setPassword(event.target.value)} />
          </label>
        )}
        <button type="submit" className="primary" disabled={submitting}>{formLabels[mode]}</button>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
      {mode === "login" && (
        <div className="account-actions">
          <button type="button" className="secondary" disabled={submitting} onClick={() => changeMode("recovery")}>Olvidé mi contraseña</button>
        </div>
      )}
      {mode === "recovery" && (
        <button type="button" className="secondary" disabled={submitting} onClick={() => changeMode("login")}>Volver a entrar</button>
      )}
    </>
  );
}

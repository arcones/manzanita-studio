import { useState, type FormEvent } from "react";
import { login, requestPasswordRecovery, signup, updateUser } from "@netlify/identity";

type FormMode = "login" | "signup" | "recovery" | "reset";

const formLabels: Record<FormMode, string> = {
  login: "Entrar",
  signup: "Crear cuenta",
  recovery: "Enviar enlace de recuperación",
  reset: "Guardar contraseña",
};

export function IdentityForm({ recovering }: { recovering: boolean }) {
  const [mode, setMode] = useState<FormMode>(recovering ? "reset" : "login");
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
        case "signup": {
          const user = await signup(email.trim(), password);
          if (!user.confirmedAt) {
            changeMode("login");
            setMessage("Revisa tu correo para confirmar la cuenta.");
            return;
          }
          break;
        }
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
        {mode !== "reset" && (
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
          <button type="button" className="secondary" disabled={submitting} onClick={() => changeMode("signup")}>Crear cuenta</button>
          <button type="button" className="secondary" disabled={submitting} onClick={() => changeMode("recovery")}>Olvidé mi contraseña</button>
        </div>
      )}
      {(mode === "signup" || mode === "recovery") && (
        <button type="button" className="secondary" disabled={submitting} onClick={() => changeMode("login")}>Volver a entrar</button>
      )}
    </>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { App } from "./App.js";
import { requestMeta } from "./apiClient.js";

interface Account {
  id: string;
  username: string;
}

export function MetaDashboard() {
  const [accounts, setAccounts] = useState<Account[]>();
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  const [emailLogin, setEmailLogin] = useState<boolean>();
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [linkSent, setLinkSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emailToken, setEmailToken] = useState(() => /^#acceso=([a-f0-9]{64})$/.exec(location.hash)?.[1]);
  const loginResult = new URLSearchParams(location.search).get("meta");

  useEffect(() => {
    if (location.hash === "#_=_") history.replaceState(history.state, "", location.pathname + location.search);
    const controller = new AbortController();
    Promise.all([
      requestMeta<{ accounts: Account[] }>("session", { signal: controller.signal }),
      requestMeta<{ email: boolean }>("login-method", { signal: controller.signal }),
    ])
      .then(([session, method]) => {
        if (controller.signal.aborted) return;
        setEmailLogin(method?.email ?? false);
        setSignedIn(Boolean(session));
        setAccounts(session?.accounts ?? []);
        setAccountId(session?.accounts[0]?.id ?? "");
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAccounts([]);
          setError("No se pudo comprobar la sesión.");
        }
      });
    return () => controller.abort();
  }, []);

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/meta/email-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error();
      setLinkSent(true);
    } catch {
      setError("No se pudo enviar el enlace. Inténtalo en un minuto.");
    } finally {
      setSubmitting(false);
    }
  }

  async function redeemEmailLink() {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/meta/email-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: emailToken }),
      });
      if (!response.ok) throw new Error();
      location.replace("/");
    } catch {
      history.replaceState(history.state, "", location.pathname + location.search);
      setEmailToken(undefined);
      setError("No se pudo usar el enlace. Pide uno nuevo.");
      setSubmitting(false);
    }
  }

  async function logout() {
    try {
      const response = await fetch("/api/meta/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      location.replace("/");
    } catch {
      setError("No se pudo cerrar la sesión.");
    }
  }

  const account = accounts?.find(({ id }) => id === accountId);
  if (account && !emailToken) {
    return (
      <App key={account.id} accountId={account.id} accountControls={
        <>
          <label>
            Cuenta de Instagram
            <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
              {accounts?.map(({ id, username }) => <option key={id} value={id}>@{username}</option>)}
            </select>
          </label>
          <button type="button" className="secondary" onClick={() => void logout()}>Cerrar sesión</button>
          {error && <p role="alert">{error}</p>}
        </>
      } />
    );
  }

  return (
    <main>
      <section>
        <h1>🍎 Manzanita Studio</h1>
        {error && <p role="alert">{error}</p>}
        {emailToken ? (
          <button type="button" className="primary" disabled={submitting} onClick={() => void redeemEmailLink()}>Entrar en Manzanita Studio</button>
        ) : accounts === undefined ? (
          <p>Comprobando la sesión…</p>
        ) : (
          <>
            <h2>{emailLogin ? (signedIn ? "Vincula tu cuenta de Instagram" : "Inicia sesión con tu correo") : "Crea tu cuenta en Manzanita Studio"}</h2>
            {loginResult === "failed" && <p role="alert">No se pudo iniciar sesión con Meta.</p>}
            {loginResult === "no-account" && <p role="alert">Meta no dio acceso a una cuenta profesional autorizada para esta prueba.</p>}
            <div className="account-actions">
              {emailLogin && !signedIn ? (
                <form onSubmit={submitEmail}>
                  <label>
                    Correo electrónico
                    <input type="email" autoComplete="email" required value={email} onChange={(event) => {
                      setEmail(event.target.value);
                      setLinkSent(false);
                    }} />
                  </label>
                  <button className="primary" type="submit" disabled={submitting}>Enviar enlace de acceso</button>
                  {linkSent && <p role="status">Si tu correo está autorizado, recibirás un enlace de acceso.</p>}
                </form>
              ) : emailLogin !== undefined ? (
                <a className="primary" href="/api/meta/login">{emailLogin ? "Vincular Instagram" : "Continuar con Meta"}</a>
              ) : null}
              {emailLogin && signedIn && <button type="button" className="secondary" onClick={() => void logout()}>Cerrar sesión</button>}
              <a href="/demo">Probar la demo</a>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

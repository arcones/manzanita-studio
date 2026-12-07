import { useEffect, useState } from "react";
import { getUser, handleAuthCallback, logout as logoutIdentity } from "@netlify/identity";
import { IdentityForm } from "./IdentityForm.js";
import { App } from "./App.js";
import { requestMeta } from "./apiClient.js";

interface Account {
  id: string;
  username: string;
}

let identityCallback: ReturnType<typeof handleAuthCallback> | undefined;

export function MetaDashboard() {
  const [accounts, setAccounts] = useState<Account[]>();
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  const [identityEnabled, setIdentityEnabled] = useState<boolean>();
  const [signedIn, setSignedIn] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [reconnect, setReconnect] = useState(false);
  const loginResult = new URLSearchParams(location.search).get("meta");

  useEffect(() => {
    if (location.hash === "#_=_") history.replaceState(history.state, "", location.pathname + location.search);
    const controller = new AbortController();
    async function loadSession() {
      const method = await requestMeta<{ identity: boolean }>("login-method", { signal: controller.signal });
      if (controller.signal.aborted) return;
      setIdentityEnabled(method?.identity ?? false);
      if (method?.identity) {
        if (location.hash) identityCallback ??= handleAuthCallback();
        if ((await identityCallback)?.type === "recovery") {
          if (!controller.signal.aborted) {
            setRecovering(true);
            setAccounts([]);
          }
          return;
        }
        await getUser();
      }
      if (controller.signal.aborted) return;
      const session = await requestMeta<{ accounts: Account[]; reconnect?: boolean }>("session", { signal: controller.signal });
      if (controller.signal.aborted) return;
      setSignedIn(Boolean(session));
      setReconnect(Boolean(session?.reconnect));
      setAccounts(session?.accounts ?? []);
      setAccountId(session?.accounts[0]?.id ?? "");
    }

    void loadSession().catch(() => {
      if (!controller.signal.aborted) {
        setAccounts([]);
        setError("No se pudo comprobar la sesión.");
      }
    });
    return () => controller.abort();
  }, []);

  async function logout() {
    try {
      if (identityEnabled) {
        await logoutIdentity();
      } else {
        const response = await fetch("/api/meta/logout", { method: "POST" });
        if (!response.ok) throw new Error();
      }
      location.replace("/");
    } catch {
      setError("No se pudo cerrar la sesión.");
    }
  }

  const account = accounts?.find(({ id }) => id === accountId);
  if (account) {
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
        {accounts === undefined ? (
          <p>Comprobando la sesión…</p>
        ) : (
          <>
            {identityEnabled && !signedIn ? (
              <IdentityForm recovering={recovering} />
            ) : identityEnabled !== undefined ? (
              <>
                <h2>{identityEnabled ? (reconnect ? "Reconecta Instagram" : "Conecta tu cuenta de Instagram") : "Crea tu cuenta en Manzanita Studio"}</h2>
                {loginResult === "failed" && <p role="alert">No se pudo conectar con Meta.</p>}
                {loginResult === "no-account" && <p role="alert">Meta no dio acceso a una cuenta profesional autorizada.</p>}
                {loginResult === "already-linked" && <p role="alert">Esa cuenta de Instagram ya está vinculada a otro usuario de Manzanita.</p>}
                <div className="account-actions">
                  <a className="primary" href="/api/meta/login">
                    {identityEnabled ? (reconnect ? "Reconectar Instagram" : "Conectar Instagram") : "Continuar con Meta"}
                  </a>
                  {identityEnabled && <button type="button" className="secondary" onClick={() => void logout()}>Cerrar sesión</button>}
                </div>
              </>
            ) : null}
            <a href="/demo">Probar la demo</a>
          </>
        )}
      </section>
    </main>
  );
}

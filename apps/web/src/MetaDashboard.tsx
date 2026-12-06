import { useEffect, useState } from "react";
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
  const loginResult = new URLSearchParams(location.search).get("meta");

  useEffect(() => {
    if (location.hash === "#_=_") history.replaceState(history.state, "", location.pathname + location.search);
    const controller = new AbortController();
    requestMeta<{ accounts: Account[] }>("session", { signal: controller.signal })
      .then((session) => {
        if (controller.signal.aborted) return;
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
            <h2>Crea tu cuenta en Manzanita Studio</h2>
            {loginResult === "failed" && <p role="alert">No se pudo iniciar sesión con Meta.</p>}
            {loginResult === "no-account" && <p role="alert">Meta no dio acceso a una cuenta profesional autorizada para esta prueba.</p>}
            <div className="account-actions">
              <a className="primary" href="/api/meta/login">Continuar con Meta</a>
              <a href="/demo">Probar la demo</a>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

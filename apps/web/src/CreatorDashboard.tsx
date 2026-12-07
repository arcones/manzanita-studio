import { useEffect, useState } from "react";
import { getUser, handleAuthCallback, logout as logoutIdentity } from "@netlify/identity";
import { App } from "./App.js";
import { IdentityForm } from "./IdentityForm.js";
import { requestInstagram } from "./apiClient.js";

interface Account {
  id: string;
  username: string;
}

let identityCallback: ReturnType<typeof handleAuthCallback> | undefined;

export function CreatorDashboard() {
  const [account, setAccount] = useState<Account | null>();
  const [signedIn, setSignedIn] = useState(false);
  const [automationAvailable, setAutomationAvailable] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [invitationToken, setInvitationToken] = useState<string>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadSession() {
      const invite = new URLSearchParams(location.hash.slice(1)).get("invite_token");
      if (invite) {
        setInvitationToken(invite);
        setAccount(null);
        return;
      }
      if (location.hash) identityCallback ??= handleAuthCallback();
      if ((await identityCallback)?.type === "recovery") {
        if (!controller.signal.aborted) {
          setRecovering(true);
          setAccount(null);
        }
        return;
      }
      const user = await getUser();
      if (controller.signal.aborted) return;
      setSignedIn(Boolean(user));
      if (!user) {
        setAccount(null);
        return;
      }
      const session = await requestInstagram<{ accounts: Account[]; instagramUnavailable?: boolean; automationAvailable?: boolean }>(
        "session", { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setSignedIn(Boolean(session));
      setAutomationAvailable(Boolean(session?.automationAvailable));
      setAccount(session?.accounts[0] ?? null);
      if (session?.instagramUnavailable) setError("Instagram no está disponible. Revisa el token del servidor.");
    }

    void loadSession().catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setAccount(null);
        setError(error instanceof Error && error.message === "Esta cuenta no tiene acceso a Manzanita Studio."
          ? error.message
          : "No se pudo comprobar la sesión.");
      }
    });
    return () => controller.abort();
  }, []);

  async function logout() {
    try {
      await logoutIdentity();
      location.replace("/");
    } catch {
      setError("No se pudo cerrar la sesión.");
    }
  }

  if (account) {
    return (
      <App key={account.id} accountId={account.id} automationAvailable={automationAvailable} accountControls={
        <>
          <span>@{account.username}</span>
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
        {account === undefined ? (
          <p>Comprobando la sesión…</p>
        ) : signedIn ? (
          <button type="button" className="secondary" onClick={() => void logout()}>Cerrar sesión</button>
        ) : (
          <IdentityForm recovering={recovering} invitationToken={invitationToken} />
        )}
        <a href="/demo">Probar la demo</a>
      </section>
    </main>
  );
}

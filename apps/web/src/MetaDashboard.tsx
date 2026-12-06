import { useEffect, useState } from "react";

interface Account {
  id: string;
  username: string;
}

interface InstagramPost {
  id: string;
  caption?: string;
  timestamp: string;
  permalink?: string;
  like_count?: number;
  comments_count?: number;
}

interface PostPage {
  posts: InstagramPost[];
  nextCursor?: string;
}

async function readMeta<Response>(path: string, signal?: AbortSignal): Promise<Response | null> {
  const response = await fetch(`/api/meta/${path}`, { signal, cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("No se pudieron cargar los datos de Instagram.");
  return response.json();
}

export function MetaDashboard() {
  const [accounts, setAccounts] = useState<Account[]>();
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  const loginResult = new URLSearchParams(location.search).get("meta");

  useEffect(() => {
    const controller = new AbortController();
    readMeta<{ accounts: Account[] }>("session", controller.signal)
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

  return (
    <main>
      <section>
        <h1>🍎 Manzanita Studio</h1>
        {error && <p role="alert">{error}</p>}
        {accounts === undefined ? (
          <p>Comprobando la sesión…</p>
        ) : accounts.length === 0 ? (
          <>
            <h2>Crea tu cuenta en Manzanita Studio</h2>
            {loginResult === "failed" && <p role="alert">No se pudo iniciar sesión con Meta.</p>}
            {loginResult === "no-account" && <p role="alert">Meta no dio acceso a una cuenta profesional autorizada para esta prueba.</p>}
            <div className="account-actions">
              <a className="primary" href="/api/meta/login">Continuar con Meta</a>
              <a href="/demo">Probar la demo</a>
            </div>
          </>
        ) : (
          <>
            <label>
              Cuenta de Instagram
              <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                {accounts.map((account) => <option key={account.id} value={account.id}>@{account.username}</option>)}
              </select>
            </label>
            <button type="button" className="secondary" onClick={() => void logout()}>Cerrar sesión</button>
          </>
        )}
      </section>
      {accountId && <InstagramPosts key={accountId} accountId={accountId} />}
    </main>
  );
}

function InstagramPosts({ accountId }: { accountId: string }) {
  const [posts, setPosts] = useState<InstagramPost[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = cursor ? `?${new URLSearchParams({ after: cursor })}` : "";
    readMeta<PostPage>(`accounts/${encodeURIComponent(accountId)}/posts${query}`, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        if (!page) {
          location.replace("/");
          return;
        }
        setPosts((current) => [...current, ...page.posts]);
        setNextCursor(page.nextCursor === cursor ? undefined : page.nextCursor);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("No se pudieron cargar las publicaciones.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accountId, cursor]);

  return (
    <section>
      <h2>Publicaciones de Instagram</h2>
      {error && <p role="alert">{error}</p>}
      {loading && <p>Cargando publicaciones…</p>}
      {!loading && !error && posts.length === 0 && <p>No hay publicaciones.</p>}
      <ul>
        {posts.map((post) => (
          <li key={post.id}>
            <strong>{post.caption || "Publicación sin texto"}</strong>
            <p>
              <time dateTime={post.timestamp}>{new Date(post.timestamp).toLocaleDateString("es-ES")}</time>
              {post.like_count !== undefined && ` · ${post.like_count} Me gusta`}
              {post.comments_count !== undefined && ` · ${post.comments_count} comentarios`}
            </p>
            {post.permalink?.startsWith("https://www.instagram.com/") && <a href={post.permalink}>Ver en Instagram</a>}
          </li>
        ))}
      </ul>
      {nextCursor && nextCursor !== cursor && (
        <button type="button" className="secondary" disabled={loading} onClick={() => {
          setError("");
          setLoading(true);
          setCursor(nextCursor);
        }}>Cargar más</button>
      )}
    </section>
  );
}

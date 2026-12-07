import { useEffect, useState, type ReactNode } from "react";
import type { Automation } from "@manzanita/shared";
import {
  fetchInstagramComments, fetchInstagramPosts, fetchPosts, saveInstagramAutomation, saveAutomation,
  type InstagramCommentPreview, type PostWithAutomation,
} from "./apiClient.js";
import { AutomationForm } from "./AutomationForm.js";
import { CommentPreviewTable } from "./CommentPreviewTable.js";
import { TrackingView } from "./TrackingView.js";

type Tab = "configuration" | "tracking";

function isAutomationActive(automation: Automation): boolean {
  return automation.enabled && !automation.testMode;
}

export function App({ accountId, accountControls, automationAvailable }: { accountId?: string; accountControls?: ReactNode; automationAvailable?: boolean }) {
  const [posts, setPosts] = useState<PostWithAutomation[]>([]);
  const [selectedMediaId, setSelectedMediaId] = useState<string>();
  const [draft, setDraft] = useState<Automation>();
  const [activeTab, setActiveTab] = useState<Tab>("configuration");
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [commentPreview, setCommentPreview] = useState<{ mediaId: string; data?: InstagramCommentPreview; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    const request = accountId
      ? fetchInstagramPosts(accountId, undefined, controller.signal)
      : fetchPosts().then((posts) => ({ posts, nextCursor: undefined }));
    request.then(({ posts: loadedPosts, nextCursor: cursor }) => {
      if (controller.signal.aborted) return;
      setPosts(loadedPosts);
      setNextCursor(cursor);
      const firstPost = loadedPosts[0];
      if (firstPost) selectPost(firstPost);
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setErrorMessage(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingPosts(false);
    });
    return () => controller.abort();
  }, [accountId]);

  useEffect(() => {
    if (!accountId || !selectedMediaId) return;
    const controller = new AbortController();
    const refresh = () => fetchInstagramComments(accountId, selectedMediaId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCommentPreview({ mediaId: selectedMediaId, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCommentPreview({ mediaId: selectedMediaId, error: "No se pudieron leer los comentarios. Comprueba el permiso de comentarios en Meta." });
        }
      });
    void refresh();
    const interval = activeTab === "tracking" ? setInterval(() => void refresh(), 30_000) : undefined;
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [accountId, selectedMediaId, activeTab]);

  async function loadMorePosts() {
    if (!accountId || !nextCursor || loadingPosts) return;
    setLoadingPosts(true);
    try {
      const page = await fetchInstagramPosts(accountId, nextCursor);
      setPosts((current) => [...new Map([...current, ...page.posts].map((post) => [post.mediaId, post])).values()]);
      setNextCursor(page.nextCursor);
      setErrorMessage(undefined);
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setLoadingPosts(false);
    }
  }

  function selectPost(post: PostWithAutomation) {
    setSelectedMediaId(post.mediaId);
    setDraft(post.automation);
    setActiveTab(isAutomationActive(post.automation) ? "tracking" : "configuration");
  }

  async function persistAutomation(automation: Automation, confirmed = false) {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const savedAutomation = accountId ? await saveInstagramAutomation(accountId, automation, confirmed) : await saveAutomation(automation);
      setPosts((current) =>
        current.map((post) => (post.mediaId === savedAutomation.mediaId ? { ...post, automation: savedAutomation } : post)),
      );
      setDraft(savedAutomation);
      setActiveTab(isAutomationActive(savedAutomation) ? "tracking" : "configuration");
      setErrorMessage(undefined);
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setIsSaving(false);
    }
  }

  function saveDraft() {
    if (!draft || !selectedPost || savedAutomationIsActive) return;
    if (isAutomationActive(draft) && !window.confirm("¿Activar la automatización de este post?")) return;
    void persistAutomation(draft);
  }

  function activateAutomation() {
    if (!draft || !automationAvailable) return;
    const publicReplyNotice = draft.publicRepliesEnabled
      ? " También se publicará una respuesta debajo de cada comentario coincidente cuyo DM esté confirmado, incluidos los DMs ya enviados."
      : "";
    if (!window.confirm("¿Activar la automatización? Se enviará el DM con el enlace a quienes hayan comentado la palabra clave en los últimos 7 días y a quienes lo hagan a partir de ahora." + publicReplyNotice)) return;
    void persistAutomation({ ...draft, enabled: true, testMode: false }, true);
  }

  const selectedPost = posts.find((post) => post.mediaId === selectedMediaId);
  const savedAutomationIsActive = !!selectedPost && isAutomationActive(selectedPost.automation);
  const selectedCommentPreview = commentPreview?.mediaId === selectedMediaId ? commentPreview : undefined;
  const canViewTracking = savedAutomationIsActive || !!accountId;
  const hasUnsavedChanges = selectedPost && JSON.stringify(selectedPost.automation) !== JSON.stringify(draft);

  return (
    <div className="layout">
      <aside className="post-list">
        <h1>
          <span className="logo" aria-hidden="true">🍎</span> Manzanita Studio
        </h1>
        {accountId ? accountControls : (
          <>
            <p className="local-banner">🌱 Demo con datos de ejemplo. No se envía nada a Instagram.</p>
            <p><a href="/">Salir de la demo</a></p>
          </>
        )}
        <h3 className="list-title">Tus posts</h3>
        <div className="post-items">
          {posts.map((post) => (
            <button
              key={post.mediaId}
              className={post.mediaId === selectedMediaId ? "post-item selected" : "post-item"}
              onClick={() => selectPost(post)}
              disabled={isSaving}
            >
              <span>{post.caption}</span>
              <small>
                {post.automation.keyword ? `palabra clave: ${post.automation.keyword}` : "sin automatizar"}
                {isAutomationActive(post.automation) ? " · activada" : accountId ? " · desactivada" : " · desactivada (modo prueba)"}
              </small>
            </button>
          ))}
        </div>
        {loadingPosts && <p className="muted">Cargando publicaciones…</p>}
        {!loadingPosts && !errorMessage && posts.length === 0 && <p>No hay publicaciones.</p>}
        {nextCursor && <button className="secondary" disabled={loadingPosts} onClick={() => void loadMorePosts()}>Cargar más</button>}
      </aside>
      <main>
        {errorMessage && <p className="error">{errorMessage}</p>}
        {selectedPost && draft && (
          <>
            <nav className="tabs">
              <button className={activeTab === "configuration" ? "tab active" : "tab"} onClick={() => setActiveTab("configuration")}>
                ⚙️ Configuración
              </button>
              {canViewTracking && (
                <button className={activeTab === "tracking" ? "tab active" : "tab"} onClick={() => setActiveTab("tracking")}>
                  📊 Seguimiento
                </button>
              )}
            </nav>
            {activeTab === "configuration" || !canViewTracking ? (
              <>
                <AutomationForm
                  automation={draft}
                  onChange={setDraft}
                  onSave={saveDraft}
                  hasUnsavedChanges={!!hasUnsavedChanges}
                  savedAutomationIsActive={savedAutomationIsActive}
                  isSaving={isSaving}
                  liveWorkspace={!!accountId}
                  activate={automationAvailable ? activateAutomation : undefined}
                />
                {savedAutomationIsActive && (
                  <section>
                    <p className="muted">Detén la automatización para editar su configuración.</p>
                    <button
                      type="button"
                      className="secondary"
                      disabled={isSaving}
                      onClick={() => void persistAutomation({ ...selectedPost.automation, enabled: false, testMode: true })}
                    >
                      Detener automatización
                    </button>
                  </section>
                )}
                {accountId && !selectedCommentPreview?.data ? (
                  <section>
                    <h2>Vista previa de comentarios</h2>
                    {selectedPost.commentCount !== undefined && <p>Total de comentarios: <strong>{selectedPost.commentCount}</strong></p>}
                    <p className="muted">{selectedCommentPreview?.error ?? "Cargando comentarios…"}</p>
                  </section>
                ) : (
                  <CommentPreviewTable
                    automation={draft}
                    comments={selectedCommentPreview?.data?.comments ?? selectedPost.comments}
                    totalComments={selectedPost.commentCount}
                    partial={selectedCommentPreview?.data?.partial}
                    isDemo={!accountId}
                  />
                )}
              </>
            ) : (
              <TrackingView post={selectedPost} instagramPreview={accountId ? selectedCommentPreview?.data : undefined} isDemo={!accountId} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

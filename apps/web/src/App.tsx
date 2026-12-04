import { useEffect, useState } from "react";
import type { Automation } from "@manzanita/shared";
import { fetchPosts, saveAutomation, type PostWithAutomation } from "./apiClient.js";
import { AutomationForm } from "./AutomationForm.js";
import { CommentPreviewTable } from "./CommentPreviewTable.js";
import { TrackingView } from "./TrackingView.js";

type Tab = "configuration" | "tracking";

function isAutomationActive(automation: Automation): boolean {
  return automation.enabled && !automation.testMode;
}

export function App() {
  const [posts, setPosts] = useState<PostWithAutomation[]>([]);
  const [selectedMediaId, setSelectedMediaId] = useState<string>();
  const [draft, setDraft] = useState<Automation>();
  const [activeTab, setActiveTab] = useState<Tab>("configuration");
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetchPosts()
      .then((loadedPosts) => {
        setPosts(loadedPosts);
        const firstPost = loadedPosts[0];
        if (firstPost) selectPost(firstPost);
      })
      .catch((error: Error) => setErrorMessage(error.message));
  }, []);

  function selectPost(post: PostWithAutomation) {
    setSelectedMediaId(post.mediaId);
    setDraft(post.automation);
    setActiveTab(isAutomationActive(post.automation) ? "tracking" : "configuration");
  }

  async function reloadPosts() {
    try {
      setPosts(await fetchPosts());
      setErrorMessage(undefined);
    } catch (error) {
      setErrorMessage((error as Error).message);
    }
  }

  async function persistAutomation(automation: Automation) {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const savedAutomation = await saveAutomation(automation);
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

  const selectedPost = posts.find((post) => post.mediaId === selectedMediaId);
  const savedAutomationIsActive = !!selectedPost && isAutomationActive(selectedPost.automation);
  const hasUnsavedChanges = selectedPost && JSON.stringify(selectedPost.automation) !== JSON.stringify(draft);

  return (
    <div className="layout">
      <aside className="post-list">
        <h1>
          <span className="logo" aria-hidden="true">🍎</span> Manzanita Studio
        </h1>
        <p className="local-banner">🌱 Demo con datos de ejemplo. No se envía nada a Instagram.</p>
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
                {isAutomationActive(post.automation) ? " · activada" : " · desactivada (modo prueba)"}
              </small>
            </button>
          ))}
        </div>
      </aside>
      <main>
        {errorMessage && <p className="error">{errorMessage}</p>}
        {selectedPost && draft && (
          <>
            <nav className="tabs">
              <button className={activeTab === "configuration" ? "tab active" : "tab"} onClick={() => setActiveTab("configuration")}>
                ⚙️ Configuración
              </button>
              {savedAutomationIsActive && (
                <button className={activeTab === "tracking" ? "tab active" : "tab"} onClick={() => setActiveTab("tracking")}>
                  📊 Seguimiento
                </button>
              )}
            </nav>
            {activeTab === "configuration" || !savedAutomationIsActive ? (
              <>
                <AutomationForm
                  automation={draft}
                  onChange={setDraft}
                  onSave={saveDraft}
                  hasUnsavedChanges={!!hasUnsavedChanges}
                  savedAutomationIsActive={savedAutomationIsActive}
                  isSaving={isSaving}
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
                <CommentPreviewTable automation={draft} comments={selectedPost.comments} />
              </>
            ) : (
              <TrackingView post={selectedPost} hasUnsavedChanges={!!hasUnsavedChanges} onActivityChanged={reloadPosts} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

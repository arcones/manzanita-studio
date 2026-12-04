import { useEffect, useState } from "react";
import type { Automation } from "@manzanita/shared";
import { fetchPosts, saveAutomation, type PostWithAutomation } from "./apiClient.js";
import { AutomationForm } from "./AutomationForm.js";
import { CommentPreviewTable } from "./CommentPreviewTable.js";
import { TrackingView } from "./TrackingView.js";

type Tab = "configuration" | "tracking";

export function App() {
  const [posts, setPosts] = useState<PostWithAutomation[]>([]);
  const [selectedMediaId, setSelectedMediaId] = useState<string>();
  const [draft, setDraft] = useState<Automation>();
  const [activeTab, setActiveTab] = useState<Tab>("configuration");
  const [errorMessage, setErrorMessage] = useState<string>();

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
  }

  async function reloadPosts() {
    try {
      setPosts(await fetchPosts());
      setErrorMessage(undefined);
    } catch (error) {
      setErrorMessage((error as Error).message);
    }
  }

  async function saveDraft() {
    if (!draft) return;
    try {
      const savedAutomation = await saveAutomation(draft);
      setPosts((current) =>
        current.map((post) => (post.mediaId === savedAutomation.mediaId ? { ...post, automation: savedAutomation } : post)),
      );
      setErrorMessage(undefined);
    } catch (error) {
      setErrorMessage((error as Error).message);
    }
  }

  const selectedPost = posts.find((post) => post.mediaId === selectedMediaId);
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
            >
              <span>{post.caption}</span>
              <small>
                {post.automation.keyword ? `palabra clave: ${post.automation.keyword}` : "sin automatizar"}
                {post.automation.enabled && !post.automation.testMode ? " · activada" : " · modo prueba"}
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
              <button className={activeTab === "tracking" ? "tab active" : "tab"} onClick={() => setActiveTab("tracking")}>
                📊 Seguimiento
              </button>
            </nav>
            {activeTab === "configuration" ? (
              <>
                <AutomationForm
                  automation={draft}
                  onChange={setDraft}
                  onSave={saveDraft}
                  hasUnsavedChanges={!!hasUnsavedChanges}
                  savedAutomationIsActive={selectedPost.automation.enabled && !selectedPost.automation.testMode}
                />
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

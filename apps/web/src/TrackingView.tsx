import { computeTrackingStats, previewComments } from "@manzanita/shared";
import type { InstagramCommentPreview, PostWithAutomation } from "./apiClient.js";

interface TrackingViewProps {
  post: PostWithAutomation;
  instagramPreview?: InstagramCommentPreview;
  isDemo: boolean;
}

const formatNumber = (value: number) => value.toLocaleString("es-ES");

function StatCard({ emoji, label, value, note }: { emoji: string; label: string; value: string; note?: string }) {
  return (
    <div className="stat-card">
      <span className="stat-emoji">{emoji}</span>
      <strong>{value}</strong>
      <span>{label}</span>
      {note && <small className="muted">{note}</small>}
    </div>
  );
}

function FunnelBar({ label, value, total }: { label: string; value: number; total: number }) {
  const widthPercent = total === 0 ? 0 : Math.round((value / total) * 100);
  return (
    <div className="funnel-row">
      <span className="funnel-label">{label}</span>
      <div className="funnel-track">
        <div className="funnel-fill" style={{ width: `${widthPercent}%` }} />
      </div>
      <span className="funnel-value">
        {value} <small className="muted">({widthPercent}%)</small>
      </span>
    </div>
  );
}

export function TrackingView({ post, instagramPreview, isDemo }: TrackingViewProps) {
  const { automation, comments, deliveries, stats: postStats } = post;
  if (!isDemo) {
    const matches = instagramPreview && previewComments(automation, instagramPreview.comments).filter(({ matches }) => matches).length;
    const privateReplies = Object.values(instagramPreview?.privateReplies ?? {});
    const sent = privateReplies.filter((status) => status === "sent").length;
    const unconfirmed = privateReplies.length - sent;
    const publicReplies = Object.values(instagramPreview?.publicReplies ?? {});
    const published = publicReplies.filter((status) => status === "sent").length;
    const unconfirmedPublicReplies = publicReplies.length - published;
    return (
      <section>
        <h2>Seguimiento de DMs</h2>
        <p>{automation.enabled && !automation.testMode ? "Envío automático activado" : "Envío automático desactivado"}</p>
        <div className="stat-grid">
          {postStats.likes !== undefined && <StatCard emoji="❤️" label="Me gusta" value={formatNumber(postStats.likes)} />}
          {post.commentCount !== undefined && <StatCard emoji="💬" label="Comentarios" value={formatNumber(post.commentCount)} />}
          {matches !== undefined && <StatCard emoji="✅" label="Coinciden con la palabra clave" value={formatNumber(matches)} note={instagramPreview?.partial ? "Entre los comentarios cargados" : undefined} />}
          {instagramPreview?.privateReplies && <StatCard emoji="📨" label="DMs enviados" value={formatNumber(sent)} note={instagramPreview.partial ? "Entre los comentarios cargados" : undefined} />}
          {unconfirmed > 0 && <StatCard emoji="⏳" label="Envíos sin confirmar" value={formatNumber(unconfirmed)} />}
          {(automation.publicRepliesEnabled || publicReplies.length > 0) && (
            <StatCard emoji="💬" label="Respuestas públicas" value={formatNumber(published)} note={instagramPreview?.partial ? "Entre los comentarios cargados" : undefined} />
          )}
          {unconfirmedPublicReplies > 0 && <StatCard emoji="⏳" label="Respuestas públicas sin confirmar" value={formatNumber(unconfirmedPublicReplies)} />}
        </div>
      </section>
    );
  }
  const now = new Date();
  const previews = previewComments(automation, comments);
  const stats = computeTrackingStats(previews, deliveries, now);
  const hasKeyword = automation.keyword.trim().length > 0;

  return (
    <>
      <p className="test-banner">
        🧪 <strong>Modo prueba con datos de ejemplo.</strong> Todo lo que hagas aquí es una simulación: no se envía nada a Instagram.
      </p>

      <section>
        <h2>El post 📸</h2>
        <div className="stat-grid">
          <StatCard emoji="👀" label="Alcance" value={formatNumber(postStats.reach ?? 0)} />
          <StatCard emoji="❤️" label="Me gusta" value={formatNumber(postStats.likes ?? 0)} />
          <StatCard emoji="🔖" label="Guardados" value={formatNumber(postStats.saves ?? 0)} />
          <StatCard emoji="📤" label="Compartidos" value={formatNumber(postStats.shares ?? 0)} />
          <StatCard emoji="💬" label="Comentarios" value={formatNumber(comments.length)} />
        </div>
      </section>

      {!hasKeyword ? (
        <p className="muted">Define la palabra clave en la pestaña Configuración para ver el seguimiento de la automatización.</p>
      ) : (
      <section>
        <h2>La automatización 🍏</h2>
        <div className="stat-grid">
          <StatCard emoji="✅" label="Coinciden con la palabra clave" value={formatNumber(stats.matchingComments)} />
          <StatCard emoji="📨" label="Con primer DM enviado" value={formatNumber(stats.answered)} />
          <StatCard
            emoji="⏳"
            label="Pendientes de responder"
            value={formatNumber(stats.pending)}
            note={stats.pendingWithClosedDmWindow > 0 ? `${stats.pendingWithClosedDmWindow} ya sin ventana de DM (más de 7 días)` : undefined}
          />
          <StatCard emoji="👆" label="Pulsaron el botón" value={`${stats.buttonTaps}`} note={`${stats.buttonTapRatePercent}% de los que recibieron el DM`} />
        </div>
        <div className="funnel">
          <FunnelBar label="Coinciden" value={stats.matchingComments} total={stats.matchingComments} />
          <FunnelBar label="Primer DM" value={stats.answered} total={stats.matchingComments} />
          <FunnelBar label="Pulsan el botón" value={stats.buttonTaps} total={stats.matchingComments} />
          <FunnelBar label="Reciben el recurso" value={stats.resourcesDelivered} total={stats.matchingComments} />
        </div>
      </section>
      )}
    </>
  );
}

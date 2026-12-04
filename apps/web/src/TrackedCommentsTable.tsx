import type { CommentDelivery, CommentPreview } from "@manzanita/shared";
import { isPrivateReplyWindowOpen } from "@manzanita/shared";
import type { PostWithAutomation } from "./apiClient.js";
import { CommentActions } from "./CommentActions.js";

interface TrackedCommentsTableProps {
  post: PostWithAutomation;
  previews: CommentPreview[];
  now: Date;
  onActivityChanged: () => void;
}

function ProgressChips({ delivery, reminderEnabled }: { delivery: CommentDelivery; reminderEnabled: boolean }) {
  const steps = [
    { done: delivery.firstDmSentAt, label: "💌 DM" },
    { done: delivery.publicReplySentAt, label: "💬 pública" },
    { done: delivery.buttonTappedAt, label: "👆 botón" },
    { done: delivery.resourceSentAt, label: "🎁 recurso" },
    ...(reminderEnabled || delivery.reminderSentAt ? [{ done: delivery.reminderSentAt, label: "⏰ recordatorio" }] : []),
  ];
  return (
    <span className="chips">
      {steps.map((step) => (
        <span key={step.label} className={step.done ? "chip done" : "chip"} title={step.done ? new Date(step.done).toLocaleString("es-ES") : "pendiente"}>
          {step.label}
        </span>
      ))}
    </span>
  );
}

function CommentRows({ rows, post, now, onActivityChanged, showProgress }: { rows: CommentPreview[]; post: PostWithAutomation; now: Date; onActivityChanged: () => void; showProgress: boolean }) {
  if (rows.length === 0) return <p className="muted">Nada por aquí 🎉</p>;
  return (
    <table className="responsive-table">
      <thead>
        <tr>
          <th>Usuario</th>
          <th>Comentario</th>
          <th>{showProgress ? "Progreso" : "Acciones"}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ comment }) => {
          const delivery = post.deliveries[comment.id] ?? {};
          return (
            <tr key={comment.id}>
              <td data-label="Usuario">@{comment.username}</td>
              <td data-label="Comentario">
                {comment.text}
                {delivery.manualReplies?.map((reply) => (
                  <small key={reply.sentAt} className="manual-reply">
                    ✍️ Respuesta manual ({reply.channel === "dm" ? "DM" : "pública"}, simulada): {reply.message}
                  </small>
                ))}
              </td>
              <td data-label={showProgress ? "Progreso" : "Acciones"}>
                {showProgress ? (
                  <ProgressChips delivery={delivery} reminderEnabled={post.automation.reminderEnabled} />
                ) : (
                  <CommentActions
                    mediaId={post.mediaId}
                    comment={comment}
                    canSendDm={isPrivateReplyWindowOpen(comment.timestamp, now)}
                    canLaunchAutomation={!delivery.firstDmSentAt}
                    onActivityChanged={onActivityChanged}
                  />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TrackedCommentsTable({ post, previews, now, onActivityChanged }: TrackedCommentsTableProps) {
  const hasFirstDm = (preview: CommentPreview) => Boolean(post.deliveries[preview.comment.id]?.firstDmSentAt);
  const pending = previews.filter((preview) => preview.matches && !hasFirstDm(preview));
  const answered = previews.filter((preview) => hasFirstDm(preview));
  const notMatching = previews.filter((preview) => !preview.matches && !hasFirstDm(preview));
  const shared = { post, now, onActivityChanged };

  return (
    <>
      <section>
        <h2>⏳ Coinciden pero aún sin responder ({pending.length})</h2>
        <p className="muted">Comentarios con la palabra clave que no recibieron el DM. Puedes lanzar la automatización o responder a mano.</p>
        <CommentRows rows={pending} showProgress={false} {...shared} />
      </section>
      <section>
        <h2>💬 No coinciden con la palabra clave ({notMatching.length})</h2>
        <p className="muted">Puedes contestarlos a mano o lanzarles la automatización igualmente, como si coincidieran.</p>
        <CommentRows rows={notMatching} showProgress={false} {...shared} />
      </section>
      <section>
        <h2>✅ Ya con respuesta ({answered.length})</h2>
        <CommentRows rows={answered} showProgress {...shared} />
      </section>
    </>
  );
}

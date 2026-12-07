import { previewComments, type Automation, type SampleComment } from "@manzanita/shared";
import { InstagramPrivateReply } from "./InstagramPrivateReply.js";
import type { InstagramCommentPreview } from "./apiClient.js";

const PREVIEW_COMMENT_LIMIT = 10;

interface CommentPreviewTableProps {
  automation: Automation;
  comments: SampleComment[];
  totalComments?: number;
  partial?: boolean;
  isDemo: boolean;
  accountId?: string;
  privateReplies?: InstagramCommentPreview["privateReplies"];
}

export function CommentPreviewTable({ automation, comments, totalComments = comments.length, partial, isDemo, accountId, privateReplies }: CommentPreviewTableProps) {
  const previews = previewComments(automation, comments);
  const matchCount = previews.filter((preview) => preview.matches).length;
  const visiblePreviews = previews.slice(0, PREVIEW_COMMENT_LIMIT);

  return (
    <section>
      <h2>{isDemo ? "Vista previa con comentarios de ejemplo 👀" : "Vista previa de comentarios"}</h2>
      <p className="muted">
        Total de comentarios: <strong>{totalComments}</strong> · Coinciden {partial ? "en los comentarios cargados" : "con la palabra clave"}: <strong>{matchCount}</strong>
      </p>
      {visiblePreviews.length < comments.length && <p className="muted">Mostrando {visiblePreviews.length} comentarios.</p>}
      <table className="responsive-table">
        <thead>
          <tr>
            <th>Usuario</th>
            <th>Comentario</th>
            <th>Resultado</th>
            <th>Respuesta pública</th>
            <th>Primer DM</th>
            {accountId && privateReplies && <th>DM privado</th>}
          </tr>
        </thead>
        <tbody>
          {visiblePreviews.map(({ comment, matches, publicReply, firstDm }) => (
            <tr key={comment.id} className={matches ? "matched" : undefined}>
              <td data-label="Usuario">{comment.username ? `@${comment.username}` : "—"}</td>
              <td data-label="Comentario">{comment.text}</td>
              <td data-label="Resultado">
                {matches ? <span className="badge match">✅ coincide</span> : <span className="badge ignored">ignorado</span>}
              </td>
              <td data-label="Respuesta pública">{publicReply ?? ""}</td>
              <td data-label="Primer DM">{firstDm ?? ""}</td>
              {accountId && privateReplies && (
                <td data-label="DM privado">
                  <InstagramPrivateReply accountId={accountId} mediaId={automation.mediaId} comment={comment}
                    initialMessage={firstDm ?? ""} savedStatus={privateReplies[comment.id]} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

import { previewComments, type Automation, type SampleComment } from "@manzanita/shared";

interface CommentPreviewTableProps {
  automation: Automation;
  comments: SampleComment[];
}

export function CommentPreviewTable({ automation, comments }: CommentPreviewTableProps) {
  const previews = previewComments(automation, comments);
  const matchCount = previews.filter((preview) => preview.matches).length;

  return (
    <section>
      <h2>Vista previa con comentarios de ejemplo 👀</h2>
      <p className="muted">
        {matchCount} de {comments.length} comentarios activarían el flujo.
      </p>
      <table className="responsive-table">
        <thead>
          <tr>
            <th>Usuario</th>
            <th>Comentario</th>
            <th>Resultado</th>
            <th>Respuesta pública</th>
            <th>Primer DM</th>
          </tr>
        </thead>
        <tbody>
          {previews.map(({ comment, matches, publicReply, firstDm }) => (
            <tr key={comment.id} className={matches ? "matched" : undefined}>
              <td data-label="Usuario">@{comment.username}</td>
              <td data-label="Comentario">{comment.text}</td>
              <td data-label="Resultado">
                {matches ? <span className="badge match">✅ coincide</span> : <span className="badge ignored">ignorado</span>}
              </td>
              <td data-label="Respuesta pública">{publicReply ?? ""}</td>
              <td data-label="Primer DM">{firstDm ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

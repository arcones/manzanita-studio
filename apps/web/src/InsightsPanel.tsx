import type { CommentInsights } from "@manzanita/shared";

export function InsightsPanel({ insights }: { insights: CommentInsights }) {
  const extraTextPercent = insights.totalComments === 0 ? 0 : Math.round((insights.commentsWithExtraText / insights.totalComments) * 100);
  const mostMentioned = insights.themes[0]?.commentCount ?? 1;

  return (
    <section>
      <h2>De qué hablan en los comentarios 🔍</h2>
      <p className="muted">
        {insights.commentsWithExtraText} de {insights.totalComments} comentarios ({extraTextPercent}%) cuentan algo más que la palabra clave. Los temas se detectan por palabras.
      </p>
      {insights.themes.length === 0 ? (
        <p className="muted">Todavía no hay temas destacados.</p>
      ) : (
        <ul className="themes">
          {insights.themes.map((theme) => (
            <li key={theme.id}>
              <details>
                <summary>
                  <span className="theme-label">
                    {theme.emoji} {theme.label}
                  </span>
                  <span className="theme-bar">
                    <span className="theme-bar-fill" style={{ width: `${Math.round((theme.commentCount / mostMentioned) * 100)}%` }} />
                  </span>
                  <span className="theme-count">{theme.commentCount}</span>
                </summary>
                <ul className="theme-examples">
                  {theme.examples.map((example) => (
                    <li key={`${example.username}-${example.text}`}>
                      <strong>@{example.username}:</strong> {example.text}
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

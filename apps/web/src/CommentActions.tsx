import { useState } from "react";
import { NAME_PLACEHOLDER, personalizeMessage, type SampleComment } from "@manzanita/shared";
import { simulateAutomation, simulateManualReply } from "./apiClient.js";

interface CommentActionsProps {
  mediaId: string;
  comment: SampleComment;
  canSendDm: boolean;
  canLaunchAutomation: boolean;
  onActivityChanged: () => void;
}

export function CommentActions({ mediaId, comment, canSendDm, canLaunchAutomation, onActivityChanged }: CommentActionsProps) {
  const [isManualFormOpen, setIsManualFormOpen] = useState(false);
  const [channel, setChannel] = useState<"dm" | "public">(canSendDm ? "dm" : "public");
  const [message, setMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();

  async function run(action: () => Promise<unknown>) {
    setIsBusy(true);
    setErrorMessage(undefined);
    try {
      await action();
      setMessage("");
      setIsManualFormOpen(false);
      onActivityChanged();
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="comment-actions">
      <div className="action-buttons">
        {canLaunchAutomation && (
          <button className="secondary" disabled={isBusy} onClick={() => run(() => simulateAutomation(mediaId, comment.id))}>
            {canSendDm ? "▶️ Lanzar automatización (simulado)" : "▶️ Solo respuesta pública (simulado)"}
          </button>
        )}
        <button className="secondary" disabled={isBusy} onClick={() => setIsManualFormOpen((isOpen) => !isOpen)}>
          ✍️ Responder manualmente
        </button>
      </div>
      {!canSendDm && <small className="muted">Más de 7 días: Instagram ya no permite DM, solo respuesta pública.</small>}
      {isManualFormOpen && (
        <div className="manual-form">
          <label>
            Canal
            <select value={channel} onChange={(event) => setChannel(event.target.value as "dm" | "public")}>
              <option value="dm" disabled={!canSendDm}>
                DM privado
              </option>
              <option value="public">Respuesta pública</option>
            </select>
          </label>
          <label>
            Mensaje
            <textarea value={message} onChange={(event) => setMessage(event.target.value)} />
            <small className="muted">Escribe {NAME_PLACEHOLDER} para mencionar a la persona.</small>
          </label>
          {message.trim() && <small className="manual-preview">Se vería así: {personalizeMessage(message, comment.username)}</small>}
          <button
            className="primary"
            disabled={isBusy || message.trim().length === 0}
            onClick={() => run(() => simulateManualReply(mediaId, comment.id, { channel, message }))}
          >
            Simular envío
          </button>
        </div>
      )}
      {errorMessage && <small className="error">{errorMessage}</small>}
    </div>
  );
}

import { useState } from "react";
import { isPrivateReplyWindowOpen, type SampleComment } from "@manzanita/shared";
import { sendInstagramPrivateReply } from "./apiClient.js";

interface InstagramPrivateReplyProps {
  accountId: string;
  mediaId: string;
  comment: SampleComment;
  initialMessage: string;
  savedStatus?: "sent" | "unconfirmed";
}

export function InstagramPrivateReply({ accountId, mediaId, comment, initialMessage, savedStatus }: InstagramPrivateReplyProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  if (sent || savedStatus === "sent") return <span role="status">DM enviado</span>;
  if (savedStatus === "unconfirmed") return <span>Envío sin confirmar. Revisa Instagram.</span>;
  if (!isPrivateReplyWindowOpen(comment.timestamp, new Date())) return <span>Plazo de 7 días vencido</span>;

  async function send() {
    const text = message.trim();
    const recipient = comment.username ? `@${comment.username}` : `quien comentó «${comment.text}»`;
    if (!window.confirm(`¿Enviar este DM real a ${recipient}?\n\n${text}`)) return;
    setSending(true);
    setError("");
    try {
      await sendInstagramPrivateReply(accountId, mediaId, comment.id, text);
      setSent(true);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSending(false);
    }
  }

  if (!isOpen) return (
    <button type="button" className="secondary" onClick={() => { setMessage(initialMessage); setIsOpen(true); }}>Redactar DM</button>
  );
  return (
    <div className="manual-form">
      <label>
        Mensaje privado
        <textarea value={message} maxLength={1000} disabled={sending} onChange={(event) => setMessage(event.target.value)} />
      </label>
      <button type="button" className="primary" disabled={sending || !message.trim()}
        onClick={() => void send()}>{sending ? "Enviando…" : "Enviar DM real"}</button>
      {error && <small role="alert" className="error">{error}</small>}
    </div>
  );
}

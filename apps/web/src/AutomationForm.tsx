import { NAME_PLACEHOLDER, REMINDER_DELAY_HOURS, type Automation } from "@manzanita/shared";
import { useLinkCheck, type LinkCheckState } from "./useLinkCheck.js";

const REMINDER_DELAY_HOURS_LABEL = `${REMINDER_DELAY_HOURS} horas`;

interface AutomationFormProps {
  automation: Automation;
  onChange: (automation: Automation) => void;
  onSave: () => void;
  hasUnsavedChanges: boolean;
}

const NAME_HINT = `Escribe ${NAME_PLACEHOLDER} para mencionar a la persona con su @usuario de Instagram.`;

function describeLinkState(state: LinkCheckState): { className: string; text: string } | undefined {
  if (state.kind === "checking") return { className: "muted", text: "Comprobando el enlace…" };
  if (state.kind === "accessible") return { className: "ok", text: `✔ ${state.message}` };
  if (state.kind === "inaccessible") return { className: "error", text: `✖ ${state.message}` };
  return undefined;
}

export function AutomationForm({ automation, onChange, onSave, hasUnsavedChanges }: AutomationFormProps) {
  const { state: linkState, recheck: recheckLink } = useLinkCheck(automation.resourceLink);
  const linkDescription = describeLinkState(linkState);
  const canActivate = linkState.kind === "accessible" || automation.enabled;
  const update = <Key extends keyof Automation>(key: Key, value: Automation[Key]) => onChange({ ...automation, [key]: value });

  return (
    <section>
      <h2>Automatización de este post ✨</h2>

      <fieldset>
        <legend>🌸 Palabra clave</legend>
        <label>
          Palabra que la gente comenta en el post
          <input value={automation.keyword} onChange={(event) => update("keyword", event.target.value)} />
          <small className="muted">Se aceptan erratas, plurales, tildes y la palabra partida por un espacio.</small>
        </label>
      </fieldset>

      <fieldset>
        <legend>💬 Respuesta pública al comentario</legend>
        <label>
          Variantes (una por línea; se elige una distinta por comentario)
          <textarea
            rows={6}
            value={automation.publicReplyVariants.join("\n")}
            onChange={(event) => update("publicReplyVariants", event.target.value.split("\n"))}
          />
          <small className="muted">{NAME_HINT}</small>
        </label>
      </fieldset>

      <fieldset>
        <legend>💌 1. Primer mensaje privado, con botón</legend>
        <p className="muted">Se envía por DM cuando alguien comenta la palabra clave. Mensaje y botón van juntos.</p>
        <label>
          Mensaje
          <textarea value={automation.firstDmText} onChange={(event) => update("firstDmText", event.target.value)} />
          <small className="muted">{NAME_HINT}</small>
        </label>
        <label>
          Texto del botón
          <input value={automation.firstDmButtonLabel} onChange={(event) => update("firstDmButtonLabel", event.target.value)} />
        </label>
      </fieldset>

      <fieldset>
        <legend>🎁 2. Al pulsar el botón: mensaje con el recurso</legend>
        <p className="muted">Se envía por DM solo cuando la persona pulsa el botón del primer mensaje. Mensaje y enlace van juntos.</p>
        <label>
          Mensaje
          <textarea value={automation.resourceDmText} onChange={(event) => update("resourceDmText", event.target.value)} />
          <small className="muted">{NAME_HINT}</small>
        </label>
        <label>
          Enlace al recurso
          <input value={automation.resourceLink} onChange={(event) => update("resourceLink", event.target.value)} />
          {linkDescription && <small className={linkDescription.className}>{linkDescription.text}</small>}
          {linkState.kind !== "empty" && linkState.kind !== "checking" && (
            <button type="button" className="secondary" onClick={recheckLink}>
              Comprobar de nuevo
            </button>
          )}
        </label>
      </fieldset>

      <fieldset>
        <legend>⏰ 3. Recordatorio (opcional)</legend>
        <label className="inline">
          <input type="checkbox" checked={automation.reminderEnabled} onChange={(event) => update("reminderEnabled", event.target.checked)} />
          Enviar un recordatorio si la persona no pulsa el botón
        </label>
        <p className="muted">
          Es otro mensaje privado (DM). Se envía {REMINDER_DELAY_HOURS_LABEL} después del primer mensaje, solo a quien no haya pulsado el botón.
        </p>
        {automation.reminderEnabled && (
          <label>
            Mensaje del recordatorio
            <textarea value={automation.reminderText} onChange={(event) => update("reminderText", event.target.value)} />
            <small className="muted">{NAME_HINT}</small>
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend>🍏 Estado</legend>
        <label className="inline">
          <input
            type="checkbox"
            checked={automation.enabled}
            disabled={!canActivate}
            onChange={(event) => update("enabled", event.target.checked)}
          />
          Automatización activada
        </label>
        {!canActivate && <p className="muted">Para activarla, el enlace al recurso tiene que ser accesible para cualquier persona.</p>}
        {automation.enabled && linkState.kind === "inaccessible" && (
          <p className="error">Atención: la automatización está activada pero el enlace ya no es accesible.</p>
        )}
        <label className="inline">
          <input type="checkbox" checked={automation.testMode} onChange={(event) => update("testMode", event.target.checked)} />
          Modo prueba (detecta y registra comentarios, pero no envía nada)
        </label>
      </fieldset>

      <button className="primary" onClick={onSave} disabled={!hasUnsavedChanges}>
        {hasUnsavedChanges ? "Guardar cambios" : "Guardado"}
      </button>
    </section>
  );
}

import { formatAutomationDm, NAME_PLACEHOLDER, type Automation } from "@manzanita/shared";
import { useLinkCheck, type LinkCheckState } from "./useLinkCheck.js";

interface AutomationFormProps {
  automation: Automation;
  onChange: (automation: Automation) => void;
  onSave: () => void;
  hasUnsavedChanges: boolean;
  savedAutomationIsActive: boolean;
  isSaving: boolean;
  liveWorkspace: boolean;
  activate?: () => void;
}

const NAME_HINT = `Escribe ${NAME_PLACEHOLDER} para mencionar a la persona con su @usuario de Instagram.`;

function describeLinkState(state: LinkCheckState): { className: string; text: string } | undefined {
  if (state.kind === "checking") return { className: "muted", text: "Comprobando el enlace…" };
  if (state.kind === "accessible") return { className: "ok", text: `✔ ${state.message}` };
  if (state.kind === "inaccessible") return { className: "error", text: `✖ ${state.message}` };
  return undefined;
}

export function AutomationForm({ automation, onChange, onSave, hasUnsavedChanges, savedAutomationIsActive, isSaving, liveWorkspace, activate }: AutomationFormProps) {
  const { state: linkState, recheck: recheckLink } = useLinkCheck(automation.resourceLink);
  const linkDescription = describeLinkState(linkState);
  const isActive = automation.enabled && !automation.testMode;
  const missingResourceLink = !automation.resourceLink.trim();
  const missingPublicReply = automation.publicRepliesEnabled && !automation.publicReplyVariants.some((variant) => variant.trim());
  const canActivate = savedAutomationIsActive || linkState.kind === "accessible";
  const dmPreview = liveWorkspace ? formatAutomationDm(automation, "usuario_ejemplo").trim() : "";
  const update = <Key extends keyof Automation>(key: Key, value: Automation[Key]) => onChange({ ...automation, [key]: value });
  const resourceLinkField = (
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
  );

  return (
    <section className={savedAutomationIsActive ? "configuration-read-only" : undefined}>
      <h2>Automatización de este post ✨</h2>

      <fieldset disabled={savedAutomationIsActive || isSaving}>
        <legend>🌸 Palabra clave</legend>
        <label>
          Palabra que la gente comenta en el post
          <input value={automation.keyword} onChange={(event) => update("keyword", event.target.value)} />
          <small className="muted">Se aceptan erratas, plurales, tildes y la palabra partida por un espacio.</small>
        </label>
      </fieldset>

      <fieldset disabled={savedAutomationIsActive || isSaving}>
        <legend>{liveWorkspace ? "💌 Mensaje privado con el recurso" : "💌 Primer mensaje privado, con botón"}</legend>
        {!liveWorkspace && <p className="muted">Se envía por DM cuando alguien comenta la palabra clave. Mensaje y botón van juntos.</p>}
        <label>
          Mensaje
          <textarea value={automation.firstDmText} onChange={(event) => update("firstDmText", event.target.value)} />
          <small className="muted">{NAME_HINT}</small>
        </label>
        {!liveWorkspace && <label>
          Texto del botón
          <input value={automation.firstDmButtonLabel} onChange={(event) => update("firstDmButtonLabel", event.target.value)} />
        </label>}
        {liveWorkspace && resourceLinkField}
        {dmPreview && (
          <figure className="dm-preview">
            <figcaption>Vista previa del DM</figcaption>
            <p>{dmPreview}</p>
          </figure>
        )}
      </fieldset>

      {!liveWorkspace && <fieldset disabled={savedAutomationIsActive || isSaving}>
        <legend>🎁 Al pulsar el botón: mensaje con el recurso</legend>
        <p className="muted">Se envía por DM solo cuando la persona pulsa el botón del primer mensaje. Mensaje y enlace van juntos.</p>
        <label>
          Mensaje
          <textarea value={automation.resourceDmText} onChange={(event) => update("resourceDmText", event.target.value)} />
          <small className="muted">{NAME_HINT}</small>
        </label>
        {resourceLinkField}
      </fieldset>}

      <fieldset disabled={savedAutomationIsActive || isSaving}>
        <legend>💬 Respuesta pública al comentario</legend>
        {liveWorkspace && (
          <label className="inline">
            <input type="checkbox" checked={Boolean(automation.publicRepliesEnabled)}
              onChange={(event) => update("publicRepliesEnabled", event.target.checked)} />
            Publicar una respuesta cuando se confirme el DM
          </label>
        )}
        {(!liveWorkspace || automation.publicRepliesEnabled) && (
          <label>
            Variantes de respuesta (una por línea)
            <textarea
              rows={6}
              value={automation.publicReplyVariants.join("\n")}
              onChange={(event) => update("publicReplyVariants", event.target.value.split("\n"))}
            />
            <small className="muted">{NAME_HINT}</small>
          </label>
        )}
      </fieldset>

      {!liveWorkspace && (
        <fieldset disabled={savedAutomationIsActive || isSaving}>
          <legend>🍏 Estado</legend>
          <label className="inline">
            <input
              type="radio"
              name="automation-mode"
              checked={!isActive}
              onChange={() => onChange({ ...automation, enabled: false, testMode: true })}
            />
            Modo prueba (detecta y registra comentarios, pero no envía nada)
          </label>
          <label className="inline">
            <input
              type="radio"
              name="automation-mode"
              checked={isActive}
              disabled={!canActivate}
              onChange={() => onChange({ ...automation, enabled: true, testMode: false })}
            />
            Automatización activada
          </label>
          {!canActivate && <p className="muted">Para activarla, el enlace al recurso tiene que ser accesible para cualquier persona.</p>}
          {savedAutomationIsActive && isActive && linkState.kind === "inaccessible" && (
            <p className="error">Atención: la automatización está activada pero el enlace ya no es accesible.</p>
          )}
        </fieldset>
      )}

      <button className="primary" onClick={onSave} disabled={savedAutomationIsActive || isSaving || !hasUnsavedChanges || (isActive && !canActivate)}>
        {hasUnsavedChanges ? "Guardar cambios" : "Guardado"}
      </button>
      {liveWorkspace && !savedAutomationIsActive && (
        <>
          <button type="button" className="primary" onClick={activate}
            aria-describedby={missingResourceLink ? "activation-resource-hint" : undefined}
            disabled={!activate || isSaving || !canActivate || missingResourceLink || missingPublicReply || !automation.keyword.trim() || !automation.firstDmText.trim()}>
            {automation.publicRepliesEnabled ? "Activar DM y respuesta pública" : "Activar DM automático"}
          </button>
          {missingResourceLink && <p id="activation-resource-hint" className="muted">Añade el enlace al recurso para activar el DM automático.</p>}
          {missingPublicReply && <p className="muted">Escribe al menos una variante de respuesta pública.</p>}
          {!activate && <p className="muted">El servidor todavía no tiene habilitado el envío de DMs.</p>}
        </>
      )}
    </section>
  );
}

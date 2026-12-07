export interface Automation {
  mediaId: string;
  keyword: string;
  firstDmText: string;
  firstDmButtonLabel: string;
  resourceDmText: string;
  resourceLink: string;
  publicReplyVariants: string[];
  publicRepliesEnabled?: boolean;
  enabled: boolean;
  testMode: boolean;
}


export const DEFAULT_PUBLIC_REPLY_VARIANTS = [
  "Lo tienes en tu bandeja de mensajes 🩶",
  "{nombre}, ya lo tienes en tus DM 💌",
  "Te lo he enviado por mensaje privado 📩",
  "Revisa tus mensajes, ahí lo tienes ✉️",
  "¡Listo, {nombre}! Mira en tu bandeja de mensajes 🤍",
];

export function createDefaultAutomation(mediaId: string): Automation {
  return {
    mediaId,
    keyword: "",
    firstDmText: "Hola {nombre}, gracias por interesarte! 🤗",
    firstDmButtonLabel: "Quiero recibirlo",
    resourceDmText: "Gracias por tu interés, aquí las tienes ❤️",
    resourceLink: "",
    publicReplyVariants: [...DEFAULT_PUBLIC_REPLY_VARIANTS],
    enabled: false,
    testMode: true,
  };
}

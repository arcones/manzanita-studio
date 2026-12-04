import type { CommentDelivery, PostStats, SampleComment } from "@manzanita/shared";

export interface SamplePost {
  mediaId: string;
  caption: string;
  timestamp: string;
  stats: PostStats;
  comments: SampleComment[];
  deliveries: Record<string, CommentDelivery>;
}

interface SampleCommentSpec {
  username: string;
  text: string;
  hoursAgo: number;
  delivery?: { tapAfterHours?: number; reminderSent?: boolean } | "none";
}

const HOUR_IN_MILLISECONDS = 3_600_000;
const startedAt = Date.now();
const isoHoursAfter = (isoTimestamp: string, hours: number) =>
  new Date(new Date(isoTimestamp).getTime() + hours * HOUR_IN_MILLISECONDS).toISOString();
const isoHoursAgo = (hours: number) => new Date(startedAt - hours * HOUR_IN_MILLISECONDS).toISOString();

function deliveryFor(commentTimestamp: string, delivery: NonNullable<SampleCommentSpec["delivery"]>): CommentDelivery {
  if (delivery === "none") return {};
  const tappedAt = delivery.tapAfterHours === undefined ? undefined : isoHoursAfter(commentTimestamp, delivery.tapAfterHours);
  return {
    firstDmSentAt: isoHoursAfter(commentTimestamp, 0.02),
    publicReplySentAt: isoHoursAfter(commentTimestamp, 0.04),
    buttonTappedAt: tappedAt,
    resourceSentAt: tappedAt && isoHoursAfter(tappedAt, 0.01),
    reminderSentAt: delivery.reminderSent ? isoHoursAfter(commentTimestamp, 24.02) : undefined,
    simulated: true,
  };
}

function buildPost(idPrefix: string, caption: string, hoursAgoPublished: number, stats: PostStats, specs: SampleCommentSpec[]): SamplePost {
  const comments: SampleComment[] = [];
  const deliveries: Record<string, CommentDelivery> = {};
  specs.forEach((spec, index) => {
    const timestamp = isoHoursAgo(spec.hoursAgo);
    const id = `${idPrefix}-comment-${index + 1}`;
    comments.push({ id, username: spec.username, text: spec.text, timestamp });
    if (spec.delivery) deliveries[id] = deliveryFor(timestamp, spec.delivery);
  });
  return { mediaId: `${idPrefix}-post`, caption, timestamp: isoHoursAgo(hoursAgoPublished), stats, comments, deliveries };
}

export const SAMPLE_POSTS: SamplePost[] = [
  buildPost(
    "sample-recipe",
    "Comenta RECETA y te envío mi recetario de meriendas fáciles 🍎",
    80,
    { reach: 18420, likes: 1234, saves: 689, shares: 212 },
    [
      { username: "ana_ruiz", text: "Receta", hoursAgo: 77, delivery: { tapAfterHours: 1 } },
      { username: "marcos.l", text: "recetas", hoursAgo: 75, delivery: { tapAfterHours: 3 } },
      { username: "lucia_m", text: "Recta", hoursAgo: 70, delivery: { reminderSent: true } },
      { username: "david.r", text: "Reserva", hoursAgo: 71 },
      { username: "eva_p", text: "Recetario", hoursAgo: 65 },
      { username: "paula.g", text: "Rezeta 🙏", hoursAgo: 60, delivery: { tapAfterHours: 30, reminderSent: true } },
      { username: "raul_t", text: "Recordar", hoursAgo: 55 },
      { username: "nerea_m", text: "Receeta", hoursAgo: 50, delivery: { reminderSent: true } },
      { username: "maria.v", text: "Me ha encantado el post, gracias por compartirlo", hoursAgo: 45 },
      { username: "irene.c", text: "Recetas!", hoursAgo: 40, delivery: { tapAfterHours: 2 } },
      { username: "pablo.m", text: "Yo la hice ayer con mi hijo y quedó genial", hoursAgo: 36 },
      { username: "noa_ps", text: "¿Cuánto cuesta el libro completo? ¿Lo vendéis en papel?", hoursAgo: 33 },
      { username: "carla_s", text: "Re ceta", hoursAgo: 30, delivery: "none" },
      { username: "beatriz_v", text: "¿Se puede hacer sin horno? Yo solo tengo microondas", hoursAgo: 28 },
      { username: "sofia_b", text: "Recetas porfa!!", hoursAgo: 26, delivery: { reminderSent: true } },
      { username: "tomas_dev", text: "Mi pareja y yo la probamos todos los domingos, gracias", hoursAgo: 22 },
      { username: "lola_mama", text: "Genial, ¿hay una versión para niños pequeños?", hoursAgo: 20 },
      { username: "sara.m", text: "Siempre tengo la misma duda: ¿cuánto tiempo se conserva?", hoursAgo: 17 },
      { username: "alba_g", text: "Receta, la hago cada semana con mi abuela", hoursAgo: 15, delivery: { tapAfterHours: 2 } },
      { username: "julia_k", text: "RECETA", hoursAgo: 12, delivery: { tapAfterHours: 0.5 } },
      { username: "dani_k", text: "Receta please, tengo un cumpleaños el sábado", hoursAgo: 10, delivery: {} },
      { username: "inma_c", text: "¿Tenéis la bibliografía o la información de cada ingrediente?", hoursAgo: 9 },
      { username: "vero_h", text: "¿Hacéis talleres o cursos? Me apunto", hoursAgo: 7 },
      { username: "raul_f", text: "receta", hoursAgo: 5, delivery: {} },
      { username: "cris_lu", text: "Me encanta tu forma de explicarlo, de verdad", hoursAgo: 4 },
      { username: "miguel_a", text: "Lo mejor que he leído hoy", hoursAgo: 3 },
      { username: "aitana_n", text: "Receta 💛", hoursAgo: 2, delivery: "none" },
    ],
  ),
  buildPost(
    "sample-plan",
    "Comenta PLAN y te paso mi plan semanal de compras 🛒",
    270,
    { reach: 6120, likes: 402, saves: 255, shares: 48 },
    [
      { username: "clara_o", text: "Plan", hoursAgo: 260, delivery: { tapAfterHours: 4 } },
      { username: "ines.f", text: "plan", hoursAgo: 250, delivery: { reminderSent: true } },
      { username: "jorge_a", text: "Qué buena idea", hoursAgo: 240 },
      { username: "rosa_n", text: "Plam", hoursAgo: 215, delivery: "none" },
    ],
  ),
];

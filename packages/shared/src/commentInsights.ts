import type { Automation } from "./automation.js";
import type { SampleComment } from "./commentPreview.js";
import { matchesKeyword } from "./keywordMatcher.js";
import { normalizeText } from "./normalizeText.js";

interface ThemeDefinition {
  id: string;
  emoji: string;
  label: string;
  wordStarts?: string[];
  exactWords?: string[];
  matchesQuestionMarks?: boolean;
}

export interface CommentTheme {
  id: string;
  emoji: string;
  label: string;
  commentCount: number;
  examples: Array<{ username: string; text: string }>;
}

export interface CommentInsights {
  totalComments: number;
  commentsWithExtraText: number;
  commentsOnlyKeywordOrShort: number;
  themes: CommentTheme[];
}

const MAXIMUM_EXAMPLES_PER_THEME = 2;
const MINIMUM_EXTRA_WORDS_TO_COUNT_AS_EXTRA_TEXT = 3;

const THEME_DEFINITIONS: ThemeDefinition[] = [
  { id: "gratitude", emoji: "🥰", label: "Agradecimiento y cariño", wordStarts: ["gracias", "encant", "genial", "increibl", "maravill", "bonit", "mejor"] },
  { id: "questions", emoji: "❓", label: "Hacen preguntas", matchesQuestionMarks: true },
  { id: "personal-experience", emoji: "🙋", label: "Cuentan su experiencia", exactWords: ["yo", "mi", "mis", "soy", "tengo"], wordStarts: ["hice", "hago", "probam", "llevo", "siempre"] },
  { id: "pricing", emoji: "🛍️", label: "Precio y dónde comprar", wordStarts: ["preci", "cuest", "comprar", "vend", "venta", "envio", "tienda", "descuent", "cupon"] },
  { id: "more-content", emoji: "🎓", label: "Piden más contenido o recursos", wordStarts: ["taller", "curso", "libro", "ebook", "guia", "plantilla", "version", "video", "pdf"] },
  { id: "sources", emoji: "📚", label: "Piden información o fuentes", wordStarts: ["fuent", "bibliograf", "referenc", "cientific", "evidenc", "informacion", "estudios"] },
];

function wordsOf(text: string): string[] {
  return normalizeText(text).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 0);
}

function mentionsTheme(comment: SampleComment, theme: ThemeDefinition): boolean {
  if (theme.matchesQuestionMarks && /[¿?]/.test(comment.text)) return true;
  return wordsOf(comment.text).some(
    (word) =>
      theme.exactWords?.includes(word) || theme.wordStarts?.some((wordStart) => word.startsWith(wordStart)),
  );
}

function hasExtraText(comment: SampleComment, keyword: string): boolean {
  const keywordWordCount = keyword.trim() && matchesKeyword(comment.text, { keyword }) ? 1 : 0;
  return wordsOf(comment.text).length - keywordWordCount >= MINIMUM_EXTRA_WORDS_TO_COUNT_AS_EXTRA_TEXT;
}

export function analyzeComments(automation: Automation, comments: SampleComment[]): CommentInsights {
  const commentsWithExtraText = comments.filter((comment) => hasExtraText(comment, automation.keyword)).length;
  const themes = THEME_DEFINITIONS.map((theme): CommentTheme => {
    const mentioning = comments.filter((comment) => mentionsTheme(comment, theme));
    return {
      id: theme.id,
      emoji: theme.emoji,
      label: theme.label,
      commentCount: mentioning.length,
      examples: mentioning.slice(0, MAXIMUM_EXAMPLES_PER_THEME).map(({ username, text }) => ({ username, text })),
    };
  })
    .filter((theme) => theme.commentCount > 0)
    .sort((first, second) => second.commentCount - first.commentCount);

  return {
    totalComments: comments.length,
    commentsWithExtraText,
    commentsOnlyKeywordOrShort: comments.length - commentsWithExtraText,
    themes,
  };
}

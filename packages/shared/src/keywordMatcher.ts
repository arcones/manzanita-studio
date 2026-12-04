import { levenshteinDistance } from "./levenshteinDistance.js";
import { normalizeText } from "./normalizeText.js";

export interface KeywordMatcherSettings {
  keyword: string;
  maximumEditDistance?: number;
  minimumKeywordLengthForFuzzyMatch?: number;
}

const DEFAULT_MAXIMUM_EDIT_DISTANCE = 2;
const DEFAULT_MINIMUM_KEYWORD_LENGTH_FOR_FUZZY_MATCH = 4;

function splitIntoWords(normalizedText: string): string[] {
  return normalizedText.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 0);
}

function wordsAndJoinedNeighbours(words: string[]): string[] {
  const joinedNeighbours = words.slice(1).map((word, index) => `${words[index]}${word}`);
  return [...words, ...joinedNeighbours];
}

export function matchesKeyword(commentText: string, settings: KeywordMatcherSettings): boolean {
  const maximumEditDistance = settings.maximumEditDistance ?? DEFAULT_MAXIMUM_EDIT_DISTANCE;
  const minimumKeywordLength =
    settings.minimumKeywordLengthForFuzzyMatch ?? DEFAULT_MINIMUM_KEYWORD_LENGTH_FOR_FUZZY_MATCH;
  const keyword = normalizeText(settings.keyword);
  const isFuzzyMatchAllowed = keyword.length >= minimumKeywordLength;

  return wordsAndJoinedNeighbours(splitIntoWords(normalizeText(commentText))).some((candidate) => {
    if (candidate === keyword) return true;
    return isFuzzyMatchAllowed && levenshteinDistance(candidate, keyword) <= maximumEditDistance;
  });
}

export function levenshteinDistance(first: string, second: string): number {
  let previousRow = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let firstIndex = 1; firstIndex <= first.length; firstIndex++) {
    const currentRow = [firstIndex];
    for (let secondIndex = 1; secondIndex <= second.length; secondIndex++) {
      const substitutionCost = first[firstIndex - 1] === second[secondIndex - 1] ? 0 : 1;
      currentRow[secondIndex] = Math.min(
        (previousRow[secondIndex] ?? 0) + 1,
        (currentRow[secondIndex - 1] ?? 0) + 1,
        (previousRow[secondIndex - 1] ?? 0) + substitutionCost,
      );
    }
    previousRow = currentRow;
  }
  return previousRow[second.length] ?? 0;
}

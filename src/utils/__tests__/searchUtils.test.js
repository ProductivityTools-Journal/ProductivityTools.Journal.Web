import {
  normalizeForSearch,
  tokenizeSearchQuery,
  findMatchRanges,
  buildHighlightedSegments,
  buildSnippetAndMatchCount,
} from "../searchUtils";

describe("searchUtils", () => {
  test("normalizes Polish characters 1-to-1 preserving string length", () => {
    const input = "Żółć mają ąęćłńóśźż ŁÓDŹ";
    const normalized = normalizeForSearch(input);
    expect(normalized.length).toBe(input.length);
    expect(normalized).toBe("zolc maja aeclnoszz lodz");
  });

  test("finds case- and diacritic-insensitive match ranges for multiple tokens", () => {
    const text = "Oni mają żółwia w szkole";
    const ranges = findMatchRanges(text, "zolw maja");
    expect(ranges.map(([s, e]) => text.slice(s, e))).toEqual(["mają", "żółw"]);
  });

  test("splits text into highlighted and plain segments", () => {
    const segs = buildHighlightedSegments("Kupić żółwia jutro", "zolw");
    expect(segs).toEqual([
      { text: "Kupić ", highlighted: false },
      { text: "żółw", highlighted: true },
      { text: "ia jutro", highlighted: false },
    ]);
  });

  test("builds snippet around matching token with match count", () => {
    const longPrefix = "a".repeat(200) + " ";
    const body = `${longPrefix}Ważna faktura za prąd do zapłaty ${"b".repeat(200)}`;
    const { snippet, matchCount } = buildSnippetAndMatchCount(
      `Tytuł\n${body}`,
      body,
      "Page",
      tokenizeSearchQuery("faktura prad")
    );
    expect(matchCount).toBe(2);
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet).toContain("faktura za prąd");
  });
});

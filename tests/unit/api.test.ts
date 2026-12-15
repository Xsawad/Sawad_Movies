import { describe, expect, it } from "vitest";
import { buildUrl, parseMediaPost, parsePostsResponse } from "../../lib/api-client";

describe("API layer", () => {
  it("builds proper query params, skipping empties", () => {
    expect(buildUrl("hackers-iq/api/posts", { page: 1, type: "movie", search: undefined, category: "" })).toBe("/api/cinema/hackers-iq/api/posts?page=1&type=movie");
  });

  it("normalizes verified backend post shapes; rejects junk", () => {
    const p = parseMediaPost({ id: 233345, realid: "233345", title: "X", thumbnail: "", year: "", is_series: false, series_slug: "", season_slug: "", story: "", meta: { number: "1" } });
    expect(p?.id).toBe("233345");
    expect(p?.realid).toBe("233345");
    expect(p?.meta.number).toBe("1");
    expect(parseMediaPost({ nope: true })).toBeNull();
  });

  it("parses pagination + filters invalid entries", () => {
    const r = parsePostsResponse({ posts: [{ id: 1, realid: "1", title: "A", thumbnail: "", year: "", is_series: false, series_slug: "", season_slug: "", story: "", meta: {} }, null, { junk: 1 }], total: 1, total_pages: 1, page: 1 });
    expect(r?.posts).toHaveLength(1);
    expect(r?.total_pages).toBe(1);
  });
});

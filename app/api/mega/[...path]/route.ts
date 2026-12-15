import { NextRequest, NextResponse } from "next/server";

/* وسيط داخلي لمكتبات إضافية: TVMaze + AniList (بلا مفاتيح). */

const TVMAZE = "https://api.tvmaze.com";
const ANILIST = "https://graphql.anilist.co";

function json(data: unknown, status = 200) {
  return NextResponse.json({ ok: status < 400, data }, { status, headers: { "Cache-Control": "no-store" } });
}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers as Record<string, string>) },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`upstream_${res.status}`);
  return res.json();
}

async function anilist(query: string) {
  return getJson(ANILIST, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
}

const ANI_FIELDS =
  "id title { romaji english native } coverImage { extraLarge large } bannerImage averageScore description(asHtml: false) genres seasonYear episodes format status trailer { id site }";

export async function GET(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const joined = (path ?? []).join("/");
  const params = request.nextUrl.searchParams;

  try {
    if (joined === "tvmaze/shows") {
      const page = Math.max(0, Math.min(250, Number(params.get("page") ?? 0) || 0));
      return json(await getJson(`${TVMAZE}/shows?page=${page}`));
    }

    if (joined === "tvmaze/show") {
      const id = Number(params.get("id") ?? 0);
      if (!id) return json(null, 200);
      return json(await getJson(`${TVMAZE}/shows/${id}`));
    }

    if (joined === "tvmaze/search") {
      const term = (params.get("q") ?? "").slice(0, 80);
      if (!term) return json([], 200);
      return json(await getJson(`${TVMAZE}/search/shows?q=${encodeURIComponent(term)}`));
    }

    if (joined === "anilist/id") {
      const id = Number(params.get("id") ?? 0);
      if (!id) return json(null, 200);
      const data = (await anilist(`{ Media(id: ${id}, type: ANIME) { ${ANI_FIELDS} } }`)) as { data?: { Media?: unknown } };
      return json(data?.data?.Media ?? null);
    }

    if (joined === "anilist") {
      const raw = params.get("q") ?? "";
      if (!raw || raw.length > 4000) return json(null, 200);
      const payload = JSON.parse(raw) as { query?: string };
      if (!payload?.query) return json(null, 200);
      return json(await anilist(payload.query));
    }

    return NextResponse.json({ ok: false, error: "not_allowed" }, { status: 404 });
  } catch (error) {
    const timeout = error instanceof Error && /timeout|abort/i.test(error.name + error.message);
    return NextResponse.json({ ok: false, error: timeout ? "timeout" : "upstream" }, { status: timeout ? 504 : 502 });
  }
}

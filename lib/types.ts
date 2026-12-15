/* Types for the verified CinemaTime backend contract (hackers-iq service). */

export type MediaType = "all" | "movie" | "series";

export interface MediaMeta {
  imdbRating?: string;
  story?: string;
  number?: string;
  trailer?: string;
  download_links_list?: string;
  duration?: string;
  [key: string]: unknown;
}

export interface MediaPost {
  id: string;
  realid: string;
  title: string;
  thumbnail: string;
  year: string;
  is_series: boolean;
  series_slug: string;
  season_slug: string;
  story: string;
  meta: MediaMeta;
  /** Present on episodes returned by /api/all-seasons-episodes. */
  season_label?: string;
}

export interface PostsResponse {
  posts: MediaPost[];
  total: number;
  total_pages: number;
  page: number;
}

export interface PostsQuery {
  page?: number;
  type?: MediaType;
  category?: string;
  search?: string;
}

export interface Category {
  name: string;
  slug: string;
}

export interface Season {
  slug: string;
  name: string;
  parent?: string;
  season_slug?: string;
  title?: string;
}

export interface SeriesDetail {
  post: MediaPost | null;
  seasons: Season[];
}

export interface Episode extends MediaPost {
  season_label?: string;
}

export interface StreamInfo {
  url: string;
  is_premium: boolean;
  free_player_type: string;
  user_agent: string;
}

export interface ApiErrorShape { error?: string; code?: number; }

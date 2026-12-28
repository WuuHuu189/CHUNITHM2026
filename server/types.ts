import type { SongCatalog } from "../shared/report";

export interface RawApiEnvelope<T> {
  success?: boolean;
  code?: number;
  message?: string;
  data?: T;
}

export type RawSongCatalog = SongCatalog;

export interface RawPlayer {
  name?: unknown;
  level?: unknown;
  rating?: unknown;
  rating_possession?: unknown;
  friend_code?: unknown;
  class_emblem?: { base?: unknown; medal?: unknown } | null;
  reborn_count?: unknown;
  over_power?: unknown;
  over_power_progress?: unknown;
  total_play_count?: unknown;
  total_currency?: unknown;
  trophy?: { id?: unknown; name?: unknown; color?: unknown; description?: unknown } | null;
  character?: { id?: unknown } | null;
  upload_time?: unknown;
}

export interface RawSongDifficulty {
  difficulty?: unknown;
  level?: unknown;
  level_value?: unknown;
  note_designer?: unknown;
  version?: unknown;
  origin_id?: unknown;
  kanji?: unknown;
  star?: unknown;
}

export interface RawSong {
  id?: unknown;
  title?: unknown;
  artist?: unknown;
  genre?: unknown;
  bpm?: unknown;
  version?: unknown;
  release_date?: unknown;
  difficulties?: RawSongDifficulty[];
}

export interface RawScore {
  id?: unknown;
  song_name?: unknown;
  level?: unknown;
  level_index?: unknown;
  score?: unknown;
  rating?: unknown;
  over_power?: unknown;
  clear?: unknown;
  full_combo?: unknown;
  full_chain?: unknown;
  rank?: unknown;
  play_time?: unknown;
  upload_time?: unknown;
  last_played_time?: unknown;
}

export interface RawBests {
  bests?: RawScore[];
  selections?: RawScore[];
  new_bests?: RawScore[];
  recents?: RawScore[];
}

export interface RawRatingTrend {
  rating?: unknown;
  bests_rating?: unknown;
  selections_rating?: unknown;
  recents_rating?: unknown;
  new_bests_rating?: unknown;
  date?: unknown;
}

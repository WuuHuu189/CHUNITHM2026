import type {
  ClearType,
  FullChainType,
  FullComboType,
  HeatmapDay,
  PlayerProfile,
  RatingPoint,
  ScoreRecord,
  ViewerProfile,
  SongCatalog,
  SongDifficultyInfo,
  SongInfo,
} from "../../shared/report";
import type {
  RawPlayer,
  RawRatingTrend,
  RawScore,
  RawSong,
  RawSongCatalog,
  RawSongDifficulty,
} from "../types";
import { toZonedDateKey } from "../utils/time";

export type SongIndex = Map<number, SongInfo>;

export function normalizeCatalog(raw: unknown): SongCatalog {
  const record = asRecord(raw) ?? {};
  const songs = Array.isArray(record.songs)
    ? record.songs.map((item) => normalizeSong(item as RawSong)).filter((song) => song.id > 0)
    : [];
  const genres = Array.isArray(record.genres)
    ? record.genres
        .map((item) => {
          const genre = asRecord(item);
          return {
            id: numberValue(genre?.id) ?? 0,
            genre: stringValue(genre?.genre) ?? "未分类",
          };
        })
        .filter((item) => item.genre)
    : [];
  const versions = Array.isArray(record.versions)
    ? record.versions
        .map((item) => {
          const version = asRecord(item);
          return {
            id: numberValue(version?.id) ?? 0,
            title: stringValue(version?.title) ?? "未知版本",
            version: numberValue(version?.version) ?? 0,
          };
        })
        .filter((item) => item.version > 0)
    : [];
  return { songs, genres, versions };
}

function normalizeSong(raw: RawSong): SongInfo {
  const record = asRecord(raw) ?? {};
  return {
    id: numberValue(record.id) ?? 0,
    title: stringValue(record.title) ?? `曲目 #${String(record.id ?? "")}`,
    artist: stringValue(record.artist) ?? "未知艺术家",
    genre: stringValue(record.genre) ?? "未分类",
    bpm: numberValue(record.bpm) ?? 0,
    version: numberValue(record.version) ?? 0,
    releaseDate: stringValue(record.release_date),
    difficulties: Array.isArray(record.difficulties)
      ? record.difficulties.map((item) => normalizeDifficulty(item as RawSongDifficulty))
      : [],
  };
}

function normalizeDifficulty(raw: RawSongDifficulty): SongDifficultyInfo {
  const record = asRecord(raw) ?? {};
  return {
    difficulty: numberValue(record.difficulty) ?? 0,
    level: stringValue(record.level) ?? "?",
    levelValue: numberValue(record.level_value) ?? 0,
    noteDesigner: stringValue(record.note_designer),
    originId: numberValue(record.origin_id),
    kanji: stringValue(record.kanji),
    star: numberValue(record.star),
  };
}

export function buildSongIndex(catalog: SongCatalog): SongIndex {
  return new Map(catalog.songs.map((song) => [song.id, song]));
}

export function normalizePlayer(raw: unknown): PlayerProfile {
  const record = (asRecord(raw) ?? {}) as RawPlayer;
  const emblem = asRecord(record.class_emblem);
  const trophy = asRecord(record.trophy);
  const character = asRecord(record.character);
  const level = numberValue(record.level) ?? 0;
  const rebornCount = numberValue(record.reborn_count) ?? 0;
  return {
    name: stringValue(record.name) ?? "未命名玩家",
    level,
    rating: numberValue(record.rating) ?? 0,
    ratingPossession: stringValue(record.rating_possession) ?? "normal",
    friendCode: record.friend_code === undefined ? null : String(record.friend_code),
    classEmblem: {
      base: numberValue(emblem?.base) ?? 0,
      medal: numberValue(emblem?.medal) ?? 0,
    },
    rebornCount,
    overPower: numberValue(record.over_power) ?? 0,
    overPowerProgress: numberValue(record.over_power_progress) ?? 0,
    totalPlayCount: numberValue(record.total_play_count),
    totalCurrency: numberValue(record.total_currency),
    trophyId: numberValue(trophy?.id),
    trophy: {
      id: numberValue(trophy?.id),
      name: stringValue(trophy?.name),
      color: stringValue(trophy?.color),
    },
    characterId: numberValue(character?.id),
    uploadedAt: normalizeIso(record.upload_time),
    totalLevel: level + rebornCount * 100,
    previousYearLevel: rebornCount > 0 ? 99 + (rebornCount - 1) * 100 : null,
  };
}

export function normalizeViewerProfile(
  userProfileRaw: unknown,
  userInfoRaw: unknown,
  source: ViewerProfile["source"],
): ViewerProfile {
  const profile = asRecord(unwrapData(userProfileRaw));
  const info = asRecord(userInfoRaw);
  const merged = { ...(info ?? {}), ...(profile ?? {}) };
  const lxnsUserId =
    stringValue(merged.id) ??
    stringValue(merged.user_id) ??
    stringValue(merged.sub) ??
    null;
  const username =
    stringValue(merged.username) ??
    stringValue(merged.preferred_username) ??
    stringValue(merged.name) ??
    null;
  const displayName =
    stringValue(merged.display_name) ??
    stringValue(merged.nickname) ??
    stringValue(merged.name) ??
    stringValue(merged.preferred_username) ??
    null;
  const avatarUrl =
    stringValue(merged.avatar_url) ??
    stringValue(merged.avatar) ??
    stringValue(merged.picture) ??
    null;
  return {
    source: profile || info ? source : "unavailable",
    lxnsUserId,
    username,
    displayName,
    avatarUrl,
  };
}

export interface NormalizeScoreOptions {
  simplified?: boolean;
  timezone: string;
  coverBaseUrl?: string;
}

export function normalizeScore(
  raw: unknown,
  songIndex: SongIndex,
  options: NormalizeScoreOptions,
): ScoreRecord | null {
  const record = (asRecord(raw) ?? {}) as RawScore;
  const songId = numberValue(record.id);
  const levelIndex = numberValue(record.level_index);
  if (songId === null || levelIndex === null) return null;

  const song = songIndex.get(songId);
  const difficulty = song?.difficulties.find((item) => item.difficulty === levelIndex);
  const level = stringValue(record.level) ?? difficulty?.level ?? "?";
  const playTimeRaw = normalizeIso(record.play_time);
  const uploadTime = normalizeIso(record.upload_time);
  const lastPlayedTimeRaw = normalizeIso(record.last_played_time);
  const playTime = options.simplified ? null : playTimeRaw;
  const lastPlayedTime = options.simplified ? null : lastPlayedTimeRaw;
  const lastPlayedTimeSimplified = options.simplified ? lastPlayedTimeRaw : null;
  const coverSongId = levelIndex === 5 ? (difficulty?.originId ?? songId) : songId;
  const score = numberValue(record.score);

  return {
    key: `${songId}:${levelIndex}`,
    songId,
    coverSongId,
    coverUrl: `/api/assets/jacket/${coverSongId}`,
    title: stringValue(record.song_name) ?? song?.title ?? `曲目 #${songId}`,
    artist: song?.artist ?? "未知艺术家",
    genre: song?.genre ?? "未分类",
    bpm: song?.bpm || null,
    version: song?.version ?? null,
    level,
    levelIndex,
    levelValue: difficulty?.levelValue ?? parseLevelValue(level),
    noteDesigner: difficulty?.noteDesigner ?? null,
    score,
    rating: numberValue(record.rating),
    overPower: numberValue(record.over_power),
    clear: normalizeClear(record.clear),
    fullCombo: normalizeFullCombo(record.full_combo),
    fullChain: normalizeFullChain(record.full_chain),
    rank: normalizeRank(record.rank, score),
    playTime,
    uploadTime,
    lastPlayedTime,
    lastPlayedTimeSimplified,
    playDate: toZonedDateKey(playTime, options.timezone),
    uploadDate: toZonedDateKey(uploadTime, options.timezone),
    lastPlayedDate: toZonedDateKey(
      lastPlayedTime ?? lastPlayedTimeSimplified,
      options.timezone,
    ),
  };
}

export function normalizeScores(
  raw: unknown,
  songIndex: SongIndex,
  options: NormalizeScoreOptions,
): ScoreRecord[] {
  const list = extractArray(raw);
  return list
    .map((item) => normalizeScore(item, songIndex, options))
    .filter((score): score is ScoreRecord => score !== null);
}

/**
 * Merges a richer record with a sparse one. Existing non-null values win; a
 * sparse endpoint can still enrich last-played timestamps and missing score/rating.
 */
export function mergeScoreRecords(primary: ScoreRecord, secondary: ScoreRecord): ScoreRecord {
  const lastPlayedTime = primary.lastPlayedTime ?? secondary.lastPlayedTime;
  const lastPlayedTimeSimplified =
    primary.lastPlayedTimeSimplified ??
    secondary.lastPlayedTimeSimplified ??
    (primary.lastPlayedTime === null ? null : secondary.lastPlayedTimeSimplified);
  const uploadTime = primary.uploadTime ?? secondary.uploadTime;
  return {
    ...primary,
    coverSongId: primary.coverSongId || secondary.coverSongId,
    coverUrl: primary.coverUrl || secondary.coverUrl,
    title: primary.title.startsWith("曲目 #") ? secondary.title : primary.title,
    artist: primary.artist === "未知艺术家" ? secondary.artist : primary.artist,
    genre: primary.genre === "未分类" ? secondary.genre : primary.genre,
    bpm: primary.bpm ?? secondary.bpm,
    version: primary.version ?? secondary.version,
    levelValue: primary.levelValue ?? secondary.levelValue,
    noteDesigner: primary.noteDesigner ?? secondary.noteDesigner,
    score: primary.score ?? secondary.score,
    rating: primary.rating ?? secondary.rating,
    overPower: primary.overPower ?? secondary.overPower,
    clear: primary.clear === "unknown" ? secondary.clear : primary.clear,
    fullCombo: primary.fullCombo ?? secondary.fullCombo,
    fullChain: primary.fullChain ?? secondary.fullChain,
    rank: primary.rank ?? secondary.rank,
    playTime: primary.playTime ?? secondary.playTime,
    uploadTime,
    lastPlayedTime,
    lastPlayedTimeSimplified,
    playDate: primary.playDate ?? secondary.playDate,
    uploadDate: primary.uploadDate ?? secondary.uploadDate,
    lastPlayedDate:
      primary.lastPlayedDate ??
      secondary.lastPlayedDate ??
      toZonedDateKey(lastPlayedTime ?? lastPlayedTimeSimplified, "Asia/Shanghai"),
  };
}

export function mergeScoreLists(...lists: ScoreRecord[][]): ScoreRecord[] {
  const merged = new Map<string, ScoreRecord>();
  for (const list of lists) {
    for (const score of list) {
      const existing = merged.get(score.key);
      if (!existing) {
        merged.set(score.key, score);
        continue;
      }
      // Prefer the record carrying a numeric score/rating, then the newer timestamp.
      const primary =
        score.score !== null && existing.score === null ? score : existing;
      const secondary = primary === score ? existing : score;
      merged.set(score.key, mergeScoreRecords(primary, secondary));
    }
  }
  return [...merged.values()];
}

export function normalizeTrend(raw: unknown, version: number): RatingPoint[] {
  const rows = extractArray(raw);
  const points: RatingPoint[] = [];
  for (const rawRow of rows) {
    const row = (asRecord(rawRow) ?? {}) as RawRatingTrend;
    const date = stringValue(row.date);
    const rating = numberValue(row.rating);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || rating === null) continue;
    points.push({
      date,
      rating,
      bestsRating: numberValue(row.bests_rating),
      selectionsRating: numberValue(row.selections_rating),
      recentsRating: numberValue(row.recents_rating),
      newBestsRating: numberValue(row.new_bests_rating),
      version,
    });
  }
  return points;
}

export function mergeTrendPoints(...lists: RatingPoint[][]): RatingPoint[] {
  const byDate = new Map<string, RatingPoint>();
  for (const list of lists) {
    for (const point of list) {
      const existing = byDate.get(point.date);
      if (!existing || point.version >= existing.version) byDate.set(point.date, point);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function normalizeHeatmap(raw: unknown): HeatmapDay[] {
  const record = asRecord(raw);
  const source = record?.data && typeof record.data === "object" ? asRecord(record.data) : record;
  if (!source) return [];
  const days: HeatmapDay[] = [];
  for (const [date, rawCount] of Object.entries(source)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const count = numberValue(rawCount);
    if (count === null) continue;
    days.push({ date, count: Math.max(0, Math.round(count)) });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

export function unwrapData(raw: unknown): unknown {
  const record = asRecord(raw);
  if (record && record.success === true && "data" in record) return record.data;
  return raw;
}

export function extractArray(raw: unknown): unknown[] {
  const unwrapped = unwrapData(raw);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export function parseLevelValue(level: string | null | undefined): number | null {
  if (!level) return null;
  const match = level.trim().match(/^(\d+(?:\.\d+)?)(\+)?$/);
  if (!match) return null;
  const base = Number(match[1]);
  return Number.isFinite(base) ? base + (match[2] ? 0.5 : 0) : null;
}

function normalizeClear(raw: unknown): ClearType {
  const value = stringValue(raw)?.toLowerCase();
  if (
    value === "catastrophy" ||
    value === "absolute" ||
    value === "brave" ||
    value === "hard" ||
    value === "clear" ||
    value === "failed"
  ) {
    return value;
  }
  return "unknown";
}

function normalizeFullCombo(raw: unknown): FullComboType {
  const value = stringValue(raw)?.toLowerCase();
  if (value === "alljusticecritical" || value === "alljustice" || value === "fullcombo") {
    return value;
  }
  return null;
}

function normalizeFullChain(raw: unknown): FullChainType {
  const value = stringValue(raw)?.toLowerCase();
  return value === "fullchain" || value === "fullchain2" ? value : null;
}

function normalizeRank(raw: unknown, score: number | null): string | null {
  const value = stringValue(raw)?.toLowerCase();
  const mapping: Record<string, string> = {
    sssp: "SSS+",
    sss: "SSS",
    ssp: "SS+",
    ss: "SS",
    sp: "S+",
    s: "S",
    aaa: "AAA",
    aa: "AA",
    a: "A",
    bbb: "BBB",
    bb: "BB",
    b: "B",
    c: "C",
    d: "D",
  };
  if (value && mapping[value]) return mapping[value];
  if (score === null) return null;
  if (score >= 1_010_000) return "SSS+";
  if (score >= 1_009_000) return "SSS";
  if (score >= 1_005_000) return "SS+";
  if (score >= 1_000_000) return "SS";
  if (score >= 995_000) return "S+";
  if (score >= 990_000) return "S";
  if (score >= 980_000) return "AAA";
  if (score >= 970_000) return "AA";
  if (score >= 950_000) return "A";
  if (score >= 900_000) return "BBB";
  if (score >= 800_000) return "BB";
  if (score >= 700_000) return "B";
  if (score >= 500_000) return "C";
  return "D";
}

function normalizeIso(raw: unknown): string | null {
  const value = stringValue(raw);
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

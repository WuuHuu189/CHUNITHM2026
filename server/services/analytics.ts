import {
  DIFFICULTY_NAMES,
  type AnnualTrackStat,
  type AnnualRatingSummary,
  type AnnualSummary,
  type BpmStat,
  type DifficultyStat,
  type EpithetBadge,
  type EpithetSummary,
  type GenreStat,
  type HabitSummary,
  type HeatmapDay,
  type Highlights,
  type HistoryCoverage,
  type LevelBucketStat,
  type MilestoneRecord,
  type MonthlyActivity,
  type RatingBucketStat,
  type RankStat,
  type RawReportInput,
  type RecentTrack,
  type ReportData,
  type ScoreImprovement,
  type ScoreJump,
  type ScoreRecord,
  type AnnualCollectionStats,
  type SnapshotSummary,
  type SongInfo,
  type StyleProfile,
} from "../../shared/report";
import { formatZonedDateTime, isDateKeyInYear, nextDateKey } from "../utils/time";

const RANK_ORDER = ["D", "C", "B", "BB", "BBB", "A", "AA", "AAA", "S", "S+", "SS", "SS+", "SSS", "SSS+"];
const GENRE_TITLE_PREFIX: Record<string, string> = {
  原创: "原创脉冲",
  "流行 & 动漫": "流行星轨",
  niconico: "次元共振",
  东方Project: "幻想流光",
  其他游戏: "跨界光谱",
  音击舞萌: "街机合奏",
  彩绿: "翠色韵律",
};

export function buildAnnualReport(input: RawReportInput): ReportData {
  const scores = deduplicateScores(input.scores);
  const snapshot = buildSnapshot(scores);
  const difficulties = buildDifficultyStats(scores);
  const levelBuckets = buildLevelBuckets(scores);
  const ranks = buildRankStats(scores);
  const ratingDistribution = buildRatingDistribution(ranks);
  const genres = buildGenreStats(scores);
  const bpm = buildBpmStats(scores);
  const annual = buildAnnualSummary(input);
  const history = analyzeHistories(input);
  const maxScoreJump = findMaxScoreJump(input);
  const highlights: Highlights = {
    bestScore: snapshot.maxScore,
    bestRating: snapshot.maxRating,
    highestOverPower: snapshot.highestOverPower,
    improvements: history.improvements,
    milestones: history.milestones,
    historyCoverage: history.coverage,
    maxScoreJump,
  };
  const recentTracks = buildRecentTracks(input, input.timezone);
  const favoriteGenre = genres[0] ?? null;
  const favoriteDifficulty = difficulties.find((item) => item.count > 0) ?? null;
  const styleTags = buildStyleTags({
    scores,
    snapshot,
    favoriteGenre,
    annual,
  });
  const strongestLevelBand = chooseStrongestLevelBand(levelBuckets);
  const strongestLevelBasis = strongestLevelBand
    ? `${strongestLevelBand.label}区间在当前快照中有 ${strongestLevelBand.count} 条成绩，平均分 ${formatNumber(strongestLevelBand.averageScore)}。`
    : "当前快照缺少可比较的谱面定数信息。";
  const styleProfile: StyleProfile = {
    strongestLevelBand,
    strongestLevelBasis,
    favoriteGenre,
    favoriteDifficulty,
    styleTags,
  };
  const habits: HabitSummary = {
    monthlyUploads: annual.monthlyUploads,
    heatmapAvailable: annual.heatmapAvailable,
    heatmap: input.heatmap.available
      ? input.heatmap.days.filter((day) => isDateKeyInYear(day.date, input.reportYear))
      : [],
    activeUploadDays: annual.activeUploadDays,
    longestUploadStreak: annual.longestUploadStreak,
    genres,
    favoriteGenre,
    difficulties,
    favoriteDifficulty,
    bpm,
    recentTracks,
    recentTimeBasis: describeRecentTimeBasis(input),
    styleTags,
  };
  const collection = selectCollection(scores);
  const annualCollection = buildAnnualCollection(input, scores);
  const epithet = buildEpithet({
    input,
    snapshot,
    annual,
    favoriteGenre,
    favoriteDifficulty,
    genres,
    difficulties,
    history,
  });

  return {
    player: input.player,
    viewer: input.viewer,
    annual,
    snapshot,
    distributions: {
      difficulties,
      levelBuckets,
      ranks,
      ratingDistribution,
      genres,
      bpm,
    },
    highlights,
    ratingTable: {
      best30: input.best30,
      newBest20: input.newBest20,
    },
    habits,
    styleProfile,
    collection,
    annualCollection,
    epithet,
    dataQuality: {
      source: input.source,
      reportYear: input.reportYear,
      timezone: input.timezone,
      fetchedAt: input.fetchedAt,
      generatedAt: new Date().toISOString(),
      demo: input.demo,
      isPartial: input.isPartial,
      capabilities: input.capabilities,
      limitations: input.limitations,
      issues: input.issues,
    },
  };
}

function deduplicateScores(scores: ScoreRecord[]): ScoreRecord[] {
  const map = new Map<string, ScoreRecord>();
  for (const score of scores) {
    const current = map.get(score.key);
    if (!current) {
      map.set(score.key, score);
      continue;
    }
    map.set(score.key, preferScore(current, score));
  }
  return [...map.values()];
}

function preferScore(a: ScoreRecord, b: ScoreRecord): ScoreRecord {
  if (a.score === null && b.score !== null) return mergeRecord(b, a);
  if (a.score !== null && b.score === null) return mergeRecord(a, b);
  const aTime = timestampOf(a);
  const bTime = timestampOf(b);
  return aTime >= bTime ? mergeRecord(a, b) : mergeRecord(b, a);
}

function mergeRecord(primary: ScoreRecord, secondary: ScoreRecord): ScoreRecord {
  return {
    ...secondary,
    ...primary,
    score: primary.score ?? secondary.score,
    rating: primary.rating ?? secondary.rating,
    overPower: primary.overPower ?? secondary.overPower,
    rank: primary.rank ?? secondary.rank,
    fullCombo: primary.fullCombo ?? secondary.fullCombo,
    fullChain: primary.fullChain ?? secondary.fullChain,
    playTime: primary.playTime ?? secondary.playTime,
    uploadTime: primary.uploadTime ?? secondary.uploadTime,
    lastPlayedTime: primary.lastPlayedTime ?? secondary.lastPlayedTime,
    lastPlayedTimeSimplified:
      primary.lastPlayedTimeSimplified ?? secondary.lastPlayedTimeSimplified,
    playDate: primary.playDate ?? secondary.playDate,
    uploadDate: primary.uploadDate ?? secondary.uploadDate,
    lastPlayedDate: primary.lastPlayedDate ?? secondary.lastPlayedDate,
  };
}

function timestampOf(score: ScoreRecord): number {
  const value =
    score.playTime ?? score.lastPlayedTime ?? score.lastPlayedTimeSimplified ?? score.uploadTime;
  const parsed = value ? Date.parse(value) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildSnapshot(scores: ScoreRecord[]): SnapshotSummary {
  const numeric = scores.filter((score) => score.score !== null);
  const rated = scores.filter((score) => score.rating !== null);
  const overPowers = scores.filter((score) => score.overPower !== null);
  const sssPlusCount = numeric.filter(isSssPlus).length;
  const theoreticalScores = numeric
    .filter((score) => (score.score ?? 0) >= 1_010_000)
    .sort(compareQuality);
  return {
    scoreCount: scores.length,
    uniqueSongCount: new Set(scores.map((score) => score.songId)).size,
    averageScore: average(numeric.map((score) => score.score as number)),
    sssPlusCount,
    sssPlusRate: numeric.length > 0 ? sssPlusCount / numeric.length : null,
    theoreticalCount: numeric.filter((score) => (score.score ?? 0) >= 1_010_000).length,
    ajcCount: scores.filter((score) => score.fullCombo === "alljusticecritical").length,
    ajCount: scores.filter((score) => score.fullCombo === "alljustice").length,
    fcCount: scores.filter((score) => score.fullCombo === "fullcombo").length,
    fullChainCount: scores.filter((score) => score.fullChain !== null).length,
    maxScore:
      numeric.sort((a, b) => (b.score as number) - (a.score as number) || compareQuality(a, b))[0] ??
      null,
    maxRating:
      rated.sort((a, b) => (b.rating as number) - (a.rating as number) || compareQuality(a, b))[0] ??
      null,
    highestOverPower:
      overPowers
        .sort((a, b) => (b.overPower as number) - (a.overPower as number) || compareQuality(a, b))
        .at(0) ?? null,
    theoreticalScores,
  };
}

function buildDifficultyStats(scores: ScoreRecord[]): DifficultyStat[] {
  const total = scores.length;
  const indices = [...new Set([...DIFFICULTY_NAMES.keys(), ...scores.map((score) => score.levelIndex)])].sort(
    (a, b) => a - b,
  );
  return indices.map((levelIndex) => {
    const group = scores.filter((score) => score.levelIndex === levelIndex);
    const numeric = group.filter((score) => score.score !== null);
    const rated = group.filter((score) => score.rating !== null);
    const leveled = group.filter((score) => score.levelValue !== null);
    return {
      levelIndex,
      name: DIFFICULTY_NAMES[levelIndex] ?? `难度 ${levelIndex}`,
      count: group.length,
      share: total > 0 ? group.length / total : 0,
      averageScore: average(numeric.map((score) => score.score as number)),
      averageRating: average(rated.map((score) => score.rating as number)),
      averageLevelValue: average(leveled.map((score) => score.levelValue as number)),
      sssPlusCount: numeric.filter(isSssPlus).length,
    };
  });
}

const LEVEL_BUCKETS: Array<{ id: string; label: string; min: number; max: number | null }> = [
  { id: "up-to-13", label: "13及以下", min: 0, max: 13.499 },
  { id: "13-plus", label: "13+", min: 13.5, max: 13.999 },
  { id: "14", label: "14", min: 14, max: 14.499 },
  { id: "14-plus", label: "14+", min: 14.5, max: 14.999 },
  { id: "15", label: "15", min: 15, max: 15.499 },
  { id: "15-plus", label: "15+", min: 15.5, max: null },
];

function buildLevelBuckets(scores: ScoreRecord[]): LevelBucketStat[] {
  const known = scores.filter((score) => score.levelValue !== null);
  return LEVEL_BUCKETS.map((bucket) => {
    const group = known.filter((score) => {
      const level = score.levelValue as number;
      return level >= bucket.min && (bucket.max === null || level <= bucket.max);
    });
    const numeric = group.filter((score) => score.score !== null);
    const sssPlus = numeric.filter(isSssPlus).length;
    return {
      ...bucket,
      count: group.length,
      share: known.length > 0 ? group.length / known.length : 0,
      averageScore: average(numeric.map((score) => score.score as number)),
      sssPlusRate: numeric.length > 0 ? sssPlus / numeric.length : null,
    };
  });
}

function buildRankStats(scores: ScoreRecord[]): RankStat[] {
  const known = scores.filter((score) => score.rank !== null);
  const counts = new Map<string, number>();
  for (const score of known) counts.set(score.rank as string, (counts.get(score.rank as string) ?? 0) + 1);
  return RANK_ORDER.map((rank) => ({
    rank,
    count: counts.get(rank) ?? 0,
    share: known.length > 0 ? (counts.get(rank) ?? 0) / known.length : 0,
  })).filter((item) => item.count > 0 || ["SSS+", "SSS", "SS+", "SS", "S+", "S"].includes(item.rank));
}

function buildRatingDistribution(ranks: RankStat[]): RatingBucketStat[] {
  const counts = new Map(ranks.map((item) => [item.rank, item.count]));
  const groups = [
    { id: "aaa-or-less", label: "AAA及以下", ranks: ["D", "C", "B", "BB", "BBB", "A", "AA", "AAA"] },
    { id: "s", label: "S", ranks: ["S"] },
    { id: "s-plus", label: "S+", ranks: ["S+"] },
    { id: "ss", label: "SS", ranks: ["SS"] },
    { id: "ss-plus", label: "SS+", ranks: ["SS+"] },
    { id: "sss", label: "SSS", ranks: ["SSS"] },
    { id: "sss-plus", label: "SSS+", ranks: ["SSS+"] },
  ];
  return groups.map((group) => ({
    id: group.id,
    label: group.label,
    count: group.ranks.reduce((sum, rank) => sum + (counts.get(rank) ?? 0), 0),
  }));
}

function buildGenreStats(scores: ScoreRecord[]): GenreStat[] {
  const known = scores.filter((score) => score.genre && score.genre !== "未分类");
  const genres = [...new Set(known.map((score) => score.genre))];
  return genres
    .map((genre) => {
      const group = known.filter((score) => score.genre === genre);
      const numeric = group.filter((score) => score.score !== null);
      const rated = group.filter((score) => score.rating !== null);
      return {
        genre,
        count: group.length,
        share: known.length > 0 ? group.length / known.length : 0,
        averageScore: average(numeric.map((score) => score.score as number)),
        averageRating: average(rated.map((score) => score.rating as number)),
      };
    })
    .sort((a, b) => b.count - a.count || (b.averageRating ?? 0) - (a.averageRating ?? 0));
}

const BPM_BUCKETS: Array<{ range: string; min: number; max: number | null }> = [
  { range: "< 120", min: 0, max: 119.999 },
  { range: "120–139", min: 120, max: 139.999 },
  { range: "140–159", min: 140, max: 159.999 },
  { range: "160–179", min: 160, max: 179.999 },
  { range: "180–199", min: 180, max: 199.999 },
  { range: "200+", min: 200, max: null },
];

function buildBpmStats(scores: ScoreRecord[]): BpmStat[] {
  const known = scores.filter((score) => score.bpm !== null && score.bpm > 0);
  return BPM_BUCKETS.map((bucket) => {
    const count = known.filter((score) => {
      const bpm = score.bpm as number;
      return bpm >= bucket.min && (bucket.max === null || bpm <= bucket.max);
    }).length;
    return {
      range: bucket.range,
      count,
      share: known.length > 0 ? count / known.length : 0,
    };
  });
}

function buildAnnualSummary(input: RawReportInput): AnnualSummary {
  const heatmapAvailable = input.heatmap.available;
  const yearDays = input.heatmap.days
    .filter((day) => isDateKeyInYear(day.date, input.reportYear) && day.count > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const monthlyCounts = new Map<number, number>();
  for (const day of yearDays) {
    const month = Number(day.date.slice(5, 7));
    monthlyCounts.set(month, (monthlyCounts.get(month) ?? 0) + day.count);
  }
  const monthlyUploads: MonthlyActivity[] = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    count: heatmapAvailable ? (monthlyCounts.get(index + 1) ?? 0) : 0,
  }));
  const peakUploadMonth = heatmapAvailable
    ? monthlyUploads.reduce<MonthlyActivity | null>(
        (best, item) => (item.count > 0 && (!best || item.count > best.count) ? item : best),
        null,
      )
    : null;
  const annualRatingPoints = input.trend
    .filter((point) => isDateKeyInYear(point.date, input.reportYear))
    .sort((a, b) => a.date.localeCompare(b.date));
  let rating: AnnualRatingSummary | null = null;
  if (annualRatingPoints.length >= 2) {
    const ratings = annualRatingPoints.map((point) => point.rating);
    const start = annualRatingPoints[0].rating;
    const end = annualRatingPoints.at(-1)!.rating;
    rating = {
      start,
      end,
      delta: round(end - start, 4),
      peak: Math.max(...ratings),
      trough: Math.min(...ratings),
      firstDate: annualRatingPoints[0].date,
      lastDate: annualRatingPoints.at(-1)!.date,
      pointCount: annualRatingPoints.length,
    };
  }
  return {
    heatmapAvailable,
    uploadRecordCount: heatmapAvailable ? yearDays.reduce((sum, day) => sum + day.count, 0) : null,
    activeUploadDays: heatmapAvailable ? yearDays.length : null,
    activeUploadMonths: heatmapAvailable ? monthlyCounts.size : null,
    longestUploadStreak: heatmapAvailable ? longestStreak(yearDays) : null,
    peakUploadDay: heatmapAvailable
      ? yearDays.reduce<HeatmapDay | null>(
          (best, day) => (!best || day.count > best.count ? day : best),
          null,
        )
      : null,
    peakUploadMonth,
    monthlyUploads,
    rating,
    ratingPoints: annualRatingPoints,
  };
}

function longestStreak(days: HeatmapDay[]): number {
  if (days.length === 0) return 0;
  let best = 1;
  let current = 1;
  for (let index = 1; index < days.length; index += 1) {
    if (nextDateKey(days[index - 1].date) === days[index].date) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 1;
    }
  }
  return best;
}

function findMaxScoreJump(input: RawReportInput): ScoreJump | null {
  let best: ScoreJump | null = null;
  for (const history of input.histories) {
    const entries = history.entries
      .filter((entry) => entry.score !== null)
      .sort((a, b) => eventTime(a).localeCompare(eventTime(b)));
    for (let index = 1; index < entries.length; index += 1) {
      const previous = entries[index - 1];
      const current = entries[index];
      const fromScore = previous.score ?? 0;
      const toScore = current.score ?? 0;
      const date = historyEventDate(current);
      if (!date || !isDateKeyInYear(date, input.reportYear) || fromScore <= 0 || toScore <= 0) {
        continue;
      }
      const scoreDelta = toScore - fromScore;
      if (scoreDelta <= 0 || (best && scoreDelta <= best.scoreDelta)) continue;
      best = {
        songId: history.songId,
        coverSongId: current.coverSongId,
        coverUrl: current.coverUrl,
        title: current.title,
        artist: current.artist,
        genre: current.genre,
        level: current.level,
        levelIndex: history.levelIndex,
        fromScore,
        toScore,
        scoreDelta,
        fromRating: previous.rating,
        toRating: current.rating,
        date,
      };
    }
  }
  return best;
}

function buildAnnualCollection(
  input: RawReportInput,
  scores: ScoreRecord[],
): AnnualCollectionStats {
  const playCountBySong = new Map<number, number>();
  const chronologicalPlays: Array<{
    songId: number;
    levelIndex: number;
    playTime: string;
  }> = [];
  for (const history of input.histories) {
    for (const entry of history.entries) {
      if (!entry.playTime || !entry.playDate || !isDateKeyInYear(entry.playDate, input.reportYear)) {
        continue;
      }
      playCountBySong.set(history.songId, (playCountBySong.get(history.songId) ?? 0) + 1);
      chronologicalPlays.push({
        songId: history.songId,
        levelIndex: history.levelIndex,
        playTime: entry.playTime,
      });
    }
  }
  chronologicalPlays.sort(
    (a, b) =>
      a.playTime.localeCompare(b.playTime) ||
      a.songId - b.songId ||
      a.levelIndex - b.levelIndex,
  );
  const adjacentCounts = new Map<number, number>();
  for (let index = 1; index < chronologicalPlays.length; index += 1) {
    const previous = chronologicalPlays[index - 1];
    const current = chronologicalPlays[index];
    if (previous.songId === current.songId) {
      adjacentCounts.set(current.songId, (adjacentCounts.get(current.songId) ?? 0) + 1);
    }
  }

  const bestBySong = new Map<number, ScoreRecord>();
  for (const score of scores) {
    const existing = bestBySong.get(score.songId);
    if (!existing || compareQuality(score, existing) < 0) bestBySong.set(score.songId, score);
  }

  const catalogIds = new Set<number>();
  const searchableSongs: AnnualTrackStat[] = [];
  const addSong = (song: SongInfo) => {
    if (catalogIds.has(song.id)) return;
    catalogIds.add(song.id);
    const current = bestBySong.get(song.id) ?? null;
    searchableSongs.push({
      songId: song.id,
      coverSongId: current?.coverSongId ?? song.id,
      coverUrl: current?.coverUrl ?? `/api/assets/jacket/${song.id}`,
      title: current?.title ?? song.title,
      artist: current?.artist ?? song.artist,
      genre: current?.genre ?? song.genre,
      level: current?.level ?? null,
      levelIndex: current?.levelIndex ?? null,
      score: current?.score ?? null,
      rating: current?.rating ?? null,
      rank: current?.rank ?? null,
      playCount: playCountBySong.get(song.id) ?? 0,
      consecutiveCount: adjacentCounts.get(song.id) ?? 0,
    });
  };
  input.catalog.songs.forEach(addSong);
  for (const score of bestBySong.values()) {
    if (!catalogIds.has(score.songId)) {
      addSong({
        id: score.songId,
        title: score.title,
        artist: score.artist,
        genre: score.genre,
        bpm: score.bpm ?? 0,
        version: score.version ?? 0,
        releaseDate: null,
        difficulties: [],
      });
    }
  }
  searchableSongs.sort(
    (a, b) =>
      a.title.localeCompare(b.title, "ja") ||
      a.artist.localeCompare(b.artist, "ja") ||
      a.songId - b.songId,
  );

  const mostPlayed =
    [...searchableSongs]
      .filter((item) => item.playCount > 0)
      .sort(
        (a, b) =>
          b.playCount - a.playCount ||
          b.consecutiveCount - a.consecutiveCount ||
          (b.rating ?? -1) - (a.rating ?? -1) ||
          (b.score ?? -1) - (a.score ?? -1),
      )[0] ?? null;
  const mostConsecutive =
    [...searchableSongs]
      .filter((item) => item.consecutiveCount > 0)
      .sort(
        (a, b) =>
          b.consecutiveCount - a.consecutiveCount ||
          b.playCount - a.playCount ||
          (b.rating ?? -1) - (a.rating ?? -1) ||
          (b.score ?? -1) - (a.score ?? -1),
      )[0] ?? null;

  return { mostPlayed, mostConsecutive, searchableSongs };
}

function historyEventDate(entry: ScoreRecord): string | null {
  return entry.playDate ?? entry.uploadDate;
}

function eventTime(entry: ScoreRecord): string {
  return entry.playTime ?? entry.uploadTime ?? "";
}

interface HistoryAnalysis {
  improvements: ScoreImprovement[];
  milestones: MilestoneRecord[];
  coverage: HistoryCoverage;
  songsWithInYearChanges: number;
}

function analyzeHistories(input: RawReportInput): HistoryAnalysis {
  const improvements: ScoreImprovement[] = [];
  const milestones: MilestoneRecord[] = [];
  let songsWithInYearChanges = 0;
  const sampleSongKeys: string[] = [];

  for (const history of input.histories) {
    const entries = history.entries
      .filter((entry) => entry.uploadTime !== null && entry.uploadDate !== null)
      .sort((a, b) => (a.uploadTime as string).localeCompare(b.uploadTime as string));
    if (entries.length === 0) continue;
    const inYear = entries.filter((entry) => isInYearKey(entry.uploadDate, input.reportYear));
    if (inYear.length === 0) continue;
    songsWithInYearChanges += 1;
    sampleSongKeys.push(`${history.songId}:${history.levelIndex}`);

    const beforeYear = entries.filter((entry) => (entry.uploadDate as string) < `${input.reportYear}-01-01`);
    const latest = inYear.at(-1)!;
    const baseline = beforeYear.at(-1) ?? inYear[0];
    const baselineKind = beforeYear.length > 0 ? "before_year" : "first_in_year";
    if (latest.score === null || baseline.score === null) continue;
    if (latest.score > baseline.score) {
      improvements.push({
        songId: history.songId,
        coverSongId: latest.coverSongId,
        coverUrl: latest.coverUrl,
        title: latest.title,
        artist: latest.artist,
        genre: latest.genre,
        level: latest.level,
        levelIndex: history.levelIndex,
        fromScore: baseline.score,
        toScore: latest.score,
        scoreDelta: latest.score - baseline.score,
        fromRating: baseline.rating,
        toRating: latest.rating,
        ratingDelta:
          baseline.rating !== null && latest.rating !== null
            ? round(latest.rating - baseline.rating, 4)
            : null,
        baselineDate: baseline.uploadDate as string,
        latestDate: latest.uploadDate as string,
        baselineKind,
      });
    }
    const songKey = `${history.songId}:${history.levelIndex}`;
    const date = latest.uploadDate as string;
    const baseScore = baseline.score;
    const toScore = latest.score;

    if (baseScore < 1_010_000 && toScore >= 1_010_000) {
      milestones.push({
        type: "THEORY",
        label: "首次可见达到理论值",
        songId: history.songId,
        coverSongId: latest.coverSongId,
        coverUrl: latest.coverUrl,
        title: latest.title,
        level: latest.level,
        levelIndex: history.levelIndex,
        fromValue: baseScore,
        toValue: toScore,
        date,
        songKey,
      });
    } else if (rankTier(toScore) > rankTier(baseScore)) {
      milestones.push({
        type: "SCORE",
        label: `评级升至 ${latest.rank ?? "更高等级"}`,
        songId: history.songId,
        coverSongId: latest.coverSongId,
        coverUrl: latest.coverUrl,
        title: latest.title,
        level: latest.level,
        levelIndex: history.levelIndex,
        fromValue: baseline.rank,
        toValue: latest.rank ?? toScore,
        date,
        songKey,
      });
    }

    const baselineFc = fullComboRank(baseline.fullCombo);
    const latestFc = fullComboRank(latest.fullCombo);
    if (latestFc > baselineFc) {
      const type = latest.fullCombo === "alljusticecritical" ? "AJC" : latest.fullCombo === "alljustice" ? "AJ" : "FC";
      milestones.push({
        type,
        label: `达到 ${type}`,
        songId: history.songId,
        coverSongId: latest.coverSongId,
        coverUrl: latest.coverUrl,
        title: latest.title,
        level: latest.level,
        levelIndex: history.levelIndex,
        fromValue: baseline.fullCombo,
        toValue: latest.fullCombo ?? type,
        date,
        songKey,
      });
    }

    const baselineChain = fullChainRank(baseline.fullChain);
    const latestChain = fullChainRank(latest.fullChain);
    if (latestChain > baselineChain) {
      milestones.push({
        type: "FULL_CHAIN",
        label: latest.fullChain === "fullchain" ? "达到铂 FULL CHAIN" : "达到金 FULL CHAIN",
        songId: history.songId,
        coverSongId: latest.coverSongId,
        coverUrl: latest.coverUrl,
        title: latest.title,
        level: latest.level,
        levelIndex: history.levelIndex,
        fromValue: baseline.fullChain,
        toValue: latest.fullChain ?? "FULL CHAIN",
        date,
        songKey,
      });
    }

    if (
      baseline.rating !== null &&
      latest.rating !== null &&
      Math.floor(latest.rating) > Math.floor(baseline.rating)
    ) {
      milestones.push({
        type: "RATING",
        label: `单曲 Rating 突破 ${Math.floor(latest.rating)}.00`,
        songId: history.songId,
        coverSongId: latest.coverSongId,
        coverUrl: latest.coverUrl,
        title: latest.title,
        level: latest.level,
        levelIndex: history.levelIndex,
        fromValue: baseline.rating,
        toValue: latest.rating,
        date,
        songKey,
      });
    }
  }

  improvements.sort(
    (a, b) =>
      b.scoreDelta - a.scoreDelta ||
      (b.ratingDelta ?? 0) - (a.ratingDelta ?? 0) ||
      a.songId - b.songId,
  );
  milestones.sort((a, b) => b.date.localeCompare(a.date) || milestoneWeight(b.type) - milestoneWeight(a.type));

  return {
    improvements: improvements.slice(0, 8),
    milestones: milestones.slice(0, 12),
    songsWithInYearChanges,
    coverage: {
      available: input.histories.length > 0,
      requested: input.historySampleRequested,
      succeeded: input.histories.length,
      failed: input.historyFailures,
      songsWithInYearChanges,
      sampleSongKeys,
    },
  };
}

function buildRecentTracks(input: RawReportInput, timezone: string): RecentTrack[] {
  const source =
    input.recentScores.length > 0
      ? input.recentScores.filter((score) => score.playTime !== null)
      : input.scores.filter(
          (score) =>
            score.lastPlayedTime !== null ||
            score.lastPlayedTimeSimplified !== null ||
            score.playTime !== null,
        );
  const tracks: RecentTrack[] = [];
  for (const score of source) {
    let timestampType: RecentTrack["timestampType"] = "last_played_time";
    let timestamp: string | null = null;
    if (score.playTime !== null && input.recentScores.includes(score)) {
      timestampType = "play_time";
      timestamp = score.playTime;
    } else if (score.lastPlayedTime !== null) {
      timestamp = score.lastPlayedTime;
    } else if (score.lastPlayedTimeSimplified !== null) {
      timestamp = score.lastPlayedTimeSimplified;
    } else if (score.playTime !== null) {
      timestampType = "play_time";
      timestamp = score.playTime;
    }
    if (!timestamp) continue;
    tracks.push({
      score,
      timestampType,
      date: timestamp,
      displayTime: formatZonedDateTime(timestamp, timezone) ?? timestamp,
    });
  }
  return tracks.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 8);
}

function describeRecentTimeBasis(input: RawReportInput): string {
  if (input.recentScores.some((score) => score.playTime !== null)) {
    return "最近游玩按官方 Recent 50 的 play_time（实际游玩时间）排序。";
  }
  if (input.source === "oauth") {
    return "OAuth 数据未提供 Recent 50 游玩流水；此处按当前成绩快照的 last_played_time 排序，不代表完整近期游玩序列。";
  }
  return "此处按可用成绩的最后游玩时间排序；缺失时间戳的成绩不会参与。";
}

function buildStyleTags(args: {
  scores: ScoreRecord[];
  snapshot: SnapshotSummary;
  favoriteGenre: GenreStat | null;
  annual: AnnualSummary;
}): Array<{ title: string; evidence: string }> {
  const { scores, snapshot, favoriteGenre, annual } = args;
  const tags: Array<{ title: string; evidence: string }> = [];
  const leveled = scores.filter((score) => score.levelValue !== null);
  const highCount = leveled.filter((score) => (score.levelValue as number) >= 13).length;
  const highShare = leveled.length > 0 ? highCount / leveled.length : 0;
  const overdriveCount = leveled.filter((score) => (score.levelValue as number) >= 14).length;

  if (overdriveCount >= 5 || (leveled.length > 0 && overdriveCount / leveled.length >= 0.2)) {
    tags.push({
      title: "超限攻坚型",
      evidence: `当前快照中 ${overdriveCount} 条成绩位于 14.0+ 定数区间。`,
    });
  } else if (highShare >= 0.45 && leveled.length > 0) {
    tags.push({
      title: "高难主力型",
      evidence: `已知定数的成绩中 ${Math.round(highShare * 100)}% 达到 13.0 以上。`,
    });
  }

  if (snapshot.theoreticalCount > 0) {
    tags.push({
      title: "理论值猎手",
      evidence: `当前快照含 ${snapshot.theoreticalCount} 条 1,010,000 分成绩。`,
    });
  } else if ((snapshot.sssPlusRate ?? 0) >= 0.2 && snapshot.sssPlusCount > 0) {
    tags.push({
      title: "精度收割型",
      evidence: `${snapshot.sssPlusCount} 条成绩达到 SSS+，占可计分快照的 ${Math.round((snapshot.sssPlusRate ?? 0) * 100)}%。`,
    });
  }

  if (favoriteGenre) {
    if (favoriteGenre.share >= 0.4) {
      tags.push({
        title: "曲风专精派",
        evidence: `「${favoriteGenre.genre}」占当前快照 ${Math.round(favoriteGenre.share * 100)}%。`,
      });
    } else if (favoriteGenre.share < 0.3 && new Set(scores.map((score) => score.genre)).size >= 4) {
      tags.push({
        title: "多声部漫游者",
        evidence: `曲风最高占比仅 ${Math.round(favoriteGenre.share * 100)}%，没有单一分类过半。`,
      });
    }
  }

  if (annual.heatmapAvailable && (annual.activeUploadMonths ?? 0) >= 10) {
    tags.push({
      title: "全年常驻星",
      evidence: `${annual.activeUploadMonths} 个月留下成绩上传记录，共 ${annual.activeUploadDays} 个上传日期。`,
    });
  } else if (snapshot.uniqueSongCount >= 80 && snapshot.scoreCount > 0 && snapshot.uniqueSongCount / snapshot.scoreCount >= 0.85) {
    tags.push({
      title: "全谱探索者",
      evidence: `当前快照覆盖 ${snapshot.uniqueSongCount} 首曲目，平均每首 ${(snapshot.scoreCount / snapshot.uniqueSongCount).toFixed(1)} 个可用谱面记录。`,
    });
  }

  if (tags.length === 0) {
    tags.push({
      title: "稳步记录者",
      evidence: `当前快照提供 ${snapshot.scoreCount} 条可用成绩，足以描出下一段进步曲线。`,
    });
  }
  return tags.slice(0, 4);
}

function chooseStrongestLevelBand(buckets: LevelBucketStat[]): LevelBucketStat | null {
  const available = buckets.filter(
    (bucket) => bucket.count > 0 && bucket.averageScore !== null,
  );
  if (available.length === 0) return null;
  const known = available.reduce((sum, bucket) => sum + bucket.count, 0);
  const minimum = Math.max(2, Math.ceil(known * 0.08));
  const qualified = available.filter((bucket) => bucket.count >= minimum);
  const pool = qualified.length > 0 ? qualified : available;
  return [...pool].sort(
    (a, b) =>
      (b.averageScore ?? 0) - (a.averageScore ?? 0) ||
      b.count - a.count ||
      a.min - b.min,
  )[0];
}

function selectCollection(scores: ScoreRecord[]): ScoreRecord[] {
  const unique = new Map<number, ScoreRecord>();
  for (const score of [...scores].sort(compareQuality)) {
    if (!unique.has(score.songId)) unique.set(score.songId, score);
  }
  const candidates = [...unique.values()];
  const picked: ScoreRecord[] = [];
  const usedGenres = new Set<string>();
  for (const candidate of candidates) {
    if (picked.length >= 9) break;
    if (!usedGenres.has(candidate.genre) || picked.length < 3) {
      picked.push(candidate);
      usedGenres.add(candidate.genre);
    }
  }
  for (const candidate of candidates) {
    if (picked.length >= 9) break;
    if (!picked.some((item) => item.songId === candidate.songId)) picked.push(candidate);
  }
  return picked.slice(0, 9);
}

function buildEpithet(args: {
  input: RawReportInput;
  snapshot: SnapshotSummary;
  annual: AnnualSummary;
  favoriteGenre: GenreStat | null;
  favoriteDifficulty: DifficultyStat | null;
  genres: GenreStat[];
  difficulties: DifficultyStat[];
  history: HistoryAnalysis;
}): EpithetSummary {
  const { input, snapshot, annual, favoriteGenre, favoriteDifficulty, difficulties, history } = args;
  const genrePrefix = favoriteGenre ? GENRE_TITLE_PREFIX[favoriteGenre.genre] ?? "多声部" : "多声部";
  const averageLevel = favoriteDifficulty?.averageLevelValue ?? 0;
  let suffix = "节拍漫游者";
  if (snapshot.theoreticalCount > 0) suffix = "理论观测者";
  else if ((snapshot.sssPlusRate ?? 0) >= 0.25) suffix = "金光铸造师";
  else if (averageLevel >= 13.5) suffix = "超限领航员";
  else if ((annual.activeUploadMonths ?? 0) >= 10) suffix = "常驻星旅人";
  else if (snapshot.scoreCount >= 200) suffix = "谱面收藏家";
  const title = `${genrePrefix}${suffix}`;
  const subtitle = favoriteGenre
    ? `${input.reportYear} · ${favoriteGenre.genre}声部年度席位`
    : `${input.reportYear} · 年度节拍档案`;

  const badges: EpithetBadge[] = [];
  if (annual.heatmapAvailable) {
    badges.push({
      id: "upload-rhythm",
      title: "节奏邮差",
      evidence: `${annual.activeUploadMonths} 个月、${annual.activeUploadDays} 个日期留下 ${annual.uploadRecordCount} 条上传记录。`,
      tone: "cyan",
    });
  }
  if (favoriteGenre) {
    badges.push({
      id: "genre",
      title: `${favoriteGenre.genre}声部主理人`,
      evidence: `当前快照 ${favoriteGenre.count} 条，占已知分类的 ${Math.round(favoriteGenre.share * 100)}%。`,
      tone: "magenta",
    });
  }
  if (snapshot.theoreticalCount > 0) {
    badges.push({
      id: "theory",
      title: "理论值狙击手",
      evidence: `${snapshot.theoreticalCount} 条成绩站上 1,010,000 分。`,
      tone: "amber",
    });
  } else if (snapshot.sssPlusCount > 0) {
    badges.push({
      id: "precision",
      title: "金光校准师",
      evidence: `${snapshot.sssPlusCount} 条 SSS+，占可计分快照的 ${Math.round((snapshot.sssPlusRate ?? 0) * 100)}%。`,
      tone: "lime",
    });
  } else {
    const activeDifficulties = difficulties.filter((item) => item.count > 0).length;
    badges.push({
      id: "breadth",
      title: "多维探索者",
      evidence: `当前快照横跨 ${activeDifficulties} 个难度层级。`,
      tone: "violet",
    });
  }
  if (annual.rating) {
    badges.push({
      id: "rating-arc",
      title: annual.rating.delta >= 0 ? "逆光生长" : "逆风校准",
      evidence: `可用 Rating 趋势由 ${formatRating(annual.rating.start)} 到 ${formatRating(annual.rating.end)}（${signed(annual.rating.delta)}）。`,
      tone: annual.rating.delta >= 0 ? "cyan" : "violet",
    });
  }
  if (history.improvements.length > 0) {
    const top = history.improvements[0];
    badges.push({
      id: "improve",
      title: "推分实干家",
      evidence: `历史样本中《${top.title}》可见提升 ${formatInteger(top.scoreDelta)} 分。`,
      tone: "lime",
    });
  }

  const paragraphs: string[] = [];
  if (annual.heatmapAvailable) {
    paragraphs.push(
      `${input.reportYear} 年，你在 ${annual.activeUploadMonths} 个月、${annual.activeUploadDays} 个日期留下了 ${formatInteger(annual.uploadRecordCount ?? 0)} 条成绩上传记录，最长连续上传 ${annual.longestUploadStreak} 天。注意：这是 upload_time 口径的同步记录，不等于实际游玩次数。`,
    );
  } else {
    paragraphs.push(
      `本次数据源没有返回 ${input.reportYear} 年上传热力图，因此这里不推断全年游玩次数、游玩时长或活跃月份。`,
    );
  }

  if (annual.rating) {
    paragraphs.push(
      `LXNS 可用的 Rating 趋势从 ${annual.rating.firstDate} 的 ${formatRating(annual.rating.start)} 走到 ${annual.rating.lastDate} 的 ${formatRating(annual.rating.end)}，区间变化 ${signed(annual.rating.delta)}，可见峰值 ${formatRating(annual.rating.peak)}。这反映的是趋势接口覆盖到的日期，不把它冒充成完整年度快照。`,
    );
  } else {
    paragraphs.push(
      "本次没有足够的年度 Rating 趋势点，无法计算年初到年末的 Rating 变化，也不会用当前 Rating 反推年初。",
    );
  }

  if (snapshot.scoreCount > 0) {
    paragraphs.push(
      `把镜头拉回可读取的当前最佳成绩快照：共 ${snapshot.scoreCount} 条记录、覆盖 ${snapshot.uniqueSongCount} 首曲目；其中 ${snapshot.sssPlusCount} 条为 SSS+，最高单曲 Rating 为 ${snapshot.maxRating?.rating !== null && snapshot.maxRating?.rating !== undefined ? formatRating(snapshot.maxRating.rating) : "不可用"}。这些数字描述的是此刻的档案，而不是全年出勤。`,
    );
  } else {
    paragraphs.push("当前接口没有返回可计分的成绩快照，因此个人风格、最佳成绩和歌单只能留空。");
  }

  if (history.coverage.available) {
    paragraphs.push(
      `逐曲历史对 ${history.coverage.succeeded} 首候选谱面做了采样，其中 ${history.coverage.songsWithInYearChanges} 首在年度内有可见上传变化；共发现 ${history.improvements.length} 首分数提升和 ${history.milestones.length} 个里程碑。未在样本中的曲目不作“没有进步”的推断。`,
    );
  } else {
    paragraphs.push("本次没有取得逐曲成绩历史样本，因此“年度提升”“新 AJ/FC”等结论保持缺省，不用当前成绩冒充年度变化。");
  }

  const closingLine = input.demo
    ? "这是一页合成演示，用来预览版式与交互；所有数值均不代表真实玩家。"
    : annual.rating && annual.rating.delta > 0
      ? "愿下一段旋律，继续把你的名字写进新的高分线。"
      : "愿下一段旋律响起时，你仍愿意认真敲下属于自己的每一拍。";

  return { title, subtitle, badges: badges.slice(0, 4), paragraphs, closingLine };
}

function isSssPlus(score: ScoreRecord): boolean {
  return score.rank === "SSS+" || (score.score ?? 0) >= 1_010_000;
}

function compareQuality(a: ScoreRecord, b: ScoreRecord): number {
  return (
    (b.rating ?? -1) - (a.rating ?? -1) ||
    (b.score ?? -1) - (a.score ?? -1) ||
    (b.levelValue ?? -1) - (a.levelValue ?? -1) ||
    a.songId - b.songId ||
    a.levelIndex - b.levelIndex
  );
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function rankTier(score: number): number {
  return [
    500_000,
    700_000,
    800_000,
    900_000,
    950_000,
    970_000,
    980_000,
    990_000,
    995_000,
    1_000_000,
    1_005_000,
    1_009_000,
    1_010_000,
  ].filter((threshold) => score >= threshold).length;
}

function fullComboRank(value: ScoreRecord["fullCombo"]): number {
  if (value === "fullcombo") return 1;
  if (value === "alljustice") return 2;
  if (value === "alljusticecritical") return 3;
  return 0;
}

function fullChainRank(value: ScoreRecord["fullChain"]): number {
  if (value === "fullchain2") return 1;
  if (value === "fullchain") return 2;
  return 0;
}

function milestoneWeight(type: MilestoneRecord["type"]): number {
  const order: Record<MilestoneRecord["type"], number> = {
    THEORY: 7,
    AJC: 6,
    AJ: 5,
    FULL_CHAIN: 4,
    FC: 3,
    RATING: 2,
    SCORE: 1,
  };
  return order[type];
}

function isInYearKey(dateKey: string | null, year: number): boolean {
  return Boolean(dateKey && dateKey.startsWith(`${year}-`));
}

function formatRating(value: number): string {
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(2);
}

function signed(value: number): string {
  return `${value >= 0 ? "+" : ""}${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(2)}`;
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

function formatNumber(value: number | null): string {
  return value === null ? "不可用" : value.toFixed(2);
}

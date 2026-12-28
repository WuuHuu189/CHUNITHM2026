export const REPORT_SOURCES = ["oauth", "developer", "demo"] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export const DIFFICULTY_NAMES = [
  "BASIC",
  "ADVANCED",
  "EXPERT",
  "MASTER",
  "ULTIMA",
  "WORLD'S END",
] as const;

export type CapabilityStatus = "available" | "partial" | "unavailable";
export type MetricScope =
  | "annual_upload"
  | "annual_rating_trend"
  | "current_snapshot"
  | "score_history_sample"
  | "unavailable";

export interface DataCapability {
  key: string;
  label: string;
  status: CapabilityStatus;
  scope: MetricScope;
  description: string;
}

export interface DataProvenance {
  source: ReportSource;
  reportYear: number;
  timezone: string;
  fetchedAt: string;
  generatedAt: string;
  demo: boolean;
  isPartial: boolean;
  capabilities: DataCapability[];
  limitations: string[];
  issues: string[];
}

export interface PlayerProfile {
  name: string;
  level: number;
  rating: number;
  ratingPossession: string;
  friendCode: string | null;
  classEmblem: {
    base: number;
    medal: number;
  };
  rebornCount: number;
  overPower: number;
  overPowerProgress: number;
  totalPlayCount: number | null;
  totalCurrency: number | null;
  trophyId: number | null;
  trophy: {
    id: number | null;
    name: string | null;
    color: string | null;
  };
  characterId: number | null;
  uploadedAt: string | null;
  /** CHUNITHM 总等级：level + reborn_count * 100。 */
  totalLevel: number;
  /** 2025 年最后一条可见记录对应的等级；官方接口未提供时为 null。 */
  previousYearLevel: number | null;
}

export interface ViewerProfile {
  source: ReportSource | "unavailable";
  lxnsUserId: string | null;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface SongDifficultyInfo {
  difficulty: number;
  level: string;
  levelValue: number;
  noteDesigner: string | null;
  originId: number | null;
  kanji: string | null;
  star: number | null;
}

export interface SongInfo {
  id: number;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  version: number;
  releaseDate: string | null;
  difficulties: SongDifficultyInfo[];
}

export interface SongCatalog {
  songs: SongInfo[];
  genres: Array<{ id: number; genre: string }>;
  versions: Array<{ id: number; title: string; version: number }>;
}

export type ClearType =
  | "catastrophy"
  | "absolute"
  | "brave"
  | "hard"
  | "clear"
  | "failed"
  | "unknown";

export type FullComboType =
  | "alljusticecritical"
  | "alljustice"
  | "fullcombo"
  | null;

export type FullChainType = "fullchain" | "fullchain2" | null;

export interface ScoreRecord {
  key: string;
  songId: number;
  coverSongId: number;
  coverUrl: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number | null;
  version: number | null;
  level: string;
  levelIndex: number;
  levelValue: number | null;
  noteDesigner: string | null;
  score: number | null;
  rating: number | null;
  overPower: number | null;
  clear: ClearType;
  fullCombo: FullComboType;
  fullChain: FullChainType;
  rank: string | null;
  /** play_time：实际游玩时间（UTC 原值）；可能为空。 */
  playTime: string | null;
  /** upload_time：成绩被同步/上传的时间（UTC 原值）。 */
  uploadTime: string | null;
  /** 成绩列表中的最后游玩时间（UTC 原值）。 */
  lastPlayedTime: string | null;
  /** 简化成绩列表中的最后游玩时间（UTC 原值）。 */
  lastPlayedTimeSimplified: string | null;
  /** 用于浏览的本地日期 YYYY-MM-DD；来源可能不同，界面上保留类型说明。 */
  playDate: string | null;
  uploadDate: string | null;
  lastPlayedDate: string | null;
}

export interface RatingPoint {
  date: string;
  rating: number;
  bestsRating: number | null;
  selectionsRating: number | null;
  recentsRating: number | null;
  newBestsRating: number | null;
  version: number;
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface ScoreHistory {
  songId: number;
  levelIndex: number;
  entries: ScoreRecord[];
}

export interface RawReportInput {
  source: ReportSource;
  reportYear: number;
  timezone: string;
  fetchedAt: string;
  player: PlayerProfile;
  viewer: ViewerProfile;
  catalog: SongCatalog;
  scores: ScoreRecord[];
  best30: ScoreRecord[];
  newBest20: ScoreRecord[];
  recentScores: ScoreRecord[];
  trend: RatingPoint[];
  heatmap: { available: boolean; days: HeatmapDay[] };
  histories: ScoreHistory[];
  historySampleRequested: number;
  historyFailures: number;
  capabilities: DataCapability[];
  limitations: string[];
  issues: string[];
  demo: boolean;
  isPartial: boolean;
}

export interface MonthlyActivity {
  month: number;
  count: number;
}

export interface AnnualRatingSummary {
  start: number;
  end: number;
  delta: number;
  peak: number;
  trough: number;
  firstDate: string;
  lastDate: string;
  pointCount: number;
}

export interface AnnualSummary {
  heatmapAvailable: boolean;
  uploadRecordCount: number | null;
  activeUploadDays: number | null;
  activeUploadMonths: number | null;
  longestUploadStreak: number | null;
  peakUploadDay: HeatmapDay | null;
  peakUploadMonth: MonthlyActivity | null;
  monthlyUploads: MonthlyActivity[];
  rating: AnnualRatingSummary | null;
  ratingPoints: RatingPoint[];
}

export interface SnapshotSummary {
  scoreCount: number;
  uniqueSongCount: number;
  averageScore: number | null;
  sssPlusCount: number;
  sssPlusRate: number | null;
  theoreticalCount: number;
  ajcCount: number;
  ajCount: number;
  fcCount: number;
  fullChainCount: number;
  maxScore: ScoreRecord | null;
  maxRating: ScoreRecord | null;
  highestOverPower: ScoreRecord | null;
  theoreticalScores: ScoreRecord[];
}

export interface DifficultyStat {
  levelIndex: number;
  name: string;
  count: number;
  share: number;
  averageScore: number | null;
  averageRating: number | null;
  averageLevelValue: number | null;
  sssPlusCount: number;
}

export interface LevelBucketStat {
  id: string;
  label: string;
  min: number;
  max: number | null;
  count: number;
  share: number;
  averageScore: number | null;
  sssPlusRate: number | null;
}

export interface RankStat {
  rank: string;
  count: number;
  share: number;
}

export interface RatingBucketStat {
  id: string;
  label: string;
  count: number;
}

export interface GenreStat {
  genre: string;
  count: number;
  share: number;
  averageScore: number | null;
  averageRating: number | null;
}

export interface BpmStat {
  range: string;
  count: number;
  share: number;
}

export interface ScoreImprovement {
  songId: number;
  coverSongId: number;
  coverUrl: string;
  title: string;
  artist: string;
  genre: string;
  level: string;
  levelIndex: number;
  fromScore: number;
  toScore: number;
  scoreDelta: number;
  fromRating: number | null;
  toRating: number | null;
  ratingDelta: number | null;
  baselineDate: string;
  latestDate: string;
  baselineKind: "before_year" | "first_in_year";
}

export type MilestoneType =
  | "THEORY"
  | "AJC"
  | "AJ"
  | "FC"
  | "FULL_CHAIN"
  | "RATING"
  | "SCORE";

export interface MilestoneRecord {
  type: MilestoneType;
  label: string;
  songId: number;
  coverSongId: number;
  coverUrl: string;
  title: string;
  level: string;
  levelIndex: number;
  fromValue: string | number | null;
  toValue: string | number;
  date: string;
  songKey: string;
}

export interface HistoryCoverage {
  available: boolean;
  requested: number;
  succeeded: number;
  failed: number;
  songsWithInYearChanges: number;
  sampleSongKeys: string[];
}

export interface Highlights {
  bestScore: ScoreRecord | null;
  bestRating: ScoreRecord | null;
  highestOverPower: ScoreRecord | null;
  improvements: ScoreImprovement[];
  milestones: MilestoneRecord[];
  historyCoverage: HistoryCoverage;
  maxScoreJump: ScoreJump | null;
}

export interface ScoreJump {
  songId: number;
  coverSongId: number;
  coverUrl: string;
  title: string;
  artist: string;
  genre: string;
  level: string;
  levelIndex: number;
  fromScore: number;
  toScore: number;
  scoreDelta: number;
  fromRating: number | null;
  toRating: number | null;
  date: string;
}

export interface RatingTable {
  best30: ScoreRecord[];
  newBest20: ScoreRecord[];
}

export interface AnnualTrackStat {
  songId: number;
  coverSongId: number;
  coverUrl: string;
  title: string;
  artist: string;
  genre: string;
  level: string | null;
  levelIndex: number | null;
  score: number | null;
  rating: number | null;
  rank: string | null;
  playCount: number;
  /** 今年按 play_time 排序后，相邻两条属于同一首歌的对数。 */
  consecutiveCount: number;
}

export interface AnnualCollectionStats {
  mostPlayed: AnnualTrackStat | null;
  mostConsecutive: AnnualTrackStat | null;
  searchableSongs: AnnualTrackStat[];
}

export interface RecentTrack {
  score: ScoreRecord;
  timestampType: "play_time" | "last_played_time";
  date: string;
  displayTime: string;
}

export interface HabitSummary {
  monthlyUploads: MonthlyActivity[];
  heatmapAvailable: boolean;
  heatmap: HeatmapDay[];
  activeUploadDays: number | null;
  longestUploadStreak: number | null;
  genres: GenreStat[];
  favoriteGenre: GenreStat | null;
  difficulties: DifficultyStat[];
  favoriteDifficulty: DifficultyStat | null;
  bpm: BpmStat[];
  recentTracks: RecentTrack[];
  recentTimeBasis: string;
  styleTags: Array<{ title: string; evidence: string }>;
}

export interface StyleProfile {
  strongestLevelBand: LevelBucketStat | null;
  strongestLevelBasis: string;
  favoriteGenre: GenreStat | null;
  favoriteDifficulty: DifficultyStat | null;
  styleTags: Array<{ title: string; evidence: string }>;
}

export interface EpithetBadge {
  id: string;
  title: string;
  evidence: string;
  tone: "cyan" | "magenta" | "lime" | "violet" | "amber";
}

export interface EpithetSummary {
  title: string;
  subtitle: string;
  badges: EpithetBadge[];
  paragraphs: string[];
  closingLine: string;
}

export interface ReportData {
  player: PlayerProfile;
  viewer: ViewerProfile;
  annual: AnnualSummary;
  snapshot: SnapshotSummary;
  distributions: {
    difficulties: DifficultyStat[];
    levelBuckets: LevelBucketStat[];
    ranks: RankStat[];
    ratingDistribution: RatingBucketStat[];
    genres: GenreStat[];
    bpm: BpmStat[];
  };
  highlights: Highlights;
  ratingTable: RatingTable;
  habits: HabitSummary;
  styleProfile: StyleProfile;
  collection: ScoreRecord[];
  annualCollection: AnnualCollectionStats;
  epithet: EpithetSummary;
  dataQuality: DataProvenance;
}

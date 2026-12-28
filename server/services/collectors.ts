import { config } from "../config";
import { AppError, authorizationError, configError, isAppError } from "../errors";
import type {
  DataCapability,
  HeatmapDay,
  PlayerProfile,
  RawReportInput,
  RatingPoint,
  ReportSource,
  ScoreHistory,
  ScoreRecord,
  SongCatalog,
} from "../../shared/report";
import type { RawBests, RawScore } from "../types";
import type { OAuthService } from "./oauthService";
import type { LxnsAuth, LxnsClient } from "./lxnsClient";
import { getSongCatalog } from "./songCatalogService";
import {
  buildSongIndex,
  extractArray,
  mergeScoreLists,
  mergeTrendPoints,
  normalizeHeatmap,
  normalizePlayer,
  normalizeScore,
  normalizeScores,
  normalizeTrend,
  normalizeViewerProfile,
  type SongIndex,
} from "./normalizer";

export interface CollectorDependencies {
  client: LxnsClient;
  oauth: OAuthService;
}

export async function collectOAuthReport(
  cookieToken: string,
  deps: CollectorDependencies,
  options: { refresh?: boolean } = {},
): Promise<RawReportInput> {
  const { client, oauth } = deps;
  const issues: string[] = [];
  const cacheScope = await oauth.getAccountCacheScope(cookieToken);
  const auth: Extract<LxnsAuth, { kind: "oauth" }> = {
    kind: "oauth",
    sessionHash: cacheScope,
    getAccessToken: (forceRefresh) => oauth.getAccessToken(cookieToken, forceRefresh),
  };
  const bypassCache = options.refresh ?? false;
  const [catalog, playerRaw, bestsRaw, userProfileRaw, userInfoRaw] = await Promise.all([
    getSongCatalog(client, { refresh: bypassCache }),
    client.request<unknown>("user/chunithm/player", {
      auth,
      cacheTtlSeconds: config.cacheTtl.player,
      bypassCache,
    }),
    optional("Rating 构成", issues, () =>
      client.request<unknown>("user/chunithm/player/bests", {
        auth,
        cacheTtlSeconds: config.cacheTtl.scores,
        bypassCache,
      }),
    ),
    config.oauth.scopes.includes("read_user_profile")
      ? optional("LXNS 用户资料", issues, () =>
          client.request<unknown>("user/profile", {
            auth,
            cacheTtlSeconds: config.cacheTtl.player,
            bypassCache,
          }),
        )
      : Promise.resolve(null),
    config.oauth.scopes.includes("openid")
      ? optional("LXNS 基本资料", issues, () =>
          client.request<unknown>("oauth/userinfo", {
            auth,
            cacheTtlSeconds: config.cacheTtl.player,
            bypassCache,
          }),
        )
      : Promise.resolve(null),
  ]);
  const songIndex = buildSongIndex(catalog);
  const player = normalizePlayer(playerRaw);
  const viewer = normalizeViewerProfile(userProfileRaw, userInfoRaw, "oauth");
  const normalizeOptions = { timezone: config.timezone };
  const bestGroups = normalizeBestsGroups(bestsRaw, songIndex, normalizeOptions);
  const bestScores = mergeScoreLists(
    bestGroups.best30,
    bestGroups.newBest20,
    bestGroups.selections,
  );

  const scoresRaw = await optional("完整成绩快照", issues, () =>
    client.request<unknown>("user/chunithm/player/scores", {
      auth,
      cacheTtlSeconds: config.cacheTtl.scores,
      bypassCache,
    }),
  );
  let scores = normalizeScores(scoresRaw, songIndex, normalizeOptions);

  if (scores.length === 0) {
    scores = bestScores;
  }

  const [trend, heatmapResult] = await Promise.all([
    collectTrend(auth, deps, issues, bypassCache),
    optional("成绩上传热力图", issues, () =>
      client.request<unknown>("user/chunithm/player/heatmap", {
        auth,
        cacheTtlSeconds: config.cacheTtl.heatmap,
        bypassCache,
      }),
    ),
  ]);
  const heatmapDays = heatmapResult === null ? [] : normalizeHeatmap(heatmapResult);
  const historiesResult = await collectHistories({
    source: "oauth",
    auth,
    scores,
    songIndex,
    client,
    oauth,
    issues,
    bypassCache,
  });

  return {
    source: "oauth",
    reportYear: config.reportYear,
    timezone: config.timezone,
    fetchedAt: new Date().toISOString(),
    player,
    viewer,
    catalog,
    scores,
    best30: bestGroups.best30,
    newBest20: bestGroups.newBest20,
    recentScores: [],
    trend,
    heatmap: { available: heatmapResult !== null, days: heatmapDays },
    histories: historiesResult.histories,
    historySampleRequested: historiesResult.requested,
    historyFailures: historiesResult.failures,
    capabilities: buildCapabilities({
      source: "oauth",
      scoresStatus: scores.length > 0 ? "available" : "unavailable",
      trendAvailable: trend.length > 0,
      heatmapAvailable: heatmapResult !== null,
      historySucceeded: historiesResult.histories.length,
    }),
    limitations: baseLimitations("oauth"),
    issues: [...new Set(issues)],
    demo: false,
    isPartial: scores.length === 0 || trend.length === 0 || heatmapResult === null,
  };
}

export async function collectDeveloperReport(
  friendCode: string,
  deps: CollectorDependencies,
  options: { refresh?: boolean } = {},
): Promise<RawReportInput> {
  const apiKey = config.lxns.developerApiKey;
  if (!apiKey) {
    throw configError(
      "开发者 API 尚未配置。请在服务端 .env 设置 LXNS_DEVELOPER_API_KEY；浏览器不会读取或保存该密钥。",
      "DEVELOPER_API_NOT_CONFIGURED",
    );
  }
  const { client, oauth } = deps;
  const auth: LxnsAuth = { kind: "developer", apiKey };
  const bypassCache = options.refresh ?? false;
  const issues: string[] = [];
  const basePath = `chunithm/player/${friendCode}`;
  const [catalog, playerRaw] = await Promise.all([
    getSongCatalog(client, { refresh: bypassCache }),
    client.request<unknown>(basePath, {
      auth,
      cacheTtlSeconds: config.cacheTtl.player,
      bypassCache,
    }),
  ]);
  const songIndex = buildSongIndex(catalog);
  const player = normalizePlayer(playerRaw);
  const normalizeOptions = { timezone: config.timezone };

  const [bestsRaw, recentsRaw, simpleRaw, trend, heatmapResult] = await Promise.all([
    optional("Best 构成", issues, () =>
      client.request<unknown>(`${basePath}/bests`, {
        auth,
        cacheTtlSeconds: config.cacheTtl.scores,
        bypassCache,
      }),
    ),
    optional("Recent 50", issues, () =>
      client.request<unknown>(`${basePath}/recents`, {
        auth,
        cacheTtlSeconds: config.cacheTtl.scores,
        bypassCache,
      }),
    ),
    optional("简化成绩列表", issues, () =>
      client.request<unknown>(`${basePath}/scores`, {
        auth,
        cacheTtlSeconds: config.cacheTtl.scores,
        bypassCache,
      }),
    ),
    collectTrend(auth, deps, issues, bypassCache, basePath),
    optional("成绩上传热力图", issues, () =>
      client.request<unknown>(`${basePath}/heatmap`, {
        auth,
        cacheTtlSeconds: config.cacheTtl.heatmap,
        bypassCache,
      }),
    ),
  ]);

  const bestGroups = normalizeBestsGroups(bestsRaw, songIndex, normalizeOptions);
  const bestScores = mergeScoreLists(
    bestGroups.best30,
    bestGroups.newBest20,
    bestGroups.selections,
  );
  const recentScores = normalizeScores(recentsRaw, songIndex, normalizeOptions);
  const simpleScores = normalizeScores(simpleRaw, songIndex, {
    ...normalizeOptions,
    simplified: true,
  });
  const scores = mergeScoreLists(bestScores, recentScores, simpleScores);
  const heatmapDays = heatmapResult === null ? [] : normalizeHeatmap(heatmapResult);
  const historiesResult = await collectHistories({
    source: "developer",
    auth,
    scores,
    songIndex,
    client,
    oauth,
    issues,
    bypassCache,
    friendCode,
  });

  return {
    source: "developer",
    reportYear: config.reportYear,
    timezone: config.timezone,
    fetchedAt: new Date().toISOString(),
    player,
    viewer: {
      source: "unavailable",
      lxnsUserId: null,
      username: null,
      displayName: null,
      avatarUrl: null,
    },
    catalog,
    scores,
    best30: bestGroups.best30,
    newBest20: bestGroups.newBest20,
    recentScores,
    trend,
    heatmap: { available: heatmapResult !== null, days: heatmapDays },
    histories: historiesResult.histories,
    historySampleRequested: historiesResult.requested,
    historyFailures: historiesResult.failures,
    capabilities: buildCapabilities({
      source: "developer",
      scoresStatus: scores.length > 0 ? "partial" : "unavailable",
      trendAvailable: trend.length > 0,
      heatmapAvailable: heatmapResult !== null,
      historySucceeded: historiesResult.histories.length,
    }),
    limitations: baseLimitations("developer"),
    issues: [...new Set(issues)],
    demo: false,
    isPartial: true,
  };
}

export async function collectDemoReport(
  deps: CollectorDependencies,
  options: { refresh?: boolean } = {},
): Promise<RawReportInput> {
  const { catalog } = await collectDemoCatalog(deps.client, options.refresh ?? false);
  return createDemoInput(catalog);
}

async function collectDemoCatalog(
  client: LxnsClient,
  refresh: boolean,
): Promise<{ catalog: SongCatalog }> {
  const catalog = await getSongCatalog(client, { refresh });
  return { catalog };
}

async function collectTrend(
  auth: LxnsAuth,
  deps: CollectorDependencies,
  issues: string[],
  bypassCache: boolean,
  developerBasePath?: string,
): Promise<RatingPoint[]> {
  const lists: RatingPoint[][] = [];
  for (const version of config.lxns.trendVersions) {
    const path =
      auth.kind === "developer" && developerBasePath
        ? `${developerBasePath}/trend`
        : "user/chunithm/player/trend";
    const raw = await optional(`Rating 趋势（版本 ${version}）`, issues, () =>
      deps.client.request<unknown>(path, {
        auth,
        query: { version },
        cacheTtlSeconds: config.cacheTtl.trend,
        bypassCache,
      }),
    );
    if (raw !== null) lists.push(normalizeTrend(raw, version));
  }
  return mergeTrendPoints(...lists);
}

async function collectHistories(args: {
  source: Exclude<ReportSource, "demo">;
  auth: LxnsAuth;
  scores: ScoreRecord[];
  songIndex: SongIndex;
  client: LxnsClient;
  oauth: OAuthService;
  issues: string[];
  bypassCache: boolean;
  friendCode?: string;
}): Promise<{ histories: ScoreHistory[]; requested: number; failures: number }> {
  const candidates = selectHistoryCandidates(
    args.scores,
    config.reportYear,
    config.historyFullScan ? Number.POSITIVE_INFINITY : config.historySampleSize,
  );
  const histories: ScoreHistory[] = [];
  let failures = 0;

  for (const candidate of candidates) {
    const path =
      args.source === "developer" && args.friendCode
        ? `chunithm/player/${args.friendCode}/score/history`
        : "user/chunithm/player/score/history";
    try {
      const raw = await args.client.request<unknown>(path, {
        auth: args.auth,
        query: { song_id: candidate.songId, level_index: candidate.levelIndex },
        cacheTtlSeconds: config.cacheTtl.history,
        bypassCache: args.bypassCache,
      });
      const entries = normalizeScores(raw, args.songIndex, { timezone: config.timezone });
      if (entries.length > 0) {
        histories.push({
          songId: candidate.songId,
          levelIndex: candidate.levelIndex,
          entries,
        });
      }
    } catch (error) {
      if (isAppError(error) && error.category === "authorization") throw error;
      if (isAppError(error) && error.category === "not_found") {
        // "score not found" is a legitimate empty history, not a transport failure.
        continue;
      }
      failures += 1;
      if (failures <= 8) {
        args.issues.push(
          `逐曲历史《${candidate.title}》读取失败：${error instanceof Error ? error.message : "未知错误"}`,
        );
      }
    }
  }
  return { histories, requested: candidates.length, failures };
}

export function selectHistoryCandidates(
  scores: ScoreRecord[],
  year: number,
  limit: number,
): ScoreRecord[] {
  if (limit <= 0) return [];
  if (!Number.isFinite(limit)) {
    const playedThisYear = scores
      .filter(
        (score) =>
          score.lastPlayedDate?.startsWith(`${year}-`) ||
          score.playDate?.startsWith(`${year}-`),
      )
      .sort((a, b) => timestamp(b).localeCompare(timestamp(a)) || a.key.localeCompare(b.key));
    if (playedThisYear.length > 0) return playedThisYear;
  }
  const picked: ScoreRecord[] = [];
  const seen = new Set<string>();
  const add = (score: ScoreRecord) => {
    if (picked.length >= limit || seen.has(score.key)) return;
    seen.add(score.key);
    picked.push(score);
  };
  [...scores]
    .sort(
      (a, b) =>
        (b.rating ?? -1) - (a.rating ?? -1) ||
        (b.score ?? -1) - (a.score ?? -1) ||
        a.key.localeCompare(b.key),
    )
    .slice(0, Math.ceil(limit * 0.55))
    .forEach(add);
  [...scores]
    .filter((score) => score.lastPlayedDate?.startsWith(`${year}-`) || score.uploadDate?.startsWith(`${year}-`))
    .sort((a, b) => timestamp(b).localeCompare(timestamp(a)))
    .forEach(add);
  [...scores]
    .sort(
      (a, b) =>
        (b.levelValue ?? -1) - (a.levelValue ?? -1) ||
        (b.rating ?? -1) - (a.rating ?? -1),
    )
    .forEach(add);
  return picked.slice(0, limit);
}

function timestamp(score: ScoreRecord): string {
  return (
    score.lastPlayedTime ??
    score.playTime ??
    score.lastPlayedTimeSimplified ??
    score.uploadTime ??
    ""
  );
}

function normalizeBests(
  raw: unknown,
  songIndex: SongIndex,
  options: { timezone: string },
): ScoreRecord[] {
  const groups = normalizeBestsGroups(raw, songIndex, options);
  return mergeScoreLists(groups.best30, groups.newBest20, groups.selections, groups.extras);
}

function normalizeBestsGroups(
  raw: unknown,
  songIndex: SongIndex,
  options: { timezone: string },
): {
  best30: ScoreRecord[];
  newBest20: ScoreRecord[];
  selections: ScoreRecord[];
  extras: ScoreRecord[];
  all: ScoreRecord[];
} {
  if (raw === null || raw === undefined) {
    return { best30: [], newBest20: [], selections: [], extras: [], all: [] };
  }
  if (Array.isArray(raw)) {
    const best30 = normalizeScores(raw, songIndex, options);
    return { best30, newBest20: [], selections: [], extras: [], all: best30 };
  }
  const bests = raw as RawBests;
  const best30 = normalizeScores(bests.bests, songIndex, options);
  const newBest20 = normalizeScores(bests.new_bests, songIndex, options);
  const selections = normalizeScores(bests.selections, songIndex, options);
  const extras = normalizeScores(bests.recents, songIndex, options);
  return {
    best30,
    newBest20,
    selections,
    extras,
    all: mergeScoreLists(best30, newBest20, selections, extras),
  };
}

async function optional<T>(
  label: string,
  issues: string[],
  operation: () => Promise<T>,
): Promise<T | null> {
  try {
    return await operation();
  } catch (error) {
    if (isAppError(error) && error.category === "authorization") throw error;
    issues.push(`${label}：${error instanceof Error ? error.message : "未知错误"}`);
    return null;
  }
}

function buildCapabilities(args: {
  source: Exclude<ReportSource, "demo">;
  scoresStatus: DataCapability["status"];
  trendAvailable: boolean;
  heatmapAvailable: boolean;
  historySucceeded: number;
}): DataCapability[] {
  const sourceLabel = args.source === "oauth" ? "OAuth read_player" : "开发者 API";
  return [
    {
      key: "player",
      label: "玩家档案",
      status: "available",
      scope: "current_snapshot",
      description: `${sourceLabel} 返回的当前玩家 Rating、等级与 OVER POWER。`,
    },
    {
      key: "scores",
      label: args.source === "oauth" ? "成绩快照" : "缓存成绩集合",
      status: args.scoresStatus,
      scope: "current_snapshot",
      description:
        args.source === "oauth"
          ? "完整成绩接口返回的当前最佳谱面成绩；用于成绩版图与收藏，不等同全年流水。"
          : "Best、Recent 与简化成绩缓存合并；开发者 API 不提供 OAuth 级别的完整成绩集。",
    },
    {
      key: "trend",
      label: "Rating 趋势",
      status: args.trendAvailable ? "available" : "unavailable",
      scope: "annual_rating_trend",
      description: "LXNS 历史趋势按接口实际返回版本与日期计算；缺失区间不补造。",
    },
    {
      key: "heatmap",
      label: "上传热力图",
      status: args.heatmapAvailable ? "available" : "unavailable",
      scope: "annual_upload",
      description: "按 upload_time 日期汇总的成绩上传数量，不是实际游玩次数。",
    },
    {
      key: "history",
      label: "逐曲成绩历史",
      status: args.historySucceeded > 0 ? "partial" : "unavailable",
      scope: "score_history_sample",
      description: "仅对评分/年度活跃候选谱面采样，不能外推为全部曲目的变化。",
    },
    {
      key: "play_log",
      label: "完整游玩流水",
      status: "unavailable",
      scope: "unavailable",
      description: "官方接口未提供覆盖全年的逐次游玩记录，因此不计算全年游玩次数或时长。",
    },
    {
      key: "year_start_snapshot",
      label: "年初成绩快照",
      status: "unavailable",
      scope: "unavailable",
      description: "没有 2026-01-01 的独立快照；年初状态只由历史趋势或逐曲历史样本有限还原。",
    },
  ];
}

function baseLimitations(source: Exclude<ReportSource, "demo">): string[] {
  const common = [
    "play_time 表示实际游玩时间，upload_time 表示成绩被同步/上传的时间；二者在数据模型、统计和界面上严格区分。",
    "成绩上传记录不等于实际游玩次数；报告中的年度上传数量来自热力图，而不是游玩日志。",
    "当前最佳成绩快照不能代表年初成绩；未取得历史时不会反推’年初 Rating‘或虚构进步幅度。",
    "没有 2026 年完整逐次游玩流水，因此不计算全年游玩时间、全年实际游玩次数或精确的全年游玩曲目数。",
  ];
  if (source === "oauth") {
    return [
      ...common,
      "OAuth read_player 可读取完整当前最佳成绩，但 Recent 50 游玩流水与年度年初快照仍需官方提供对应历史接口。",
      "逐曲成绩历史仅采样有限候选；样本之外不推断“没有变化”。",
      "Rating 趋势仅反映配置版本与 LXNS 实际存储的日期，可能不覆盖完整自然年。",
    ];
  }
  return [
    ...common,
    "开发者 API 返回的是玩家授权后的缓存数据；Best/Recent 与简化成绩并非完整历史成绩库。",
    "开发者 API 的评分构成、Recent 50 与简化成绩成功返回的子集不同，缺失指标会明确标注。",
    "第三方位权限可能导致部分可选接口返回 403；玩家信息仍可生成带缺口的报告。",
  ];
}

function createDemoInput(catalog: SongCatalog): RawReportInput {
  const songIndex = buildSongIndex(catalog);
  const realSongs = [...catalog.songs]
    .filter((song) => song.difficulties.some((difficulty) => [0, 1, 2, 3, 4].includes(difficulty.difficulty)))
    .sort((a, b) => hashNumber(`${a.id}:sort`) - hashNumber(`${b.id}:sort`));
  const scores: ScoreRecord[] = [];
  const chosen = realSongs.slice(0, 176);
  chosen.forEach((song, index) => {
    const available = song.difficulties.filter((difficulty) => difficulty.difficulty <= 4);
    if (available.length === 0) return;
    const raw = buildDemoRawScore(song, available, index);
    const normalized = normalizeScore(raw, songIndex, { timezone: config.timezone });
    if (normalized) scores.push(normalized);
  });

  const recentScores: ScoreRecord[] = [];
  for (let index = 0; index < 8; index += 1) {
    const song = chosen[(index * 7 + 5) % chosen.length];
    const available = song.difficulties.filter((difficulty) => difficulty.difficulty === 3 || difficulty.difficulty === 4);
    if (available.length === 0) continue;
    const raw = buildDemoRawScore(song, available, 200 + index);
    const playDate = new Date(Date.UTC(2026, 11, 27 - index, 5 + index, 12 + index));
    raw.play_time = playDate.toISOString();
    raw.upload_time = new Date(playDate.getTime() + 25 * 60 * 1000).toISOString();
    raw.last_played_time = raw.play_time;
    const normalized = normalizeScore(raw, songIndex, { timezone: config.timezone });
    if (normalized) recentScores.push(normalized);
  }

  const currentYearScores = scores.filter((score) => score.uploadDate?.startsWith("2026-"));
  const historyCandidates = currentYearScores
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 12);
  const histories: ScoreHistory[] = historyCandidates.map((current, index) =>
    buildDemoHistory(current, index),
  );

  const trend = buildDemoTrend();
  const heatmap = buildDemoHeatmap();
  const rankedDemoScores = [...scores].sort(
    (a, b) =>
      (b.rating ?? -1) - (a.rating ?? -1) ||
      (b.score ?? -1) - (a.score ?? -1) ||
      a.key.localeCompare(b.key),
  );
  const player: PlayerProfile = {
    name: "演示游客 R-2026",
    level: 99,
    rating: 16280.42,
    ratingPossession: "rainbow",
    friendCode: "DEMO-2026",
    classEmblem: { base: 3, medal: 2 },
    rebornCount: 2,
    overPower: 84.21,
    overPowerProgress: 0.63,
    totalPlayCount: 2864,
    totalCurrency: 150_420,
    trophyId: 3106,
    trophy: {
      id: 3106,
      name: "THE ACHIEVER",
      color: "platina",
    },
    characterId: null,
    uploadedAt: "2026-12-27T15:20:00.000Z",
    totalLevel: 299,
    previousYearLevel: 99,
  };

  return {
    source: "demo",
    reportYear: 2026,
    timezone: config.timezone,
    fetchedAt: new Date().toISOString(),
    player,
    viewer: {
      source: "demo",
      lxnsUserId: "demo",
      username: "DemoPlayer",
      displayName: "演示访客",
      avatarUrl: null,
    },
    catalog,
    scores,
    best30: rankedDemoScores.slice(0, 30),
    newBest20: rankedDemoScores.slice(30, 50),
    recentScores,
    trend,
    heatmap: { available: true, days: heatmap },
    histories,
    historySampleRequested: historyCandidates.length,
    historyFailures: 0,
    capabilities: [
      {
        key: "demo",
        label: "合成演示数据",
        status: "available",
        scope: "current_snapshot",
        description: "玩家、成绩、趋势与历史均为程序合成的演示值，只有曲目元数据来自 LXNS 公共曲目接口。",
      },
      {
        key: "play_log",
        label: "真实游玩流水",
        status: "unavailable",
        scope: "unavailable",
        description: "演示模式没有任何真实玩家数据。",
      },
    ],
    limitations: [
      "演示模式：玩家名称、Rating、等级、OVER POWER、成绩、趋势、上传热力图和逐曲历史全部是程序合成的假数据，仅用于预览界面与导出。",
      "演示中的曲名、分类、定数与曲绘来自 LXNS 公共曲目资源；这不代表任何真实玩家玩过这些曲目。",
      "所有导出图片仍保留 DEMO 水印，避免被误当作真实年度报告分享。",
    ],
    issues: [],
    demo: true,
    isPartial: false,
  };
}

function buildDemoRawScore(
  song: SongCatalog["songs"][number],
  available: SongCatalog["songs"][number]["difficulties"],
  index: number,
): RawScore & { play_time?: string; upload_time?: string; last_played_time?: string } {
  const difficultyPick = [3, 3, 3, 4, 3, 2, 4, 1, 3, 0][index % 10];
  const difficulty =
    available.find((item) => item.difficulty === difficultyPick) ?? available.at(-1)!;
  const levelValue = Math.max(1, difficulty.levelValue || 12);
  const h = hashNumber(`${song.id}:${difficulty.difficulty}:score`);
  const highTier = difficulty.difficulty >= 3;
  const scoreFloor = highTier ? 978_000 : 965_000;
  const scoreSpan = highTier ? 32_000 : 45_000;
  let score = scoreFloor + (h % (scoreSpan + 1));
  if (index % 31 === 0) score = 1_010_000;
  else if (index % 13 === 0) score = 1_008_500 + (h % 1200);
  const isTheory = score >= 1_010_000;
  const fullCombo =
    isTheory || index % 29 === 0
      ? "alljusticecritical"
      : index % 7 === 0
        ? "alljustice"
        : index % 4 === 0
          ? "fullcombo"
          : null;
  const fullChain = index % 11 === 0 ? "fullchain" : index % 17 === 0 ? "fullchain2" : null;
  const clear = isTheory
    ? "catastrophy"
    : score >= 1_006_000
      ? "absolute"
      : score >= 990_000
        ? "brave"
        : score >= 950_000
          ? "hard"
          : "clear";
  const dayOffset = (index * 47 + 13) % 350;
  const played = new Date(Date.UTC(2026, 0, 3 + dayOffset, 4 + (index % 12), (index * 7) % 60));
  const uploaded = new Date(played.getTime() + (25 + (index % 80)) * 60 * 1000);
  return {
    id: song.id,
    song_name: song.title,
    level: difficulty.level,
    level_index: difficulty.difficulty,
    score,
    rating: calculateDemoRating(levelValue, score),
    over_power: Math.round(((score - 970_000) / 40_000) * 100 + index % 7) / 10,
    clear,
    full_combo: fullCombo,
    full_chain: fullChain,
    last_played_time: played.toISOString(),
    upload_time: uploaded.toISOString(),
  };
}

function buildDemoHistory(current: ScoreRecord, index: number): ScoreHistory {
  const latestUpload = new Date(
    Date.UTC(2026, 3 + (index % 8), 3 + ((index * 3) % 24), 10 + (index % 8), index * 3),
  );
  const prior = new Date(Date.UTC(2025, 8 + (index % 3), 5 + index, 12));
  const mid = new Date(Date.UTC(2026, 1 + (index % 5), 10 + index, 11));
  const delta = current.score === 1_010_000 ? 9800 : 4200 + index * 930;
  const oldScore = Math.max(940_000, (current.score ?? 980_000) - delta);
  const midScore = Math.round(oldScore + ((current.score ?? 990_000) - oldScore) * 0.42);
  const oldRaw = demoRawFromCurrent(current, oldScore, prior.toISOString(), index % 3);
  const scheduled: RawScore[] =
    index === 0
      ? [0.56, 0.7, 0.84, 1].map((ratio, offset) => {
          const date = new Date(Date.UTC(2026, 11, 18 + offset, 11 + offset));
          const score = Math.round(oldScore + ((current.score ?? 1_010_000) - oldScore) * ratio);
          return demoRawFromCurrent(current, score, date.toISOString(), Math.min(3, offset));
        })
      : [
          demoRawFromCurrent(
            current,
            midScore,
            mid.toISOString(),
            Math.min(3, Math.max(1, current.fullCombo === "alljusticecritical" ? 1 : 2)),
          ),
          demoRawFromCurrent(
            current,
            current.score ?? midScore,
            latestUpload.toISOString(),
            3,
          ),
        ];
  const entries = [oldRaw, ...scheduled]
    .map((raw) => normalizeScore(raw, new Map([[current.songId, { id: current.songId, title: current.title, artist: current.artist, genre: current.genre, bpm: current.bpm ?? 0, version: current.version ?? 0, releaseDate: null, difficulties: [{ difficulty: current.levelIndex, level: current.level, levelValue: current.levelValue ?? 0, noteDesigner: current.noteDesigner, originId: null, kanji: null, star: null }] }]]), { timezone: config.timezone }))
    .filter((entry): entry is ScoreRecord => entry !== null);
  // Override metadata from current to avoid the minimal catalog above losing any field.
  return {
    songId: current.songId,
    levelIndex: current.levelIndex,
    entries: entries.map((entry) => ({
      ...current,
      ...entry,
      artist: current.artist,
      genre: current.genre,
      bpm: current.bpm,
      coverSongId: current.coverSongId,
      coverUrl: current.coverUrl,
      title: current.title,
      noteDesigner: current.noteDesigner,
    })),
  };
}

function demoRawFromCurrent(
  current: ScoreRecord,
  score: number,
  uploadIso: string,
  fcRank: number,
): RawScore {
  const base = current.songId;
  const pseudoIndex = base % 97;
  const rating = calculateDemoRating(current.levelValue ?? 13, score);
  return {
    id: current.songId,
    song_name: current.title,
    level: current.level,
    level_index: current.levelIndex,
    score,
    rating,
    over_power: Math.round(((score - 950_000) / 60_000) * 100 + pseudoIndex % 5) / 10,
    clear: score >= 1_009_000 ? "absolute" : score >= 990_000 ? "brave" : "hard",
    full_combo: fcRank >= 3 ? "alljusticecritical" : fcRank === 2 ? "alljustice" : fcRank === 1 ? "fullcombo" : null,
    full_chain: fcRank >= 2 && pseudoIndex % 3 === 0 ? "fullchain" : null,
    play_time: uploadIso,
    upload_time: uploadIso,
  };
}

function buildDemoTrend(): RatingPoint[] {
  const points: RatingPoint[] = [];
  const start = new Date(Date.UTC(2026, 0, 5));
  const end = new Date(Date.UTC(2026, 11, 26));
  for (let index = 0; index < 68; index += 1) {
    const ratio = index / 67;
    const date = new Date(start.getTime() + (end.getTime() - start.getTime()) * ratio);
    const base = 15218.6 + (16280.42 - 15218.6) * ratio;
    const wave = Math.sin(ratio * Math.PI * 7.5) * 42 - Math.sin(ratio * Math.PI) * 24;
    const rating = index === 67 ? 16280.42 : Math.round((base + wave) * 100) / 100;
    points.push({
      date: date.toISOString().slice(0, 10),
      rating,
      bestsRating: Math.round((rating - 315.4 + Math.sin(ratio * 9) * 4) * 100) / 100,
      selectionsRating: Math.round((308.2 + Math.cos(ratio * 8) * 2.6) * 100) / 100,
      recentsRating: Math.round((310.5 + Math.sin(ratio * 6) * 3.4) * 100) / 100,
      newBestsRating: null,
      version: 24000,
    });
  }
  return points;
}

function buildDemoHeatmap(): HeatmapDay[] {
  const days: HeatmapDay[] = [];
  const last = Date.UTC(2026, 11, 27);
  for (let timestamp = Date.UTC(2026, 0, 1); timestamp <= last; timestamp += 24 * 60 * 60 * 1000) {
    const date = new Date(timestamp).toISOString().slice(0, 10);
    const index = Math.floor((timestamp - Date.UTC(2026, 0, 1)) / (24 * 60 * 60 * 1000));
    const weekday = new Date(timestamp).getUTCDay();
    const seasonal = weekday === 0 || weekday === 6 ? 3 : 0;
    const gate = hashNumber(`demo-heat:${index}`) % 13;
    if (gate < 3 + seasonal) {
      const count = 1 + (hashNumber(`demo-heat-count:${index}`) % (weekday === 0 || weekday === 6 ? 16 : 9));
      days.push({ date, count });
    }
  }
  return days;
}

function calculateDemoRating(levelValue: number, score: number): number {
  return Math.round(levelValue * (score / 1_010_000) * 22.4 * 100) / 100;
}

function hashNumber(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

import { describe, expect, it } from "vitest";
import type {
  PlayerProfile,
  RawReportInput,
  RatingPoint,
  ScoreRecord,
} from "../shared/report";
import { buildAnnualReport } from "../server/services/analytics";

const player: PlayerProfile = {
  name: "测试玩家",
  level: 88,
  rating: 15_555.5,
  ratingPossession: "gold",
  friendCode: "123456789012345",
  classEmblem: { base: 1, medal: 2 },
  rebornCount: 1,
  overPower: 72.5,
  overPowerProgress: 0.2,
  totalPlayCount: 9999,
  totalCurrency: 1000,
  trophyId: 1,
  trophy: { id: 1, name: "测试称号", color: "gold" },
  characterId: 2,
  uploadedAt: "2026-12-20T10:00:00Z",
  totalLevel: 188,
  previousYearLevel: 99,
};

function score(
  overrides: Partial<ScoreRecord> & Pick<ScoreRecord, "songId" | "levelIndex">,
): ScoreRecord {
  return {
    key: `${overrides.songId}:${overrides.levelIndex}`,
    coverSongId: overrides.songId,
    coverUrl: `/api/assets/jacket/${overrides.songId}`,
    title: `Song ${overrides.songId}`,
    artist: "Artist",
    genre: "原创",
    bpm: 160,
    version: 24000,
    level: "14",
    levelValue: 14,
    noteDesigner: "Designer",
    score: 1_005_000,
    rating: 301.2,
    overPower: 50,
    clear: "absolute",
    fullCombo: null,
    fullChain: null,
    rank: "SS+",
    playTime: null,
    uploadTime: "2026-03-10T08:00:00Z",
    lastPlayedTime: "2026-03-10T07:00:00Z",
    lastPlayedTimeSimplified: null,
    playDate: null,
    uploadDate: "2026-03-10",
    lastPlayedDate: "2026-03-10",
    ...overrides,
  };
}

function point(date: string, rating: number): RatingPoint {
  return {
    date,
    rating,
    bestsRating: null,
    selectionsRating: null,
    recentsRating: null,
    newBestsRating: null,
    version: 24000,
  };
}

function input(overrides: Partial<RawReportInput> = {}): RawReportInput {
  return {
    source: "oauth",
    reportYear: 2026,
    timezone: "Asia/Shanghai",
    fetchedAt: "2026-12-28T00:00:00Z",
    player,
    viewer: {
      source: "oauth",
      lxnsUserId: "1",
      username: "tester",
      displayName: "测试访客",
      avatarUrl: null,
    },
    catalog: { songs: [], genres: [], versions: [] },
    scores: [score({ songId: 1, levelIndex: 3 })],
    best30: [],
    newBest20: [],
    recentScores: [],
    trend: [],
    heatmap: { available: true, days: [] },
    histories: [],
    historySampleRequested: 0,
    historyFailures: 0,
    capabilities: [],
    limitations: [],
    issues: [],
    demo: false,
    isPartial: false,
    ...overrides,
  };
}

describe("年度分析口径", () => {
  it("年度上传记录与当前快照分开计算", () => {
    const report = buildAnnualReport(
      input({
        scores: [
          score({ songId: 1, levelIndex: 3 }),
          score({ songId: 2, levelIndex: 3, genre: "东方Project", score: 1_010_000, rank: "SSS+" }),
          score({ songId: 3, levelIndex: 4, genre: "东方Project" }),
        ],
        trend: [
          point("2025-12-31", 14000),
          point("2026-01-02", 15100),
          point("2026-12-20", 15555.5),
        ],
        heatmap: {
          available: true,
          days: [
            { date: "2026-01-01", count: 2 },
            { date: "2026-01-02", count: 3 },
            { date: "2026-03-01", count: 1 },
            { date: "2025-12-31", count: 99 },
          ],
        },
      }),
    );
    expect(report.annual.uploadRecordCount).toBe(6);
    expect(report.annual.activeUploadDays).toBe(3);
    expect(report.annual.activeUploadMonths).toBe(2);
    expect(report.annual.longestUploadStreak).toBe(2);
    expect(report.annual.rating).toMatchObject({
      start: 15100,
      end: 15555.5,
      delta: 455.5,
      pointCount: 2,
    });
    expect(report.snapshot.scoreCount).toBe(3);
    expect(report.snapshot.theoreticalCount).toBe(1);
    expect(report.player.totalPlayCount).toBe(9999);
  });

  it("数据缺失时保留 null，不伪装成 0 或年初值", () => {
    const report = buildAnnualReport(
      input({
        heatmap: { available: false, days: [] },
        trend: [point("2026-12-20", 15555.5)],
      }),
    );
    expect(report.annual.heatmapAvailable).toBe(false);
    expect(report.annual.uploadRecordCount).toBeNull();
    expect(report.annual.activeUploadDays).toBeNull();
    expect(report.annual.activeUploadMonths).toBeNull();
    expect(report.annual.rating).toBeNull();
    expect(report.epithet.paragraphs[0]).toContain("没有返回 2026 年上传热力图");
  });

  it("只从可比较的逐曲历史生成本年度提升与里程碑", () => {
    const before = score({
      songId: 10,
      levelIndex: 3,
      score: 1_008_000,
      rating: 300,
      rank: "SSS",
      fullCombo: "fullcombo",
      uploadTime: "2025-11-20T08:00:00Z",
      uploadDate: "2025-11-20",
    });
    const latest = score({
      songId: 10,
      levelIndex: 3,
      score: 1_010_000,
      rating: 308.5,
      rank: "SSS+",
      fullCombo: "alljusticecritical",
      uploadTime: "2026-06-18T08:00:00Z",
      uploadDate: "2026-06-18",
    });
    const report = buildAnnualReport(
      input({
        scores: [latest],
        histories: [{ songId: 10, levelIndex: 3, entries: [latest, before] }],
        historySampleRequested: 1,
      }),
    );
    expect(report.highlights.improvements[0]).toMatchObject({
      fromScore: 1_008_000,
      toScore: 1_010_000,
      scoreDelta: 2000,
      ratingDelta: 8.5,
      baselineKind: "before_year",
    });
    expect(report.highlights.milestones.map((item) => item.type)).toEqual(
      expect.arrayContaining(["THEORY", "AJC", "RATING"]),
    );
    expect(report.highlights.historyCoverage).toMatchObject({
      available: true,
      requested: 1,
      succeeded: 1,
      songsWithInYearChanges: 1,
    });
  });

  it("没有年度前基线时标记为年度内首次记录", () => {
    const early = score({
      songId: 11,
      levelIndex: 3,
      score: 980_000,
      rating: 280,
      rank: "AAA",
      uploadTime: "2026-02-01T08:00:00Z",
      uploadDate: "2026-02-01",
    });
    const late = score({
      songId: 11,
      levelIndex: 3,
      score: 990_000,
      rating: 286,
      rank: "S",
      uploadTime: "2026-10-01T08:00:00Z",
      uploadDate: "2026-10-01",
    });
    const report = buildAnnualReport(
      input({
        scores: [late],
        histories: [{ songId: 11, levelIndex: 3, entries: [early, late] }],
        historySampleRequested: 1,
      }),
    );
    expect(report.highlights.improvements[0]).toMatchObject({
      baselineKind: "first_in_year",
      baselineDate: "2026-02-01",
      scoreDelta: 10_000,
    });
  });

  it("Recent 50 按 play_time 排序，而非 upload_time", () => {
    const recentPlayedLater = score({
      songId: 21,
      levelIndex: 3,
      playTime: "2026-12-27T04:00:00Z",
      uploadTime: "2026-02-01T00:00:00Z",
      lastPlayedTime: null,
      playDate: "2026-12-27",
      uploadDate: "2026-02-01",
    });
    const recentUploadedLater = score({
      songId: 22,
      levelIndex: 3,
      playTime: "2026-01-02T04:00:00Z",
      uploadTime: "2026-12-27T00:00:00Z",
      lastPlayedTime: null,
      playDate: "2026-01-02",
      uploadDate: "2026-12-27",
    });
    const report = buildAnnualReport(
      input({ recentScores: [recentUploadedLater, recentPlayedLater] }),
    );
    expect(report.habits.recentTracks[0].score.songId).toBe(21);
    expect(report.habits.recentTracks[0].timestampType).toBe("play_time");
  });

  it("演示标记、称号与总结都能被追溯到数据", () => {
    const report = buildAnnualReport(
      input({
        source: "demo",
        demo: true,
        scores: [
          score({ songId: 1, levelIndex: 3, genre: "原创", score: 1_010_000, rank: "SSS+", rating: 325 }),
          score({ songId: 2, levelIndex: 3, genre: "原创", score: 1_005_000, rank: "SS+", rating: 310 }),
        ],
        heatmap: {
          available: true,
          days: Array.from({ length: 10 }, (_, index) => ({
            date: `2026-${String(index + 1).padStart(2, "0")}-05`,
            count: 2,
          })),
        },
      }),
    );
    expect(report.dataQuality.demo).toBe(true);
    expect(report.epithet.title).toBe("原创脉冲理论观测者");
    expect(report.epithet.closingLine).toContain("合成演示");
    expect(report.epithet.badges.some((badge) => badge.title === "理论值狙击手")).toBe(true);
  });

  it("按新分组输出定数、评级分布与独立 FC/AJ/AJC 数量", () => {
    const report = buildAnnualReport(
      input({
        scores: [
          score({ songId: 1, levelIndex: 3, levelValue: 13.2, rank: "AAA", fullCombo: null }),
          score({ songId: 2, levelIndex: 3, levelValue: 13.7, rank: "S", fullCombo: "fullcombo" }),
          score({ songId: 3, levelIndex: 3, levelValue: 14.0, rank: "SSS+", fullCombo: "alljustice" }),
          score({ songId: 4, levelIndex: 3, levelValue: 15.5, score: 1_010_000, rank: "SSS+", fullCombo: "alljusticecritical" }),
        ],
      }),
    );
    expect(report.distributions.levelBuckets.map((item) => item.label)).toEqual([
      "13及以下",
      "13+",
      "14",
      "14+",
      "15",
      "15+",
    ]);
    expect(report.distributions.ratingDistribution.map((item) => item.label)).toEqual([
      "AAA及以下",
      "S",
      "S+",
      "SS",
      "SS+",
      "SSS",
      "SSS+",
    ]);
    expect(report.distributions.ratingDistribution[0].count).toBe(1);
    expect(report.snapshot).toMatchObject({
      fcCount: 1,
      ajCount: 1,
      ajcCount: 1,
      theoreticalCount: 1,
    });
    expect(report.snapshot.theoreticalScores[0].score).toBe(1_010_000);
  });

  it("计算单次最大跳分时要求先前成绩大于 0", () => {
    const broken = score({
      songId: 30,
      levelIndex: 3,
      score: 0,
      uploadTime: "2025-12-30T00:00:00Z",
      uploadDate: "2025-12-30",
    });
    const before = score({
      songId: 31,
      levelIndex: 3,
      score: 900_000,
      uploadTime: "2025-12-31T00:00:00Z",
      uploadDate: "2025-12-31",
    });
    const after = score({
      songId: 31,
      levelIndex: 3,
      score: 1_005_785,
      uploadTime: "2026-06-01T00:00:00Z",
      uploadDate: "2026-06-01",
    });
    const report = buildAnnualReport(
      input({
        scores: [after],
        histories: [
          { songId: 30, levelIndex: 3, entries: [broken, score({ songId: 30, levelIndex: 3, score: 1_010_000, uploadTime: "2026-02-01T00:00:00Z", uploadDate: "2026-02-01" })] },
          { songId: 31, levelIndex: 3, entries: [before, after] },
        ],
      }),
    );
    expect(report.highlights.maxScoreJump).toMatchObject({
      songId: 31,
      fromScore: 900_000,
      toScore: 1_005_785,
      scoreDelta: 105_785,
      date: "2026-06-01",
    });
  });

  it("连续游玩按历史中相邻的同曲记录统计，而不是连续日期", () => {
    const make = (songId: number, day: string, time: string, value: number) =>
      score({
        songId,
        levelIndex: 3,
        score: value,
        playTime: `${day}T${time}:00Z`,
        playDate: day,
        uploadTime: `${day}T${time}:00Z`,
        uploadDate: day,
      });
    const a = [
      make(40, "2026-01-01", "08:00", 980_000),
      make(40, "2026-01-02", "08:00", 985_000),
      make(40, "2026-01-03", "08:00", 990_000),
    ];
    const b = [
      make(41, "2026-01-01", "09:00", 970_000),
      make(41, "2026-01-02", "09:00", 971_000),
      make(41, "2026-02-01", "10:00", 972_000),
      make(41, "2026-02-01", "10:05", 973_000),
      make(41, "2026-02-01", "10:10", 974_000),
    ];
    const b30 = [includeScore(50, 4)];
    const n20 = [includeScore(51, 4)];
    const report = buildAnnualReport(
      input({
        scores: [...a, ...b, ...b30, ...n20],
        histories: [
          { songId: 40, levelIndex: 3, entries: a },
          { songId: 41, levelIndex: 3, entries: b },
        ],
        best30: b30,
        newBest20: n20,
      }),
    );
    expect(report.annualCollection.mostPlayed?.songId).toBe(41);
    expect(report.annualCollection.mostPlayed?.playCount).toBe(5);
    expect(report.annualCollection.mostConsecutive?.songId).toBe(41);
    expect(report.annualCollection.mostConsecutive?.consecutiveCount).toBe(2);
    expect(
      report.annualCollection.searchableSongs.find((item) => item.songId === 40)?.consecutiveCount,
    ).toBe(0);
    expect(report.ratingTable.best30).toHaveLength(1);
    expect(report.ratingTable.newBest20).toHaveLength(1);
  });
});

function includeScore(songId: number, levelIndex: number) {
  return score({ songId, levelIndex, score: 1_000_000, rating: 300 });
}

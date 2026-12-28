import { describe, expect, it } from "vitest";
import {
  mergeScoreLists,
  normalizeHeatmap,
  normalizeScore,
  parseLevelValue,
} from "../server/services/normalizer";

describe("数据标准化", () => {
  it("区分 play_time、upload_time 与 last_played_time", () => {
    const score = normalizeScore(
      {
        id: 1,
        level: "14+",
        level_index: 3,
        score: 1_005_000,
        rating: 300,
        clear: "absolute",
        full_combo: "alljustice",
        rank: "ssp",
        play_time: "2026-12-26T16:30:00Z",
        upload_time: "2026-12-27T01:00:00Z",
        last_played_time: "2026-12-27T00:30:00Z",
      },
      new Map(),
      { timezone: "Asia/Shanghai" },
    );
    expect(score).toMatchObject({
      playTime: "2026-12-26T16:30:00.000Z",
      uploadTime: "2026-12-27T01:00:00.000Z",
      lastPlayedTime: "2026-12-27T00:30:00.000Z",
      playDate: "2026-12-27",
      uploadDate: "2026-12-27",
      rank: "SS+",
      clear: "absolute",
    });
  });

  it("合并简化成绩时不覆盖完整成绩的分数与 Rating", () => {
    const rich = normalizeScore(
      {
        id: 2,
        level: "13+",
        level_index: 3,
        score: 1_000_000,
        rating: 290.1,
        rank: "ss",
        upload_time: "2026-05-01T00:00:00Z",
      },
      new Map(),
      { timezone: "UTC" },
    )!;
    const sparse = normalizeScore(
      {
        id: 2,
        level: "13+",
        level_index: 3,
        clear: "clear",
        last_played_time: "2026-12-01T10:00:00Z",
      },
      new Map(),
      { timezone: "UTC", simplified: true },
    )!;
    const [merged] = mergeScoreLists([rich], [sparse]);
    expect(merged.score).toBe(1_000_000);
    expect(merged.rating).toBe(290.1);
    expect(merged.lastPlayedTimeSimplified).toBe("2026-12-01T10:00:00.000Z");
    expect(merged.lastPlayedTime).toBeNull();
  });

  it("解析定数并过滤热力图中的无效日期", () => {
    expect(parseLevelValue("14+")).toBe(14.5);
    expect(parseLevelValue("13.7")).toBe(13.7);
    expect(parseLevelValue("??")).toBeNull();
    expect(
      normalizeHeatmap({
        "2026-01-02": "3",
        "2026-01-01": 2,
        invalid: 99,
        "2026-01-03": null,
      }),
    ).toEqual([
      { date: "2026-01-01", count: 2 },
      { date: "2026-01-02", count: 3 },
    ]);
  });
});

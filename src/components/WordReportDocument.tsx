import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { EChartsOption } from "echarts";
import {
  Award,
  CalendarDays,
  Check,
  Crown,
  Disc3,
  Flame,
  Gauge,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  Music2,
  Search,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Waves,
  X,
  Zap,
} from "lucide-react";
import bgImage from "../../BG.PNG";
import type {
  AnnualTrackStat,
  DifficultyStat,
  HeatmapDay,
  RatingBucketStat,
  ReportData,
  ScoreRecord,
} from "../../shared/report";
import { EChart } from "./EChart";
import {
  formatInteger,
  formatPercent,
  formatRating,
  formatScore,
  formatShortDate,
  fullComboLabel,
} from "../lib/format";

interface WordReportDocumentProps {
  report: ReportData;
  exportMode?: boolean;
  className?: string;
}

interface SectionProps {
  id: string;
  label: string;
  index?: string;
  children: ReactNode;
  exportMode: boolean;
  className?: string;
}

function Section({ id, label, index, children, exportMode, className = "" }: SectionProps) {
  const props = {
    id,
    "data-export-section": id,
    "data-section-label": label,
    className: `wr-section ${className}`,
  };
  if (exportMode) return <section {...props}>{children}</section>;
  return (
    <motion.section
      {...props}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.06 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.section>
  );
}

function SectionHeader({
  index,
  kicker,
  title,
  side,
}: {
  index?: string;
  kicker: string;
  title: string;
  side?: ReactNode;
}) {
  return (
    <header className="wr-head">
      {index ? <span className="wr-index">{index}</span> : null}
      <div>
        <small>{kicker}</small>
        <h2>{title}</h2>
      </div>
      {side ? <div className="wr-head-side">{side}</div> : null}
    </header>
  );
}

export function WordReportDocument({
  report,
  exportMode = false,
  className = "",
}: WordReportDocumentProps) {
  return (
    <article
      className={`word-report ${report.dataQuality.demo ? "is-demo" : ""} ${
        exportMode ? "is-export" : ""
      } ${className}`}
      style={{ "--cover-bg": `url("${bgImage}")` } as CSSProperties}
    >
      {report.dataQuality.demo ? (
        <div className="wr-demo-banner">DEMO · 合成演示数据 · 不代表真实玩家成绩</div>
      ) : null}

      <CoverSection report={report} exportMode={exportMode} />

      <div className="wr-body">
        <Rhythm2026Section report={report} exportMode={exportMode} />
        <ScoreMapSection report={report} exportMode={exportMode} />
        <HighlightsSection report={report} exportMode={exportMode} />
        <HabitsSection report={report} exportMode={exportMode} />
        <CollectionSection report={report} exportMode={exportMode} />
      </div>
    </article>
  );
}

function CoverSection({ report, exportMode }: { report: ReportData; exportMode: boolean }) {
  const { player, annual, viewer } = report;
  const previous = player.previousYearLevel;
  return (
    <Section id="cover" label="年度封面" exportMode={exportMode} className="wr-cover">
      <div className="wr-cover-shade" />
      <div className="wr-cover-top">
        <span>CHUNITHM {report.dataQuality.reportYear}</span>
        <span>
          {viewer.username ? `LXNS · ${viewer.username}` : "LXNS OFFICIAL DATA"}
        </span>
      </div>
      <div className="wr-cover-main">
        <TrophyBadge trophy={player.trophy} />
        <div className="wr-player-id">
          <h1>{player.name}</h1>
        </div>
        <div className="wr-cover-rating">
          <small>CURRENT RATING</small>
          <strong>{formatRating(player.rating)}</strong>
        </div>
        <div className="wr-cover-facts">
          <div>
            <span>等级</span>
            <b>
              {previous !== null ? <small>2025 Lv.{previous}</small> : null}
              {previous !== null ? <i>→</i> : null}
              <strong>Lv.{player.totalLevel}</strong>
            </b>
          </div>
          <div>
            <span>OVER POWER</span>
            <b>{formatRating(player.overPower, 2)}</b>
          </div>
          <div>
            <span>年度上传记录</span>
            <b>{formatInteger(annual.uploadRecordCount)} <i>条</i></b>
          </div>
        </div>
      </div>
      <div className="wr-cover-foot">
        <span>{report.dataQuality.reportYear} ANNUAL REPORT</span>
        <span>{report.epithet.subtitle.split("·")[0].trim()}</span>
      </div>
    </Section>
  );
}

function TrophyBadge({ trophy }: { report?: ReportData; trophy: ReportData["player"]["trophy"] }) {
  const tone = (trophy.color ?? "normal").toLowerCase();
  return (
    <div className={`wr-trophy tone-${tone}`}>
      {tone === "image" && trophy.id ? (
        <img src={`/api/assets/trophy/${trophy.id}`} alt="" />
      ) : (
        <Crown size={16} />
      )}
      <span>{trophy.name ?? "当前装备称号"}</span>
    </div>
  );
}

function Rhythm2026Section({ report, exportMode }: { report: ReportData; exportMode: boolean }) {
  const { annual, habits } = report;
  const points = annual.ratingPoints;
  const option: EChartsOption = {
    animationDuration: 800,
    grid: {
      left: exportMode ? 58 : 44,
      right: 14,
      top: exportMode ? 12 : 18,
      bottom: exportMode ? 26 : 28,
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: "rgba(8,11,26,.96)",
      borderColor: "rgba(113,246,255,.35)",
      textStyle: { color: "#f5f7ff", fontSize: 11 },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: points.map((point) => point.date),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "rgba(160,176,220,.22)" } },
      axisLabel: {
        color: "#8f9dbd",
        fontSize: exportMode ? 12 : 9,
        interval: Math.max(0, Math.ceil(points.length / 5) - 1),
        formatter: (value: string) => value.slice(5),
      },
    },
    yAxis: {
      type: "value",
      scale: true,
      axisLabel: { color: "#8f9dbd", fontSize: exportMode ? 11.5 : 9 },
      splitLine: { lineStyle: { color: "rgba(160,176,220,.09)", type: "dashed" } },
    },
    series: [
      {
        type: "line",
        data: points.map((point) => point.rating),
        smooth: 0.34,
        showSymbol: points.length <= 12,
        symbolSize: 6,
        lineStyle: { color: "#62f5ff", width: 2.4 },
        itemStyle: { color: "#f4ffff", borderColor: "#62f5ff", borderWidth: 2 },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: "rgba(98,245,255,.34)" },
              { offset: 1, color: "rgba(98,245,255,0)" },
            ],
          },
        },
      },
    ],
  };

  return (
    <Section id="rhythm2026" label="我的 2026 与 Rating" index="01" exportMode={exportMode}>
      <SectionHeader
        index="01"
        kicker="MY 2026 · RATING"
        title="我的 2026"
        side={
          annual.rating ? (
            <span className={`wr-trend-chip ${annual.rating.delta < 0 ? "down" : ""}`}>
              Rating {annual.rating.start.toFixed(2)} → {annual.rating.end.toFixed(2)}
              <b>{annual.rating.delta >= 0 ? "+" : ""}{annual.rating.delta.toFixed(2)}</b>
            </span>
          ) : null
        }
      />
      <div className="wr-metric-row">
        <MetricTile
          icon={<CalendarDays />}
          label="年度上传记录"
          value={formatInteger(annual.uploadRecordCount)}
          suffix="条"
        />
        <MetricTile
          icon={<Flame />}
          label="活跃上传日期"
          value={formatInteger(annual.activeUploadDays)}
          suffix="天"
        />
        <MetricTile
          icon={<Star />}
          label="活跃上传月份"
          value={annual.peakUploadMonth ? `${annual.peakUploadMonth.month}月` : "—"}
          suffix={annual.peakUploadMonth ? `${annual.peakUploadMonth.count} 条` : ""}
        />
      </div>
      <div className="wr-rhythm-grid">
        <div className="wr-subpanel wr-heatmap-panel">
          <Subhead title="成绩上传热力图" meta={`${report.dataQuality.reportYear}`} />
          {habits.heatmapAvailable ? (
            <HeatmapCalendar year={report.dataQuality.reportYear} days={habits.heatmap} />
          ) : (
            <SimpleEmpty text="热力图未返回" />
          )}
        </div>
        <div className="wr-subpanel wr-rating-panel">
          <Subhead
            title="Rating 曲线"
            meta={annual.rating ? `${annual.rating.firstDate} — ${annual.rating.lastDate}` : ""}
          />
          {points.length > 0 ? (
            <EChart option={option} height={exportMode ? 142 : 220} exportMode={exportMode} />
          ) : (
            <SimpleEmpty text="Rating 趋势未返回" />
          )}
        </div>
      </div>
    </Section>
  );
}

function MetricTile({
  icon,
  label,
  value,
  suffix,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  suffix: string;
}) {
  return (
    <div className="wr-metric-tile">
      <span>{icon}</span>
      <div>
        <small>{label}</small>
        <b>{value}<i>{suffix}</i></b>
      </div>
    </div>
  );
}

function Subhead({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="wr-subhead">
      <h3>{title}</h3>
      {meta ? <span>{meta}</span> : null}
    </div>
  );
}

function ScoreMapSection({ report, exportMode }: { report: ReportData; exportMode: boolean }) {
  const { levelBuckets, ratingDistribution } = report.distributions;
  const levelOption: EChartsOption = {
    animationDuration: 700,
    grid: {
      left: 68,
      right: 18,
      top: 8,
      bottom: exportMode ? 20 : 18,
    },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: {
      type: "value",
      axisLabel: { color: "#8f9dbd", fontSize: exportMode ? 12 : 8 },
      splitLine: { lineStyle: { color: "rgba(160,176,220,.09)", type: "dashed" } },
    },
    yAxis: {
      type: "category",
      data: levelBuckets.map((item) => item.label),
      axisLabel: { color: "#aeb9d5", fontSize: exportMode ? 12 : 9, interval: 0 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: "bar",
        barWidth: exportMode ? 9 : 10,
        data: levelBuckets.map((item, index) => ({
          value: item.count,
          itemStyle: {
            color: ["#68738d", "#55c6ff", "#62f5ff", "#8e7dff", "#ff68ca", "#ffe36b"][index],
            borderRadius: 6,
          },
        })),
      },
    ],
  };
  const maxRatingCount = Math.max(1, ...ratingDistribution.map((item) => item.count));

  return (
    <Section id="score-map" label="我的成绩版图" index="03" exportMode={exportMode}>
      <SectionHeader index="03" kicker="SCORE MAP" title="我的成绩版图" />
      <div className="wr-score-charts is-single">
        <div className="wr-subpanel">
          <Subhead title="定数区间分布" meta={`${report.snapshot.scoreCount} 条成绩`} />
          <EChart option={levelOption} height={exportMode ? 160 : 260} exportMode={exportMode} />
        </div>
      </div>

      <div className="wr-rating-dist">
        <div className="wr-rating-bars">
          <Subhead title="评级分布" />
          {ratingDistribution.map((item) => (
            <RatingBucketBar key={item.id} item={item} max={maxRatingCount} />
          ))}
        </div>
        <div className="wr-combo-panel">
          <Subhead title="全连成绩" />
          <div className="wr-combo-counts">
            <ComboCount label="FC" value={report.snapshot.fcCount} />
            <ComboCount label="AJ" value={report.snapshot.ajCount} />
            <ComboCount label="AJC" value={report.snapshot.ajcCount} />
          </div>
        </div>
      </div>

    </Section>
  );
}

function RatingBucketBar({ item, max }: { item: RatingBucketStat; max: number }) {
  return (
    <div className="wr-rating-bucket">
      <span>{item.label}</span>
      <div><i style={{ width: `${Math.max(item.count > 0 ? 6 : 0, (item.count / max) * 100)}%` }} /></div>
      <b>{item.count}</b>
    </div>
  );
}

function ComboCount({ label, value }: { label: string; value: number }) {
  return (
    <div className={`wr-combo-count combo-${label.toLowerCase()}`}>
      <span>{label}</span>
      <b>{formatInteger(value)}</b>
    </div>
  );
}

function HabitsSection({ report, exportMode }: { report: ReportData; exportMode: boolean }) {
  const { genres, bpm } = report.habits;
  const colors = ["#62f5ff", "#ff68ca", "#a992ff", "#ffe36b", "#a8f777", "#ff9b6a", "#5b8eff"];
  const genreOption: EChartsOption = {
    animationDuration: 700,
    tooltip: { trigger: "item", formatter: "{b}<br/>{c} 条 · {d}%" },
    series: [
      {
        type: "pie",
        radius: ["50%", "76%"],
        center: ["50%", "50%"],
        padAngle: 2,
        label: { show: false },
        itemStyle: { borderRadius: 5 },
        data: genres.map((item, index) => ({
          name: item.genre,
          value: item.count,
          itemStyle: { color: colors[index % colors.length] },
        })),
      },
    ],
  };
  const bpmOption: EChartsOption = {
    animationDuration: 700,
    grid: {
      left: exportMode ? 78 : 55,
      right: 12,
      top: exportMode ? 6 : 8,
      bottom: exportMode ? 20 : 20,
    },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: {
      type: "value",
      axisLabel: { color: "#8f9dbd", fontSize: exportMode ? 13 : 8 },
      splitLine: { lineStyle: { color: "rgba(160,176,220,.09)", type: "dashed" } },
    },
    yAxis: {
      type: "category",
      data: bpm.map((item) => item.range),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: "#aeb9d5", fontSize: exportMode ? 13 : 8, interval: 0 },
    },
    series: [
      {
        type: "bar",
        barWidth: 9,
        data: bpm.map((item) => item.count),
        itemStyle: { color: "#7d6dff", borderRadius: 6 },
      },
    ],
  };
  return (
    <Section id="habits" label="我的音游习惯" index="05" exportMode={exportMode}>
      <SectionHeader index="05" kicker="MUSIC HABITS" title="曲风与 BPM 偏好" />
      <div className="wr-habit-grid">
        <div className="wr-subpanel">
          <Subhead title="曲目类型偏好" />
          <div className="wr-genre-layout">
            {genres.length > 0 ? (
              <EChart option={genreOption} height={exportMode ? 88 : 190} exportMode={exportMode} />
            ) : (
              <SimpleEmpty text="曲风数据未返回" />
            )}
            <div className="wr-genre-legend">
              {genres.map((item, index) => (
                <div key={item.genre}>
                  <i style={{ background: colors[index % colors.length] }} />
                  <span>{item.genre}</span>
                  <b>{item.count}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="wr-subpanel">
          <Subhead title="BPM 偏好" />
          <EChart option={bpmOption} height={exportMode ? 110 : 210} exportMode={exportMode} />
        </div>
      </div>
    </Section>
  );
}

function HighlightsSection({ report, exportMode }: { report: ReportData; exportMode: boolean }) {
  const { highlights, snapshot, ratingTable } = report;
  const multipleTheory = snapshot.theoreticalCount > 1;
  return (
    <Section id="highlights" label="年度高光" index="04" exportMode={exportMode}>
      <SectionHeader index="04" kicker="HIGHLIGHTS" title="年度高光" />
      <div className="wr-highlight-grid">
        {multipleTheory ? (
          <TheoryCarousel scores={snapshot.theoreticalScores} exportMode={exportMode} />
        ) : (
          <HighlightCard
            tone="cyan"
            icon={<Trophy />}
            label="最高分"
            score={highlights.bestScore}
            primary={(score) => formatScore(score.score)}
            secondary={(score) => `${score.rank ?? "—"} · ${score.level}`}
          />
        )}
        <HighlightCard
          tone="magenta"
          icon={<Zap />}
          label="最高单曲 Rating"
          score={highlights.bestRating}
          primary={(score) => formatRating(score.rating, 2)}
          secondary={(score) => `${formatScore(score.score)} · ${score.level}`}
        />
        <MaxJumpCard jump={highlights.maxScoreJump} />
      </div>
      <RatingComposition
        best30={ratingTable.best30}
        newBest20={ratingTable.newBest20}
        exportMode={exportMode}
      />
    </Section>
  );
}

function HighlightCard({
  tone,
  icon,
  label,
  score,
  primary,
  secondary,
}: {
  tone: string;
  icon: ReactNode;
  label: string;
  score: ScoreRecord | null;
  primary: (score: ScoreRecord) => string;
  secondary: (score: ScoreRecord) => string;
}) {
  return (
    <div className={`wr-highlight-card tone-${tone}`}>
      {score ? <img src={score.coverUrl} alt="" loading="eager" /> : <div className="wr-art-empty"><ImageIcon /></div>}
      <div className="wr-highlight-shade" />
      <span className="wr-highlight-icon">{icon}</span>
      <div className="wr-highlight-copy">
        <small>{label}</small>
        <strong>{score ? primary(score) : "—"}</strong>
        <b>{score?.title ?? "暂无成绩"}</b>
        <span>{score ? secondary(score) : ""}</span>
      </div>
    </div>
  );
}

function TheoryCarousel({ scores, exportMode }: { scores: ScoreRecord[]; exportMode: boolean }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (exportMode || scores.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % scores.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [exportMode, scores.length]);
  const activeIndex = exportMode ? 0 : index % Math.max(1, scores.length);
  const names = scores.map((score) => `《${score.title}》`);
  const nameLimit = exportMode ? 2 : 4;
  const displayedNames =
    names.length > nameLimit ? `${names.slice(0, nameLimit).join("")}……` : names.join("");
  return (
    <div className="wr-theory-card">
      <div className="wr-theory-copy">
        <span className="wr-highlight-icon"><Sparkles /></span>
        <small>理论值</small>
        <p>
          你在 {displayedNames} 等 <b>{scores.length}</b> 首曲目中取得了理论值！
        </p>
        {!exportMode && scores.length > 1 ? (
          <div className="wr-theory-dots">
            {scores.slice(0, 12).map((score, dotIndex) => (
              <button
                key={score.key}
                className={dotIndex === activeIndex ? "active" : ""}
                onClick={() => setIndex(dotIndex)}
                aria-label={`查看 ${score.title}`}
              />
            ))}
          </div>
        ) : null}
      </div>
      <div className="wr-theory-stage">
        {scores.map((score, scoreIndex) => (
          <img
            key={score.key}
            src={score.coverUrl}
            alt={score.title}
            loading="eager"
            className={scoreIndex === activeIndex ? "active" : ""}
          />
        ))}
        <div className="wr-theory-stack" aria-hidden="true">
          {scores
            .filter((_, scoreIndex) => scoreIndex !== activeIndex)
            .slice(0, 3)
            .map((score) => <i key={score.key} style={{ backgroundImage: `url("${score.coverUrl}")` }} />)}
        </div>
      </div>
    </div>
  );
}

function MaxJumpCard({ jump }: { jump: ReportData["highlights"]["maxScoreJump"] }) {
  if (!jump) {
    return (
      <div className="wr-jump-card is-empty">
        <span className="wr-highlight-icon"><TrendingUp /></span>
        <small>单曲最大跳分</small>
        <strong>—</strong>
        <p>今年没有可比较的成绩记录</p>
      </div>
    );
  }
  return (
    <div className="wr-jump-card">
      <img src={jump.coverUrl} alt="" loading="eager" />
      <div className="wr-highlight-shade" />
      <span className="wr-highlight-icon"><TrendingUp /></span>
      <div className="wr-highlight-copy">
        <small>单曲最大跳分</small>
        <strong>+{formatInteger(jump.scoreDelta)}</strong>
        <b>{jump.title}</b>
        <span>{formatScore(jump.fromScore)} → {formatScore(jump.toScore)} · {jump.level}</span>
      </div>
    </div>
  );
}

function RatingComposition({
  best30,
  newBest20,
  exportMode,
}: {
  best30: ScoreRecord[];
  newBest20: ScoreRecord[];
  exportMode: boolean;
}) {
  const columns = exportMode
    ? [
        { group: "B30", offset: 0, items: best30.slice(0, 10) },
        { group: "N20", offset: 0, items: newBest20.slice(0, 10) },
      ]
    : [
        { group: "B30", offset: 0, items: best30.slice(0, 10) },
        { group: "B30", offset: 10, items: best30.slice(10, 20) },
        { group: "B30", offset: 20, items: best30.slice(20, 30) },
        { group: "N20", offset: 0, items: newBest20.slice(0, 10) },
        { group: "N20", offset: 10, items: newBest20.slice(10, 20) },
      ];
  return (
    <div className="wr-composition">
      <div className="wr-composition-head">
        <div>
          <small>CURRENT RATING TABLE</small>
          <h3>当前分表（B30 + N20）</h3>
        </div>
        <span>{exportMode ? "B30 / N20 各显示前 10 首" : "OAuth 当前版本"}</span>
      </div>
      <div className="wr-composition-grid">
        {columns.map((column, columnIndex) => (
          <div className={`wr-table-column ${column.group === "N20" ? "is-new" : ""}`} key={`${column.group}:${column.offset}`}>
            <div className="wr-table-column-head">
              <b>{column.group}</b>
              <span>#{column.offset + 1}–{column.offset + column.items.length}</span>
            </div>
            <div className="wr-table-rows">
              {Array.from({ length: 10 }, (_, rowIndex) => {
                const item = column.items[rowIndex];
                if (!item) return <div className="wr-table-placeholder" key={`empty-${columnIndex}-${rowIndex}`} />;
                return <ScoreMiniRow key={item.key} score={item} position={column.offset + rowIndex + 1} />
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScoreMiniRow({ score, position }: { score: ScoreRecord; position: number }) {
  return (
    <div className="wr-score-row">
      <span className="wr-row-pos">{String(position).padStart(2, "0")}</span>
      <img src={score.coverUrl} alt="" loading="eager" />
      <div className="wr-row-title">
        <b title={score.title}>{score.title}</b>
        <small>{score.level} · {score.genre}</small>
      </div>
      <div className="wr-row-number">
        <b><i>SCORE</i>{formatScore(score.score)}</b>
        <small><i>RATING</i>{formatRating(score.rating, 2)}</small>
      </div>
    </div>
  );
}

function CollectionSection({ report, exportMode }: { report: ReportData; exportMode: boolean }) {
  const { mostPlayed, mostConsecutive, searchableSongs } = report.annualCollection;
  return (
    <Section id="collection" label="年度曲目收藏" index="06" exportMode={exportMode}>
      <SectionHeader index="06" kicker="SONG COLLECTION" title="年度曲目收藏" />
      <div className="wr-collection-grid">
        <AnnualTrackCard
          label="今年游玩次数最多的乐曲"
          stat={mostPlayed}
          metric={mostPlayed ? `${formatInteger(mostPlayed.playCount)} 次` : "— 次"}
          note={mostPlayed ? `${mostPlayed.level ?? "—"} · ${mostPlayed.rank ?? "—"}` : "暂无记录"}
          icon={<Flame />}
          tone="cyan"
        />
        <AnnualTrackCard
          label="今年连续游玩次数最多的乐曲"
          stat={mostConsecutive}
          metric={mostConsecutive ? `连续游玩 ${formatInteger(mostConsecutive.consecutiveCount)} 次` : "— 次"}
          note={mostConsecutive ? `共 ${formatInteger(mostConsecutive.playCount)} 次游玩` : "暂无记录"}
          icon={<CalendarDays />}
          tone="magenta"
        />
        <FavoriteSongCard
          songs={searchableSongs}
          exportMode={exportMode}
          storageKey={`chunithm_favorite_${report.dataQuality.reportYear}_${
            report.player.friendCode ?? report.player.name
          }`}
        />
      </div>
    </Section>
  );
}

function AnnualTrackCard({
  label,
  stat,
  metric,
  note,
  icon,
  tone,
}: {
  label: string;
  stat: AnnualTrackStat | null;
  metric: string;
  note: string;
  icon: ReactNode;
  tone: "cyan" | "magenta";
}) {
  return (
    <article className={`wr-track-card wr-track-${tone}`}>
      <div className="wr-track-art">
        {stat ? <img src={stat.coverUrl} alt="" loading="eager" /> : <div className="wr-track-empty-art"><HelpCircle /></div>}
        <div className="wr-track-shade" />
        <span className="wr-track-icon">{icon}</span>
        <div className="wr-track-title">
          <small>{label}</small>
          <b>{stat?.title ?? "暂无记录"}</b>
          <span>{stat?.artist ?? ""}</span>
        </div>
      </div>
      <div className="wr-track-meta">
        <div>
          <span>今年记录</span>
          <strong>{metric}</strong>
        </div>
        <div className="wr-track-side">
          <span>{note}</span>
          {stat ? <b>{formatScore(stat.score)} · {formatRating(stat.rating, 2)}</b> : null}
        </div>
      </div>
    </article>
  );
}

function FavoriteSongCard({
  songs,
  exportMode,
  storageKey,
}: {
  songs: AnnualTrackStat[];
  exportMode: boolean;
  storageKey: string;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    try {
      const value = window.localStorage.getItem(storageKey);
      return value ? Number(value) || null : null;
    } catch {
      return null;
    }
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = songs.find((song) => song.songId === selectedId) ?? null;

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const pool = normalized
      ? songs.filter((song) =>
          `${song.title} ${song.artist} ${song.genre}`.toLowerCase().includes(normalized),
        ).sort(
          (a, b) =>
            Number(b.score !== null) - Number(a.score !== null) ||
            b.playCount - a.playCount ||
            (b.rating ?? -1) - (a.rating ?? -1) ||
            a.title.localeCompare(b.title, "ja"),
        )
      : [...songs].sort(
          (a, b) =>
            b.playCount - a.playCount ||
            (b.rating ?? -1) - (a.rating ?? -1) ||
            a.title.localeCompare(b.title, "ja"),
        );
    return pool.slice(0, 60);
  }, [query, songs]);

  const choose = (song: AnnualTrackStat) => {
    setSelectedId(song.songId);
    try {
      window.localStorage.setItem(storageKey, String(song.songId));
    } catch {
      // Storage may be unavailable in hardened browsers; the current selection still works.
    }
    setOpen(false);
  };

  const card = (
    <article className={`wr-track-card wr-favorite-card ${selected ? "has-selection" : ""}`}>
      <div className="wr-track-art">
        {selected ? (
          <img src={selected.coverUrl} alt="" loading="eager" />
        ) : (
          <div className="wr-question-art">
            <span>?</span>
          </div>
        )}
        <div className="wr-track-shade" />
        <span className="wr-track-icon"><Heart /></span>
        <div className="wr-track-title">
          <small>今年最喜欢的乐曲</small>
          <b>{selected ? selected.title : "点击选择你的最爱"}</b>
          <span>{selected ? selected.artist : "搜索曲名、艺术家或分类"}</span>
        </div>
      </div>
      <div className="wr-track-meta">
        <div>
          <span>游玩次数</span>
          <strong>{selected ? `${formatInteger(selected.playCount)} 次` : "? 次"}</strong>
        </div>
        <div className="wr-track-side">
          <span>{selected ? `${selected.level ?? "—"} · ${selected.rank ?? "—"}` : "尚未选择"}</span>
          <b>{selected ? formatScore(selected.score) : "分数 ?"}</b>
        </div>
      </div>
      {!exportMode ? (
        <button
          className="wr-favorite-trigger"
          onClick={() => {
            setQuery("");
            setOpen(true);
          }}
          aria-label="搜索并选择最喜欢的乐曲"
        />
      ) : null}
    </article>
  );

  return (
    <>
      {card}
      {open && !exportMode ? (
        <div className="wr-search-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
          <div
            className="wr-search-modal"
            role="dialog"
            aria-modal="true"
            aria-label="搜索最喜欢的乐曲"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="wr-search-head">
              <div>
                <small>FAVORITE TRACK</small>
                <h3>选择今年最喜欢的乐曲</h3>
              </div>
              <button onClick={() => setOpen(false)} aria-label="关闭搜索"><X size={19} /></button>
            </div>
            <label className="wr-search-input">
              <Search size={18} />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索曲名、艺术家或分类"
              />
              {query ? <button onClick={() => setQuery("")} aria-label="清空搜索"><X size={15} /></button> : null}
            </label>
            <div className="wr-search-results">
              {results.map((song) => (
                <button
                  key={song.songId}
                  className={song.songId === selectedId ? "selected" : ""}
                  onClick={() => choose(song)}
                >
                  <img src={song.coverUrl} alt="" loading="lazy" />
                  <span>
                    <b>{song.title}</b>
                    <small>{song.artist} · {song.genre}</small>
                  </span>
                  <i>{song.playCount} 次</i>
                  <em>{formatScore(song.score)}</em>
                  {song.songId === selectedId ? <Check size={16} /> : null}
                </button>
              ))}
              {results.length === 0 ? <p>没有找到匹配的曲目</p> : null}
            </div>
            <div className="wr-search-foot">{results.length} 首结果 · 选择后自动保存到本机</div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function HeatmapCalendar({ year, days }: { year: number; days: HeatmapDay[] }) {
  const countByDate = new Map(days.map((day) => [day.date, day.count]));
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year, 11, 31);
  const startOffset = (new Date(start).getUTCDay() + 6) % 7;
  const cells: Array<{ date: string | null; count: number }> = Array.from(
    { length: startOffset },
    () => ({ date: null, count: 0 }),
  );
  for (let time = start; time <= end; time += 24 * 60 * 60 * 1000) {
    const date = new Date(time).toISOString().slice(0, 10);
    cells.push({ date, count: countByDate.get(date) ?? 0 });
  }
  const level = (count: number) => {
    if (count <= 0) return 0;
    if (count <= 2) return 1;
    if (count <= 5) return 2;
    if (count <= 9) return 3;
    return 4;
  };
  return (
    <div className="wr-heatmap">
      <div className="wr-calendar-weekdays" aria-hidden="true">
        <span>一</span><span>三</span><span>五</span><span>日</span>
      </div>
      <div className="wr-calendar-grid" role="img" aria-label={`${year} 年成绩上传热力图`}>
        {cells.map((cell, index) =>
          cell.date ? (
            <i
              key={cell.date}
              data-level={level(cell.count)}
              title={`${cell.date}：${cell.count} 条`}
            />
          ) : (
            <i key={`blank-${index}`} data-level="empty" />
          ),
        )}
      </div>
    </div>
  );
}

function SimpleEmpty({ text }: { text: string }) {
  return (
    <div className="wr-simple-empty">
      <HelpCircle size={18} />
      <span>{text}</span>
    </div>
  );
}

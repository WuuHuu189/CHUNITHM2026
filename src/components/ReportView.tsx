import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Download, LogOut, Orbit, RefreshCw } from "lucide-react";
import type { ReportData, ReportSource } from "../../shared/report";
import { sourceLabel } from "../lib/format";
import { ExportModal } from "./ExportModal";
import { WordReportDocument } from "./WordReportDocument";

const SECTIONS = [
  { id: "cover", label: "年度封面", short: "封面" },
  { id: "rhythm2026", label: "我的 2026 与 Rating", short: "2026" },
  { id: "score-map", label: "我的成绩版图", short: "版图" },
  { id: "highlights", label: "年度高光", short: "高光" },
  { id: "habits", label: "我的音游习惯", short: "习惯" },
  { id: "collection", label: "年度曲目收藏", short: "收藏" },
];

interface ReportViewProps {
  report: ReportData;
  source: ReportSource;
  refreshing: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onLogout?: () => void;
}

export function ReportView({
  report,
  source,
  refreshing,
  onBack,
  onRefresh,
  onLogout,
}: ReportViewProps) {
  const [activeSection, setActiveSection] = useState("cover");
  const [exportOpen, setExportOpen] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = reportRef.current;
    if (!root) return;
    const sections = Array.from(root.querySelectorAll<HTMLElement>("[data-export-section]"));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target instanceof HTMLElement) {
          setActiveSection(visible.target.id);
        }
      },
      { rootMargin: "-25% 0px -58% 0px", threshold: [0.02, 0.15, 0.35] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  const scrollTo = (id: string) => {
    const element = document.getElementById(id);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveSection(id);
  };

  return (
    <div className="report-page">
      <header className="report-toolbar">
        <button className="toolbar-brand" onClick={onBack} aria-label="返回入口页">
          <span className="brand-glyph"><Orbit size={18} /></span>
          <span><b>CHUNITHM</b><small>{report.dataQuality.reportYear} ANNUAL REPORT</small></span>
        </button>
        <div className="toolbar-player">
          <span>{report.player.name}</span>
          <i>·</i>
          <small>{sourceLabel(source)}</small>
        </div>
        <div className="toolbar-actions">
          <button className="tool-action" onClick={onBack}>
            <ArrowLeft size={16} /><span>更换数据源</span>
          </button>
          <button className="tool-action" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw size={16} className={refreshing ? "spin" : ""} />
            <span>{refreshing ? "正在重新获取" : "刷新数据"}</span>
          </button>
          {onLogout && source === "oauth" ? (
            <button className="tool-action" onClick={onLogout}>
              <LogOut size={16} /><span>退出授权</span>
            </button>
          ) : null}
        </div>
      </header>

      <nav className="report-mobile-nav" aria-label="报告章节">
        {SECTIONS.map((section) => (
          <button
            key={section.id}
            className={activeSection === section.id ? "active" : ""}
            onClick={() => scrollTo(section.id)}
          >
            {section.short}
          </button>
        ))}
      </nav>

      <div className="report-layout">
        <aside className="report-side-nav" aria-label="报告章节导航">
          <span className="side-nav-label">ARCHIVE INDEX</span>
          <nav>
            {SECTIONS.map((section, index) => (
              <button
                key={section.id}
                className={activeSection === section.id ? "active" : ""}
                onClick={() => scrollTo(section.id)}
              >
                <span>{String(index).padStart(2, "0")}</span>
                <b>{section.label}</b>
                <ChevronRight size={14} />
              </button>
            ))}
          </nav>
          <div className="side-nav-note">
            <Download size={16} />
            <span>页面底部可生成并导出图片</span>
          </div>
        </aside>

        <main className="report-content" ref={reportRef}>
          <WordReportDocument report={report} />
        </main>
      </div>

      <section className="report-end-cta">
        <div>
          <small>REPORT COMPLETE</small>
          <h2>把这一页保存成图片</h2>
          <p>按 A4 宽度纵向长页排版，放大分表与关键数字，不包含按钮、导航或其他网页控件。</p>
        </div>
        <button onClick={() => setExportOpen(true)}>
          <Download size={19} />
          生成高清年度报告
        </button>
      </section>

      {exportOpen ? <ExportModal report={report} onClose={() => setExportOpen(false)} /> : null}
    </div>
  );
}

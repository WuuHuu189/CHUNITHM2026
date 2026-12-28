import { useCallback, useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import JSZip from "jszip";
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Layers3,
  LoaderCircle,
  Maximize2,
  ScanLine,
  X,
} from "lucide-react";
import type { ReportData } from "../../shared/report";
import { WordReportDocument } from "./WordReportDocument";

type ExportMode = "long" | "sections";
type ExportScale = 2 | 3;

interface SectionInfo {
  id: string;
  label: string;
}

interface ExportModalProps {
  report: ReportData;
  onClose: () => void;
}

export function ExportModal({ report, onClose }: ExportModalProps) {
  const [mode, setMode] = useState<ExportMode>("long");
  const [scale, setScale] = useState<ExportScale>(2);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [sections, setSections] = useState<SectionInfo[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const generationRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !exporting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [exporting, onClose]);

  useEffect(() => {
    if (!docRef.current) return;
    const found = Array.from(
      docRef.current.querySelectorAll<HTMLElement>("[data-export-section]"),
    ).map((element) => ({
      id: element.dataset.exportSection ?? element.id,
      label: element.dataset.sectionLabel ?? element.id,
    }));
    setSections(found);
  }, []);

  const getTargetNode = useCallback((selectedMode: ExportMode, index: number): HTMLElement | null => {
    if (!docRef.current) return null;
    if (selectedMode === "long") return docRef.current;
    const nodes = docRef.current.querySelectorAll<HTMLElement>("[data-export-section]");
    return nodes[index] ?? nodes[0] ?? null;
  }, []);

  const generatePreview = useCallback(
    async (selectedMode: ExportMode, index: number) => {
      const generation = ++generationRef.current;
      setPreviewing(true);
      setError(null);
      try {
        const node = getTargetNode(selectedMode, index);
        if (!node) throw new Error("报告渲染节点尚未准备好。");
        await waitForDocument(node);
        const dataUrl = await toPng(node, {
          pixelRatio: selectedMode === "long" ? 0.72 : 0.95,
          backgroundColor: "#070812",
          cacheBust: false,
          skipFonts: true,
          filter: (element) => !(element instanceof HTMLElement && element.dataset.exportIgnore === "true"),
        });
        if (generation !== generationRef.current) return;
        setPreviewUrl(dataUrl);
      } catch (cause) {
        if (generation !== generationRef.current) return;
        setError(cause instanceof Error ? cause.message : "预览生成失败。");
      } finally {
        if (generation === generationRef.current) setPreviewing(false);
      }
    },
    [getTargetNode],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void generatePreview(mode, sectionIndex);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [generatePreview, mode, sectionIndex]);

  const exportCurrent = async () => {
    if (!docRef.current || exporting) return;
    setExporting(true);
    setError(null);
    setProgress("正在准备高清渲染…");
    const safeName =
      report.player.name.replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) ||
      "player";
    const year = report.dataQuality.reportYear;
    try {
      if (mode === "long") {
        await waitForDocument(docRef.current);
        setProgress(`正在生成 ${scale}× A4 宽长页…`);
        await nextFrame();
        const dataUrl = await renderHighResolution(docRef.current, scale);
        downloadDataUrl(dataUrl, `chunithm-${year}-${safeName}-A4-long-${scale}x.png`);
        setProgress("A4 宽长页已生成并交给浏览器下载。");
      } else {
        const nodes = Array.from(
          docRef.current.querySelectorAll<HTMLElement>("[data-export-section]"),
        );
        if (nodes.length === 0) throw new Error("没有找到可导出的章节。");
        const zip = new JSZip();
        const folder = zip.folder(`chunithm-${year}-${safeName}-sections-${scale}x`);
        if (!folder) throw new Error("无法创建 ZIP 目录。");
        for (let index = 0; index < nodes.length; index += 1) {
          const node = nodes[index];
          const label = node.dataset.sectionLabel ?? `section-${index + 1}`;
          setProgress(`正在生成第 ${index + 1}/${nodes.length} 张：${label}…`);
          await waitForDocument(node);
          await nextFrame();
          const dataUrl = await renderHighResolution(node, scale);
          folder.file(`${String(index + 1).padStart(2, "0")}-${label}-${scale}x.png`, dataUrl.split(",")[1], {
            base64: true,
          });
        }
        setProgress("正在打包章节 PNG…");
        const blob = await zip.generateAsync({
          type: "blob",
          compression: "STORE",
          platform: "DOS",
        });
        downloadBlob(blob, `chunithm-${year}-${safeName}-sections-${scale}x.zip`);
        setProgress(`已打包 ${nodes.length} 张 ${scale}× 章节图。`);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "图片导出失败。";
      setError(
        message.includes("canvas") || message.includes("size") || message.includes("memory")
          ? `浏览器渲染空间不足：${message}。请改用“按章节导出”，或将缩放降为 2×。`
          : message,
      );
      setProgress("");
    } finally {
      setExporting(false);
    }
  };

  const activeSectionLabel = sections[sectionIndex]?.label ?? "章节";

  return (
    <div className="export-modal-backdrop" role="presentation">
      <div className="export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <header className="export-modal-header">
          <div>
            <span className="export-kicker"><ScanLine size={15} /> EXPORT STUDIO</span>
            <h2 id="export-title">导出高清年度报告</h2>
            <p>预览与下载均由独立报告组件生成，不包含按钮、导航或网页操作元素。</p>
          </div>
          <button className="modal-close" onClick={onClose} disabled={exporting} aria-label="关闭导出预览">
            <X size={21} />
          </button>
        </header>

        <div className="export-controls">
          <div className="control-group">
            <span>导出形态</span>
            <div className="segmented-control">
              <button className={mode === "long" ? "active" : ""} onClick={() => setMode("long")} disabled={exporting}>
                <Maximize2 size={15} /> A4 宽长页
              </button>
              <button className={mode === "sections" ? "active" : ""} onClick={() => setMode("sections")} disabled={exporting}>
                <Layers3 size={15} /> 按章节拆图
              </button>
            </div>
          </div>
          <div className="control-group">
            <span>清晰度</span>
            <div className="segmented-control compact">
              {([2, 3] as ExportScale[]).map((value) => (
                <button key={value} className={scale === value ? "active" : ""} onClick={() => setScale(value)} disabled={exporting}>
                  {value}×
                </button>
              ))}
            </div>
          </div>
        </div>

        {mode === "sections" && sections.length > 0 ? (
          <div className="section-picker" aria-label="选择预览章节">
            {sections.map((section, index) => (
              <button
                key={section.id}
                className={sectionIndex === index ? "active" : ""}
                onClick={() => setSectionIndex(index)}
                disabled={exporting}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                {section.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="export-preview-shell">
          <div className="preview-meta">
            <span><ImageIcon size={15} /> {mode === "long" ? "A4 宽度纵向长页" : `章节预览 · ${activeSectionLabel}`}</span>
            <span>{mode === "long" ? "2× 2480×4800 · 3× 3720×7200" : "PNG 自动打包为 ZIP"}</span>
          </div>
          <div className="preview-window">
            {previewing ? (
              <div className="preview-loading"><LoaderCircle className="spin" size={28} /><span>正在生成导出预览…</span></div>
            ) : previewUrl ? (
              <img className={mode === "long" ? "long-preview" : "section-preview"} src={previewUrl} alt="导出效果预览" />
            ) : (
              <div className="preview-loading"><span>暂无预览</span></div>
            )}
          </div>
          {error ? <div className="export-error" role="alert">{error}</div> : null}
          {progress ? (
            <div className="export-progress" role="status">
              {exporting ? <LoaderCircle className="spin" size={16} /> : <CheckCircle2 size={16} />}
              <span>{progress}</span>
            </div>
          ) : null}
        </div>

        <footer className="export-modal-footer">
          <div>
            <b>{mode === "long" ? "A4 宽度高清长页" : `分章 PNG · 共 ${sections.length || 6} 张`}</b>
            <span>{scale}× 像素倍率 · {report.dataQuality.demo ? "保留 DEMO 水印" : "不含界面控件"}</span>
          </div>
          <button className="export-download-button" onClick={exportCurrent} disabled={exporting || previewing}>
            {exporting ? <LoaderCircle className="spin" size={18} /> : <Download size={18} />}
            {exporting ? "正在生成…" : mode === "long" ? `下载 ${scale}× A4 长页 PNG` : `下载 ${scale}× 分章 ZIP`}
          </button>
        </footer>

        <div className="export-stage" aria-hidden="true">
          <div ref={docRef} className="export-doc-wrap">
            <WordReportDocument report={report} exportMode className="word-export-root" />
          </div>
        </div>
      </div>
    </div>
  );
}

async function renderHighResolution(node: HTMLElement, pixelRatio: number): Promise<string> {
  return toPng(node, {
    pixelRatio,
    backgroundColor: "#070812",
    cacheBust: false,
    skipFonts: true,
    filter: (element) => !(element instanceof HTMLElement && element.dataset.exportIgnore === "true"),
  });
}

async function waitForDocument(node: HTMLElement): Promise<void> {
  if (document.fonts?.ready) await document.fonts.ready;
  const images = Array.from(node.querySelectorAll("img"));
  await Promise.all(
    images.map(async (image) => {
      if (image.complete && image.naturalWidth > 0) {
        try {
          await image.decode();
        } catch {
          // The official asset proxy may have returned a placeholder; rendering can continue.
        }
        return;
      }
      await new Promise<void>((resolve) => {
        const finish = () => resolve();
        image.addEventListener("load", finish, { once: true });
        image.addEventListener("error", finish, { once: true });
        window.setTimeout(finish, 8000);
      });
    }),
  );
  await nextFrame();
  await nextFrame();
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}

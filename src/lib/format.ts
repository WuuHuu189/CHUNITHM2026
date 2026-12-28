export function formatInteger(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

export function formatRating(value: number | null | undefined, digits?: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const resolvedDigits = digits ?? (Number.isInteger(value) ? 0 : 2);
  return value.toFixed(resolvedDigits);
}

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("en-US");
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function signed(value: number | null | undefined, digits?: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const resolvedDigits = digits ?? (Number.isInteger(value) ? 0 : 2);
  return `${value >= 0 ? "+" : ""}${value.toFixed(resolvedDigits)}`;
}

export function formatShortDate(date: string | null | undefined): string {
  if (!date) return "—";
  return date.slice(5).replace("-", ".");
}

export function formatGeneratedAt(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function difficultyTone(levelIndex: number): string {
  return ["#59c879", "#f5b84d", "#ff6c6c", "#d77cff", "#18141f", "#55d9ff"][levelIndex] ?? "#8791ad";
}

export function fullComboLabel(value: string | null): string {
  if (value === "alljusticecritical") return "AJC";
  if (value === "alljustice") return "AJ";
  if (value === "fullcombo") return "FC";
  return "";
}

export function clearLabel(value: string): string {
  const labels: Record<string, string> = {
    catastrophy: "CATASTROPHY",
    absolute: "ABSOLUTE",
    brave: "BRAVE",
    hard: "HARD",
    clear: "CLEAR",
    failed: "FAILED",
    unknown: "—",
  };
  return labels[value] ?? value.toUpperCase();
}

export function sourceLabel(source: string): string {
  if (source === "oauth") return "OAuth · LXNS 官方数据";
  if (source === "developer") return "开发者 API · 缓存成绩";
  if (source === "demo") return "合成演示数据";
  return source;
}

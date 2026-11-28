import type { PluginTheme } from "@getpaseo/plugin";
import type { ContentStatus } from "../shared/contracts";

export const STATUS_OPTIONS_ZH: readonly {
  value: ContentStatus;
  label: string;
  shortLabel: string;
}[] = [
  { value: "planned", label: "计划中", shortLabel: "计划" },
  { value: "in_progress", label: "制作中", shortLabel: "制作" },
  { value: "ready", label: "待发布", shortLabel: "待发" },
  { value: "scheduled", label: "已定时", shortLabel: "定时" },
  { value: "published", label: "已发布", shortLabel: "已发" },
];

export const STATUS_OPTIONS_EN: readonly {
  value: ContentStatus;
  label: string;
  shortLabel: string;
}[] = [
  { value: "planned", label: "Planned", shortLabel: "Plan" },
  { value: "in_progress", label: "In Progress", shortLabel: "WIP" },
  { value: "ready", label: "Ready", shortLabel: "Ready" },
  { value: "scheduled", label: "Scheduled", shortLabel: "Sched" },
  { value: "published", label: "Published", shortLabel: "Live" },
];

export function getStatusOptions(isZh: boolean) {
  return isZh ? STATUS_OPTIONS_ZH : STATUS_OPTIONS_EN;
}

export function getWeekdayLabels(isZh: boolean): readonly string[] {
  return isZh
    ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
}

export function formatMonthTitle(year: number, monthIndex: number, isZh: boolean): string {
  if (isZh) return `${year}年${monthIndex + 1}月`;
  const names = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${names[monthIndex] ?? monthIndex + 1} ${year}`;
}

export function getStatusLabel(status: ContentStatus, isZh = true): string {
  return getStatusOptions(isZh).find((opt) => opt.value === status)?.label ?? status;
}

export function getStatusColor(status: ContentStatus, theme: PluginTheme): string {
  switch (status) {
    case "published":
      return theme.colors.statusSuccess;
    case "scheduled":
      return "#a855f7";
    case "ready":
      return theme.colors.statusWarning;
    case "in_progress":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}

export function shortPlatform(platform: string): string {
  if (platform.includes("小红书") && platform.includes("公众号")) return "双端";
  if (platform.includes("小红书")) return "小红书";
  if (platform.includes("公众号") || platform.includes("微信")) return "公众号";
  if (platform.includes("抖音")) return "抖音";
  if (platform.includes("多平台")) return "多平台";
  if (platform.toLowerCase().includes("twitter") || platform.startsWith("X /")) return "X";
  if (platform.toLowerCase().includes("youtube")) return "YT";
  if (platform.toLowerCase().includes("newsletter")) return "Mail";
  return platform.slice(0, 6);
}

export function formatTodayYmd(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

export function parseMonthKey(key: string): { year: number; monthIndex: number } {
  const m = key.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const year = Number(m[1]);
    const monthIndex = Math.max(0, Math.min(11, Number(m[2]) - 1));
    return { year, monthIndex };
  }
  const now = new Date();
  return { year: now.getFullYear(), monthIndex: now.getMonth() };
}

export function shiftMonthKey(key: string, delta: number): string {
  const { year, monthIndex } = parseMonthKey(key);
  const d = new Date(year, monthIndex + delta, 1);
  return formatMonthKey(d.getFullYear(), d.getMonth());
}

export interface CalendarDayCell {
  ymd: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function buildMonthGrid(monthKey: string): CalendarDayCell[][] {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const today = formatTodayYmd();
  const firstDay = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i);
    const y = cellDate.getFullYear();
    const m = cellDate.getMonth();
    const day = cellDate.getDate();
    const ymd = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push({
      ymd,
      day,
      inCurrentMonth: y === year && m === monthIndex,
      isToday: ymd === today,
    });
  }

  const weeks: CalendarDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatShortMd(ymd: string | null): string {
  if (!ymd) return "—";
  const m = ymd.match(/^\d{4}-(\d{2}-\d{2})$/);
  return m ? m[1] : ymd;
}

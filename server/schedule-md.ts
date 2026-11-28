import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ContentStatus } from "../shared/contracts";

export interface ScheduleRow {
  id: string;
  title: string;
  platform: string;
  status: ContentStatus;
  plannedDate: string | null;
  publishedDate: string | null;
  deliveryPath: string | null;
  contentPath: string | null;
  notes: string;
}

export type TableLanguage = "zh" | "en";

const STATUS_TO_LABEL_ZH: Record<ContentStatus, string> = {
  planned: "计划中",
  in_progress: "制作中",
  ready: "待发布",
  scheduled: "已定时",
  published: "已发布",
};

const STATUS_TO_LABEL_EN: Record<ContentStatus, string> = {
  planned: "planned",
  in_progress: "in_progress",
  ready: "ready",
  scheduled: "scheduled",
  published: "published",
};

const DATE_REGEX = /\b(\d{4}-\d{2}-\d{2})\b/;

export function formatStatusLabel(status: ContentStatus, lang: TableLanguage = "zh"): string {
  return lang === "en" ? STATUS_TO_LABEL_EN[status] : STATUS_TO_LABEL_ZH[status];
}

export function parseStatusLabel(raw: string): ContentStatus {
  const text = raw.trim().toLowerCase();
  if (!text) return "planned";
  if (text.includes("定时") || text.includes("scheduled")) {
    return "scheduled";
  }
  if (
    text.includes("已发") ||
    text.includes("published") ||
    text.includes("上线") ||
    text.includes("完成") ||
    text.includes("done")
  ) {
    return "published";
  }
  if (
    text.includes("待发") ||
    text.includes("ready") ||
    text.includes("终审") ||
    text.includes("定稿") ||
    text.includes("交付")
  ) {
    return "ready";
  }
  if (
    text.includes("制作") ||
    text.includes("进行") ||
    text.includes("撰写") ||
    text.includes("审核") ||
    text.includes("in_progress") ||
    text.includes("in progress") ||
    text.includes("draft") ||
    text.includes("doing")
  ) {
    return "in_progress";
  }
  return "planned";
}

export function normalizeDateString(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.trim().match(DATE_REGEX);
  return match ? match[1] : null;
}

function escapeCell(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function unescapeCell(value: string): string {
  const trimmed = value.trim();
  const markdownLink = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (markdownLink) {
    return markdownLink[2].trim();
  }
  return trimmed.replace(/\\\|/g, "|").replace(/\\\\/g, "\\").replace(/^`|`$/g, "").trim();
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  let escaped = false;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (escaped) {
      current += `\\${ch}`;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === "|") {
      cells.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (escaped) current += "\\";
  cells.push(current);
  return cells;
}

function isSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length >= 2 && cells.every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
}

type ColumnKey =
  | "title"
  | "platform"
  | "status"
  | "plannedDate"
  | "publishedDate"
  | "deliveryPath"
  | "contentPath"
  | "notes";

function identifyColumn(header: string): ColumnKey | null {
  const h = header.trim().toLowerCase();
  if (["交付目录", "交付", "成品", "delivery", "assets"].some((k) => h.includes(k))) {
    return "deliveryPath";
  }
  if (
    ["内容目录", "内部目录", "内部", "目录", "路径", "folder", "content", "draft"].some((k) =>
      h.includes(k),
    )
  ) {
    return "contentPath";
  }
  if (["标题", "选题", "篇名", "内容", "title", "topic"].some((k) => h.includes(k))) {
    return "title";
  }
  if (["平台", "渠道", "platform", "channel"].some((k) => h.includes(k))) return "platform";
  if (["状态", "进度", "status", "stage"].some((k) => h.includes(k))) return "status";
  if (["计划", "排期", "拟发", "planned", "schedule", "due"].some((k) => h.includes(k))) {
    return "plannedDate";
  }
  if (["实际", "已发", "发布日期", "发布时间", "published", "live"].some((k) => h.includes(k))) {
    return "publishedDate";
  }
  if (["备注", "说明", "note"].some((k) => h.includes(k))) return "notes";
  return null;
}

function detectHeaderLanguage(headerLine: string): TableLanguage {
  return /[\u4e00-\u9fff]/.test(headerLine) ? "zh" : "en";
}

export function buildScheduleRowId(
  row: Pick<ScheduleRow, "deliveryPath" | "contentPath" | "title" | "platform" | "plannedDate">,
): string {
  if (row.deliveryPath) return `del:${row.deliveryPath}`;
  if (row.contentPath) return `cnt:${row.contentPath}`;
  const key = `${row.title.trim()}|${row.platform.trim()}|${row.plannedDate ?? ""}`;
  return `plan:${key}`;
}

export interface ParsedScheduleDoc {
  rows: ScheduleRow[];
  prefixLines: string[];
  suffixLines: string[];
  foundTable: boolean;
  language: TableLanguage;
}

export function parseScheduleMarkdown(markdown: string): ParsedScheduleDoc {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (!lines[i].trim().includes("|") || !isSeparatorLine(lines[i + 1])) continue;
    const headers = splitTableRow(lines[i]).map((cell) => identifyColumn(unescapeCell(cell)));
    if (!headers.includes("title")) continue;

    const language = detectHeaderLanguage(lines[i]);
    let end = i + 2;
    const rows: ScheduleRow[] = [];
    while (end < lines.length && lines[end].trim().startsWith("|")) {
      const rawCells = splitTableRow(lines[end]);
      const record: Record<ColumnKey, string> = {
        title: "",
        platform: "",
        status: "",
        plannedDate: "",
        publishedDate: "",
        deliveryPath: "",
        contentPath: "",
        notes: "",
      };
      headers.forEach((col, idx) => {
        if (!col) return;
        record[col] = unescapeCell(rawCells[idx] ?? "");
      });
      const title = record.title.trim();
      if (title) {
        const deliveryPath = record.deliveryPath.trim() || null;
        const contentPath = record.contentPath.trim() || null;
        const plannedDate = normalizeDateString(record.plannedDate);
        const publishedDate = normalizeDateString(record.publishedDate);
        const status = publishedDate ? "published" : parseStatusLabel(record.status);
        const platform = record.platform.trim() || (language === "en" ? "General" : "未指定");
        rows.push({
          id: buildScheduleRowId({
            deliveryPath,
            contentPath,
            title,
            platform,
            plannedDate,
          }),
          title,
          platform,
          status,
          plannedDate,
          publishedDate,
          deliveryPath,
          contentPath,
          notes: record.notes.trim(),
        });
      }
      end += 1;
    }

    return {
      rows,
      prefixLines: lines.slice(0, i),
      suffixLines: lines.slice(end),
      foundTable: true,
      language,
    };
  }

  return {
    rows: [],
    prefixLines: lines,
    suffixLines: [],
    foundTable: false,
    language: /[\u4e00-\u9fff]/.test(markdown) ? "zh" : "en",
  };
}

function renderTable(rows: readonly ScheduleRow[], lang: TableLanguage): string[] {
  const header =
    lang === "en"
      ? "| Title | Platform | Status | Planned | Published | Delivery | Content | Notes |"
      : "| 标题 | 平台 | 状态 | 计划发布 | 实际发布 | 交付目录 | 内容目录 | 备注 |";
  const sep = "| --- | --- | --- | --- | --- | --- | --- | --- |";
  const body = rows.map((row) =>
    [
      escapeCell(row.title),
      escapeCell(row.platform),
      escapeCell(formatStatusLabel(row.status, lang)),
      escapeCell(row.plannedDate ?? ""),
      escapeCell(row.publishedDate ?? ""),
      escapeCell(row.deliveryPath ?? ""),
      escapeCell(row.contentPath ?? ""),
      escapeCell(row.notes),
    ]
      .map((cell) => ` ${cell} `)
      .join("|")
      .replace(/^/, "|")
      .replace(/$/, "|"),
  );
  return [header, sep, ...body];
}

export function serializeScheduleMarkdown(
  rows: readonly ScheduleRow[],
  options: { existingContent?: string | null; heading?: string; language?: TableLanguage },
): string {
  if (options.existingContent) {
    const parsed = parseScheduleMarkdown(options.existingContent);
    const lang = options.language ?? parsed.language;
    const tableLines = renderTable(rows, lang);
    if (parsed.foundTable) {
      const merged = [...parsed.prefixLines, ...tableLines, ...parsed.suffixLines];
      return `${merged.join("\n").replace(/\n+$/, "")}\n`;
    }
    const base = options.existingContent.trimEnd();
    return base ? `${base}\n\n${tableLines.join("\n")}\n` : `${tableLines.join("\n")}\n`;
  }

  const lang: TableLanguage = options.language ?? "zh";
  const tableLines = renderTable(rows, lang);
  const title = options.heading?.trim() || (lang === "en" ? "Editorial Schedule" : "内容排期");
  const intro =
    lang === "en"
      ? [
          `# ${title}`,
          "",
          "<!--",
          "  Editorial Calendar (Paseo) — Agent & Human Format Guide:",
          "  - Dates: YYYY-MM-DD (leave blank if undecided or not published yet)",
          "  - Status: planned | in_progress | ready | scheduled | published",
          "  - Delivery / Content: workspace-relative folder paths (optional)",
          "  - Keep this table header and escape literal '|' in cells as '\\|'.",
          "-->",
          "",
        ]
      : [
          `# ${title}`,
          "",
          "<!--",
          "  内容排期日历（Paseo）格式约定：",
          "  - 日期：YYYY-MM-DD（未定或未发布时留空）",
          "  - 状态：计划中 (planned) / 制作中 (in_progress) / 待发布 (ready) / 已定时 (scheduled) / 已发布 (published)",
          "  - 交付目录 / 内容目录：工作区相对路径（可选）",
          "  - 保留表头与周围内容，单元格内竖线转义为 \\|",
          "-->",
          "",
        ];
  return `${[...intro, ...tableLines].join("\n")}\n`;
}

export async function readScheduleFile(absolutePath: string): Promise<{
  exists: boolean;
  raw: string | null;
  rows: ScheduleRow[];
}> {
  try {
    const raw = await readFile(absolutePath, "utf8");
    const parsed = parseScheduleMarkdown(raw);
    return { exists: true, raw, rows: parsed.rows };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { exists: false, raw: null, rows: [] };
    }
    throw err;
  }
}

export async function writeScheduleFile(
  absolutePath: string,
  rows: readonly ScheduleRow[],
  heading?: string,
  language?: TableLanguage,
): Promise<void> {
  let existingContent: string | null = null;
  try {
    existingContent = await readFile(absolutePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw err;
    }
  }
  const output = serializeScheduleMarkdown(rows, { existingContent, heading, language });
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, output, "utf8");
}

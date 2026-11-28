import type { ContentStatus, WorkspaceBinding } from "./contracts";

export interface SampleScheduleSeed {
  title: string;
  platform: string;
  status: ContentStatus;
  plannedDate: string;
  publishedDate: string | null;
  deliveryPath: string | null;
  contentPath: string | null;
  notes: string;
}

export const SCHEDULE_FORMAT_EXAMPLE_EN = `| Title | Platform | Status | Planned | Published | Delivery | Content | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Release notes v1.2 | Blog | ready | 2026-12-01 |  | deliveries/release-v12 |  | Final review done |
| Quickstart guide | YouTube | planned | 2026-12-04 |  |  | drafts/quickstart | Outline ready |`;

export const SCHEDULE_FORMAT_EXAMPLE_ZH = `| 标题 | 平台 | 状态 | 计划发布 | 实际发布 | 交付目录 | 内容目录 | 备注 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 版本更新说明 v1.2 | 微信公众号 | 待发布 | 2026-12-01 |  | deliveries/release-v12 |  | 终稿已核对 |
| 快速上手指南 | 小红书 | 计划中 | 2026-12-04 |  |  | drafts/quickstart | 大纲已完成 |`;

export function buildAgentGuidePrompt(
  binding: Pick<WorkspaceBinding, "scheduleFile" | "deliveryDir" | "contentDir" | "accountLabel">,
): string {
  const lines = [
    "[Editorial Calendar]",
    `Schedule file: \`${binding.scheduleFile}\``,
  ];
  if (binding.accountLabel) {
    lines.push(`Label: ${binding.accountLabel}`);
  }
  if (binding.deliveryDir) {
    lines.push(`Delivery dir: \`${binding.deliveryDir}\``);
  }
  if (binding.contentDir) {
    lines.push(`Content dir: \`${binding.contentDir}\``);
  }
  lines.push(
    "Read and edit the Markdown table in the schedule file directly:",
    "- Columns: `Title | Platform | Status | Planned | Published | Delivery | Content | Notes` (Chinese headers `标题 | 平台 | 状态 | 计划发布 | 实际发布 | 交付目录 | 内容目录 | 备注` also supported; keep the existing header language).",
    "- Dates: `YYYY-MM-DD` (blank if unset).",
    "- Status: `planned` (`计划中`), `in_progress` (`制作中`), `ready` (`待发布`), `scheduled` (`已定时`), `published` (`已发布`). Setting `Published` marks the row as published.",
    "- Preserve surrounding Markdown, escape `|` as `\\|`, and use workspace-relative paths for Delivery/Content.",
  );
  return lines.join("\n");
}

function shiftYmd(baseYmd: string, offsetDays: number): string {
  const match = baseYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  base.setDate(base.getDate() + offsetDays);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildSampleScheduleRows(
  todayYmd: string,
  language: "en" | "zh" = "en",
): SampleScheduleSeed[] {
  if (language === "zh") {
    return [
      {
        title: "版本更新与周报汇总",
        platform: "微信公众号",
        status: "published",
        plannedDate: shiftYmd(todayYmd, -2),
        publishedDate: shiftYmd(todayYmd, -2),
        deliveryPath: null,
        contentPath: null,
        notes: "已发布示例",
      },
      {
        title: "Markdown 内容排期上手指南",
        platform: "小红书",
        status: "ready",
        plannedDate: todayYmd,
        publishedDate: null,
        deliveryPath: null,
        contentPath: null,
        notes: "待发布示例",
      },
      {
        title: "Q4 路线图与社区问答",
        platform: "Blog",
        status: "planned",
        plannedDate: shiftYmd(todayYmd, 3),
        publishedDate: null,
        deliveryPath: null,
        contentPath: null,
        notes: "计划中示例",
      },
    ];
  }

  return [
    {
      title: "Product Release Notes",
      platform: "Blog",
      status: "published",
      plannedDate: shiftYmd(todayYmd, -2),
      publishedDate: shiftYmd(todayYmd, -2),
      deliveryPath: null,
      contentPath: null,
      notes: "Sample published item",
    },
    {
      title: "Markdown Schedule Quickstart",
      platform: "X / Twitter",
      status: "ready",
      plannedDate: todayYmd,
      publishedDate: null,
      deliveryPath: null,
      contentPath: null,
      notes: "Sample ready item",
    },
    {
      title: "Q4 Roadmap & Community Q&A",
      platform: "YouTube",
      status: "planned",
      plannedDate: shiftYmd(todayYmd, 3),
      publishedDate: null,
      deliveryPath: null,
      contentPath: null,
      notes: "Sample planned item",
    },
  ];
}

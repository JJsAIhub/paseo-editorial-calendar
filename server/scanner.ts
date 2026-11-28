import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type {
  BindingPreset,
  CalendarItem,
  ContentStatus,
  WorkspaceBinding,
} from "../shared/contracts";
import {
  buildScheduleRowId,
  normalizeDateString,
  readScheduleFile,
  type ScheduleRow,
} from "./schedule-md.ts";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".heic"]);
const IMAGE_SUBDIRS = ["images", "assets", "media", "图片"] as const;
const COPY_FILE_NAMES = new Set(["copy.md", "post.md", "final.md", "draft.md", "文案.md", "正文.md"]);
const PUBLISH_RECORD_FILES = ["publish-record.md", "published.md", "发布记录.md"] as const;
const TASK_FILES = ["task.md", "README.md", "任务.md"] as const;
const GENERIC_SCHEDULE_CANDIDATES = [
  "schedule.md",
  "content-calendar.md",
  "editorial-calendar.md",
  "排期.md",
] as const;
const GENERIC_DELIVERY_DIRS = ["deliveries", "delivery", "published", "交付"] as const;
const GENERIC_CONTENT_DIRS = ["content", "drafts", "posts", "内容"] as const;
const VERSION_DIR_REGEX = /^V(\d+)$/i;

export function resolveWorkspacePath(workspaceCwd: string, targetPath: string): string {
  const trimmed = targetPath.trim();
  if (!trimmed) return workspaceCwd;
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(workspaceCwd, trimmed);
}

export function toRelativePath(workspaceCwd: string, absolutePath: string): string {
  const rel = path.relative(workspaceCwd, absolutePath);
  if (!rel || rel.startsWith("..")) return absolutePath;
  return rel.split(path.sep).join("/");
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function findFirstExisting(
  workspaceCwd: string,
  candidates: readonly string[],
): Promise<string | null> {
  for (const candidate of candidates) {
    if (await pathExists(path.join(workspaceCwd, candidate))) {
      return candidate;
    }
  }
  return null;
}

async function listSubdirs(dirPath: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, "zh-CN"));
  } catch {
    return [];
  }
}

function normalizeMatchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[【】\[\]()（）|｜_\-\s·•:：,，。?!？！"'“”《》]/g, "")
    .replace(/账号运营|运营|工作台/g, "");
}

interface AccountMapping {
  publicName: string;
  internalDir: string;
  deliveryDir: string;
  contentDir: string;
}

/**
 * Optional multi-account preset detection when a workspace already uses a
 * structured `运营/总览.md` + `运营/交付/` layout. Ignored for standard repos.
 */
async function discoverLegacyOpsMappings(workspaceCwd: string): Promise<AccountMapping[]> {
  const mappings = new Map<string, AccountMapping>();
  const overviewPath = path.join(workspaceCwd, "运营", "总览.md");
  try {
    const raw = await readFile(overviewPath, "utf8");
    for (const line of raw.split("\n")) {
      if (!line.trim().startsWith("|")) continue;
      const cells = line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      if (cells.length < 5) continue;
      const publicName = cells[0];
      if (!publicName || publicName === "对外账号" || /^-+$/.test(publicName)) continue;
      const internalMatch = cells[2].match(/账号\/([^/)]+)\//) ?? cells[4].match(/账号\/([^/)]+)\//);
      const deliveryMatch = cells[4].match(/交付\/([^/)]+)\//);
      const internalDir = internalMatch ? internalMatch[1] : publicName;
      const deliveryAccount = deliveryMatch ? deliveryMatch[1] : publicName;
      mappings.set(publicName, {
        publicName,
        internalDir,
        deliveryDir: `运营/交付/${deliveryAccount}`,
        contentDir: `运营/账号/${internalDir}/内容`,
      });
    }
  } catch {
    // Standard workspace without 运营/总览.md
  }

  const deliveryRoot = path.join(workspaceCwd, "运营", "交付");
  const deliveryAccounts = await listSubdirs(deliveryRoot);
  for (const name of deliveryAccounts) {
    if (mappings.has(name)) continue;
    const candidateContent = `运营/账号/${name}/内容`;
    const hasContent = await pathExists(path.join(workspaceCwd, candidateContent));
    mappings.set(name, {
      publicName: name,
      internalDir: name,
      deliveryDir: `运营/交付/${name}`,
      contentDir: hasContent ? candidateContent : `运营/账号/${name}`,
    });
  }

  return Array.from(mappings.values());
}

export async function buildPresetsAndDefaultBinding(
  workspaceId: string,
  workspaceCwd: string,
  workspaceName: string,
): Promise<{ defaultBinding: WorkspaceBinding; presets: BindingPreset[] }> {
  const presets: BindingPreset[] = [];
  const existingSchedule = await findFirstExisting(workspaceCwd, GENERIC_SCHEDULE_CANDIDATES);
  const existingDelivery = await findFirstExisting(workspaceCwd, GENERIC_DELIVERY_DIRS);
  const existingContent = await findFirstExisting(workspaceCwd, GENERIC_CONTENT_DIRS);
  const rootScheduleFile = existingSchedule ?? "schedule.md";

  const rootPreset: BindingPreset = {
    label: "工作区根目录",
    description: `排期：${rootScheduleFile}`,
    scheduleFile: rootScheduleFile,
    deliveryDir: existingDelivery,
    contentDir: existingContent,
    accountLabel: workspaceName || null,
  };

  const accounts = await discoverLegacyOpsMappings(workspaceCwd);
  const hasOpsDelivery = await pathExists(path.join(workspaceCwd, "运营", "交付"));
  const hasOpsAccounts = await pathExists(path.join(workspaceCwd, "运营", "账号"));

  if (accounts.length > 0) {
    for (const acc of accounts) {
      presets.push({
        label: acc.publicName,
        description: `排期：运营/账号/${acc.internalDir}/排期.md`,
        scheduleFile: `运营/账号/${acc.internalDir}/排期.md`,
        deliveryDir: acc.deliveryDir,
        contentDir: acc.contentDir,
        accountLabel: acc.publicName,
      });
    }
    if (hasOpsDelivery) {
      presets.push({
        label: "全部账号汇总",
        description: "排期：运营/排期总表.md",
        scheduleFile: "运营/排期总表.md",
        deliveryDir: "运营/交付",
        contentDir: hasOpsAccounts ? "运营/账号" : null,
        accountLabel: "全部账号",
      });
    }
    presets.push(rootPreset);
  } else {
    presets.push(rootPreset);
    if (rootScheduleFile !== "content/schedule.md") {
      presets.push({
        label: "content/ 子目录",
        description: "排期：content/schedule.md（配合 deliveries / drafts 目录）",
        scheduleFile: "content/schedule.md",
        deliveryDir: existingDelivery ?? "content/deliveries",
        contentDir: existingContent ?? "content/drafts",
        accountLabel: workspaceName || null,
      });
    }
  }

  const normalizedWs = normalizeMatchText(workspaceName);
  let matchedPreset: BindingPreset | undefined;
  if (accounts.length > 0 && normalizedWs) {
    matchedPreset = presets.find((p) => {
      const np = normalizeMatchText(p.label);
      return np.length > 0 && (normalizedWs.includes(np) || np.includes(normalizedWs));
    });
  }
  if (!matchedPreset && workspaceName.includes("总工作台") && hasOpsDelivery) {
    matchedPreset = presets.find((p) => p.label === "全部账号汇总");
  }
  const chosen = matchedPreset ?? presets[0];

  return {
    defaultBinding: {
      workspaceId,
      scheduleFile: chosen.scheduleFile,
      deliveryDir: chosen.deliveryDir,
      contentDir: chosen.contentDir,
      accountLabel: chosen.accountLabel,
      autoInjectAgentGuide: true,
    },
    presets,
  };
}

export function sortVersionNames(names: readonly string[]): string[] {
  return [...names].sort((a, b) => {
    const ma = a.match(VERSION_DIR_REGEX);
    const mb = b.match(VERSION_DIR_REGEX);
    const na = ma ? Number(ma[1]) : 0;
    const nb = mb ? Number(mb[1]) : 0;
    return na - nb;
  });
}

async function inspectDeliveryFolder(absDir: string): Promise<{
  versions: string[];
  latestVersion: string | null;
  imageCount: number;
  hasCopy: boolean;
}> {
  const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
  const versionDirs = sortVersionNames(
    entries.filter((e) => e.isDirectory() && VERSION_DIR_REGEX.test(e.name)).map((e) => e.name),
  );
  const latestVersion = versionDirs.length > 0 ? versionDirs[versionDirs.length - 1] : null;
  const targetDir = latestVersion ? path.join(absDir, latestVersion) : absDir;
  const targetEntries = await readdir(targetDir, { withFileTypes: true }).catch(() => []);

  let hasCopy = targetEntries.some(
    (e) =>
      e.isFile() &&
      (COPY_FILE_NAMES.has(e.name.toLowerCase()) || e.name.toLowerCase().endsWith(".md")),
  );
  let imageCount = targetEntries.filter(
    (e) => e.isFile() && IMAGE_EXTENSIONS.has(path.extname(e.name).toLowerCase()),
  ).length;

  for (const sub of IMAGE_SUBDIRS) {
    const imgDir = path.join(targetDir, sub);
    const imgEntries = await readdir(imgDir, { withFileTypes: true }).catch(() => []);
    imageCount += imgEntries.filter(
      (e) => e.isFile() && IMAGE_EXTENSIONS.has(path.extname(e.name).toLowerCase()),
    ).length;
  }

  if (!hasCopy && latestVersion) {
    hasCopy = entries.some((e) => e.isFile() && e.name.toLowerCase().endsWith(".md"));
  }

  return { versions: versionDirs, latestVersion, imageCount, hasCopy };
}

function parseDeliveryDirName(dirName: string): {
  folderDate: string | null;
  platform: string;
  title: string;
} {
  const match = dirName.match(/^(\d{4}-\d{2}-\d{2})_([^_]+)_(.+)$/);
  if (match) {
    return {
      folderDate: match[1],
      platform: match[2],
      title: match[3],
    };
  }
  const dateMatch = dirName.match(/^(\d{4}-\d{2}-\d{2})[-_\s]+(.+)$/);
  if (dateMatch) {
    return {
      folderDate: dateMatch[1],
      platform: "未指定",
      title: dateMatch[2],
    };
  }
  return { folderDate: null, platform: "未指定", title: dirName };
}

function parseContentDirName(dirName: string): {
  folderDate: string | null;
  title: string;
  platform: string;
} {
  const match = dirName.match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
  if (!match) {
    return { folderDate: null, title: dirName, platform: "未指定" };
  }
  const folderDate = match[1];
  const restParts = match[2].split("-");
  if (restParts.length >= 3) {
    const platform = restParts[restParts.length - 2];
    const title = restParts.slice(0, restParts.length - 2).join("-");
    return { folderDate, title, platform };
  }
  if (restParts.length === 2) {
    return { folderDate, title: restParts[0], platform: restParts[1] };
  }
  return { folderDate, title: match[2], platform: "未指定" };
}

async function inspectContentFolder(
  absDir: string,
  deliveryDir: string | null,
): Promise<{
  publishedDate: string | null;
  hasPublishRecord: boolean;
  linkedDeliveryPaths: string[];
}> {
  let publishedDate: string | null = null;
  let hasPublishRecord = false;
  const linkedDeliveryPaths: string[] = [];

  for (const recordFile of PUBLISH_RECORD_FILES) {
    try {
      const pubRaw = await readFile(path.join(absDir, recordFile), "utf8");
      hasPublishRecord = true;
      const explicit = pubRaw.match(
        /(?:实际发布|发布确认|发布时间|发布日期|published(?:\s+at|\s+date)?)[^\n]*?(\d{4}-\d{2}-\d{2})/i,
      );
      publishedDate = explicit ? explicit[1] : normalizeDateString(pubRaw);
      break;
    } catch {
      // Try next candidate
    }
  }

  const deliveryPrefix = deliveryDir?.replace(/^\/+|\/+$/g, "") ?? "";
  for (const taskFile of TASK_FILES) {
    try {
      const taskRaw = await readFile(path.join(absDir, taskFile), "utf8");
      const prefixes = deliveryPrefix ? [deliveryPrefix] : ["deliveries", "运营/交付"];
      for (const prefix of prefixes) {
        const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`${escaped}/[^\`\\)\\s\\n]+`, "g");
        let m: RegExpExecArray | null = regex.exec(taskRaw);
        while (m) {
          const cleaned = m[0].replace(/\/+$/, "");
          if (!linkedDeliveryPaths.includes(cleaned)) {
            linkedDeliveryPaths.push(cleaned);
          }
          m = regex.exec(taskRaw);
        }
      }
      break;
    } catch {
      // Try next candidate
    }
  }

  return { publishedDate, hasPublishRecord, linkedDeliveryPaths };
}

interface DiscoveredDelivery {
  relPath: string;
  absPath: string;
  accountName: string | null;
  title: string;
  platform: string;
  folderDate: string | null;
  versions: string[];
  latestVersion: string | null;
  imageCount: number;
  hasCopy: boolean;
}

interface DiscoveredContent {
  relPath: string;
  absPath: string;
  title: string;
  platform: string;
  folderDate: string | null;
  publishedDate: string | null;
  hasPublishRecord: boolean;
  linkedDeliveryPaths: string[];
}

async function scanDeliveryDirs(
  workspaceCwd: string,
  deliveryDir: string | null,
  accountLabel: string | null,
): Promise<DiscoveredDelivery[]> {
  if (!deliveryDir) return [];
  const absRoot = resolveWorkspacePath(workspaceCwd, deliveryDir);
  if (!(await pathExists(absRoot))) return [];

  const subdirs = await listSubdirs(absRoot);
  const results: DiscoveredDelivery[] = [];

  // Multi-account root check: every direct child is a grouping folder that itself holds dated/item subfolders
  let isMultiAccountRoot = false;
  if (subdirs.length > 0 && subdirs.every((name) => !/^\d{4}-\d{2}-\d{2}/.test(name))) {
    const firstChildSubdirs = await listSubdirs(path.join(absRoot, subdirs[0]));
    isMultiAccountRoot =
      firstChildSubdirs.length > 0 &&
      firstChildSubdirs.some(
        (sub) => /^\d{4}-\d{2}-\d{2}/.test(sub) || !VERSION_DIR_REGEX.test(sub),
      ) &&
      !IMAGE_SUBDIRS.some((img) => firstChildSubdirs.includes(img));
  }

  const targets: { absDir: string; dirName: string; accountName: string | null }[] = [];
  if (isMultiAccountRoot) {
    for (const account of subdirs) {
      const accPath = path.join(absRoot, account);
      const itemDirs = await listSubdirs(accPath);
      for (const itemName of itemDirs) {
        targets.push({
          absDir: path.join(accPath, itemName),
          dirName: itemName,
          accountName: account,
        });
      }
    }
  } else {
    for (const itemName of subdirs) {
      targets.push({
        absDir: path.join(absRoot, itemName),
        dirName: itemName,
        accountName: accountLabel,
      });
    }
  }

  for (const target of targets) {
    const parsed = parseDeliveryDirName(target.dirName);
    const meta = await inspectDeliveryFolder(target.absDir);
    results.push({
      relPath: toRelativePath(workspaceCwd, target.absDir),
      absPath: target.absDir,
      accountName: target.accountName,
      title: parsed.title,
      platform: parsed.platform,
      folderDate: parsed.folderDate,
      ...meta,
    });
  }
  return results;
}

async function scanContentDirs(
  workspaceCwd: string,
  contentDir: string | null,
  deliveryDir: string | null,
): Promise<DiscoveredContent[]> {
  if (!contentDir) return [];
  const absRoot = resolveWorkspacePath(workspaceCwd, contentDir);
  if (!(await pathExists(absRoot))) return [];

  const subdirs = await listSubdirs(absRoot);
  const targets: { absPath: string; name: string }[] = [];

  let isLegacyNestedAccounts = false;
  if (subdirs.length > 0 && subdirs.every((name) => !/^\d{4}-\d{2}-\d{2}/.test(name))) {
    isLegacyNestedAccounts = await pathExists(path.join(absRoot, subdirs[0], "内容"));
  }

  if (isLegacyNestedAccounts) {
    for (const acc of subdirs) {
      const contentSub = path.join(absRoot, acc, "内容");
      const itemDirs = await listSubdirs(contentSub);
      for (const name of itemDirs) {
        targets.push({ absPath: path.join(contentSub, name), name });
      }
    }
  } else {
    for (const name of subdirs) {
      targets.push({ absPath: path.join(absRoot, name), name });
    }
  }

  const results: DiscoveredContent[] = [];
  for (const target of targets) {
    const parsed = parseContentDirName(target.name);
    const meta = await inspectContentFolder(target.absPath, deliveryDir);
    results.push({
      relPath: toRelativePath(workspaceCwd, target.absPath),
      absPath: target.absPath,
      title: parsed.title,
      platform: parsed.platform,
      folderDate: parsed.folderDate,
      ...meta,
    });
  }
  return results;
}

function titlesRoughlyMatch(a: string, b: string): boolean {
  const na = normalizeMatchText(a);
  const nb = normalizeMatchText(b);
  if (!na || !nb) return false;
  return na === nb || (na.length >= 4 && nb.includes(na)) || (nb.length >= 4 && na.includes(nb));
}

function chooseDisplayDate(
  status: ContentStatus,
  plannedDate: string | null,
  publishedDate: string | null,
  folderDate: string | null,
): string | null {
  if (status === "published") {
    return publishedDate ?? plannedDate ?? folderDate;
  }
  return plannedDate ?? publishedDate ?? folderDate;
}

export async function loadBoardItems(
  workspaceCwd: string,
  binding: WorkspaceBinding,
): Promise<{
  items: CalendarItem[];
  scheduleFileExists: boolean;
  scheduleFileAbsolute: string;
  scheduleRows: ScheduleRow[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const scheduleFileAbsolute = resolveWorkspacePath(workspaceCwd, binding.scheduleFile);
  const { exists: scheduleFileExists, rows: scheduleRows } =
    await readScheduleFile(scheduleFileAbsolute);

  const [deliveries, contents] = await Promise.all([
    scanDeliveryDirs(workspaceCwd, binding.deliveryDir, binding.accountLabel),
    scanContentDirs(workspaceCwd, binding.contentDir, binding.deliveryDir),
  ]);

  const deliveryByPath = new Map<string, DiscoveredDelivery>();
  for (const d of deliveries) {
    deliveryByPath.set(d.relPath.replace(/\/+$/, ""), d);
  }
  const contentByPath = new Map<string, DiscoveredContent>();
  for (const c of contents) {
    contentByPath.set(c.relPath.replace(/\/+$/, ""), c);
  }

  const deliveryToContent = new Map<string, DiscoveredContent>();
  const matchedContentPaths = new Set<string>();
  for (const c of contents) {
    for (const linked of c.linkedDeliveryPaths) {
      const normalized = linked.replace(/\/+$/, "");
      if (deliveryByPath.has(normalized)) {
        deliveryToContent.set(normalized, c);
        matchedContentPaths.add(c.relPath);
      }
    }
  }
  for (const d of deliveries) {
    if (deliveryToContent.has(d.relPath)) continue;
    const fuzzy = contents.find((c) => titlesRoughlyMatch(d.title, c.title));
    if (fuzzy) {
      deliveryToContent.set(d.relPath, fuzzy);
      matchedContentPaths.add(fuzzy.relPath);
    }
  }

  const usedDeliveries = new Set<string>();
  const usedContents = new Set<string>();
  const items: CalendarItem[] = [];

  for (const row of scheduleRows) {
    let matchedDelivery: DiscoveredDelivery | undefined;
    if (row.deliveryPath) {
      const clean = row.deliveryPath.replace(/\/+$/, "");
      matchedDelivery = deliveryByPath.get(clean);
    }
    if (!matchedDelivery) {
      matchedDelivery = deliveries.find(
        (d) =>
          !usedDeliveries.has(d.relPath) &&
          titlesRoughlyMatch(row.title, d.title) &&
          (row.platform === "未指定" ||
            row.platform === "General" ||
            d.platform === "未指定" ||
            d.platform.includes(row.platform) ||
            row.platform.includes(d.platform)),
      );
    }

    let matchedContent: DiscoveredContent | undefined;
    if (row.contentPath) {
      matchedContent = contentByPath.get(row.contentPath.replace(/\/+$/, ""));
    }
    if (!matchedContent && matchedDelivery) {
      matchedContent = deliveryToContent.get(matchedDelivery.relPath);
    }
    if (!matchedContent) {
      matchedContent = contents.find(
        (c) => !usedContents.has(c.relPath) && titlesRoughlyMatch(row.title, c.title),
      );
    }

    if (matchedDelivery) usedDeliveries.add(matchedDelivery.relPath);
    if (matchedContent) usedContents.add(matchedContent.relPath);

    const deliveryPath = row.deliveryPath ?? matchedDelivery?.relPath ?? null;
    const contentPath = row.contentPath ?? matchedContent?.relPath ?? null;
    const publishedDate = row.publishedDate ?? matchedContent?.publishedDate ?? null;
    const status: ContentStatus = publishedDate ? "published" : row.status;
    const folderDate = matchedDelivery?.folderDate ?? matchedContent?.folderDate ?? null;

    items.push({
      id: row.id,
      title: row.title,
      platform: row.platform,
      status,
      plannedDate: row.plannedDate,
      publishedDate,
      folderDate,
      displayDate: chooseDisplayDate(status, row.plannedDate, publishedDate, folderDate),
      deliveryPath,
      contentPath,
      notes: row.notes,
      source: matchedDelivery || matchedContent ? "merged" : "schedule",
      accountName: matchedDelivery?.accountName ?? binding.accountLabel,
      versions: matchedDelivery?.versions ?? [],
      latestVersion: matchedDelivery?.latestVersion ?? null,
      imageCount: matchedDelivery?.imageCount ?? 0,
      hasCopy: matchedDelivery?.hasCopy ?? false,
      hasPublishRecord: matchedContent?.hasPublishRecord ?? false,
    });
  }

  for (const d of deliveries) {
    if (usedDeliveries.has(d.relPath)) continue;
    const c = deliveryToContent.get(d.relPath);
    if (c) usedContents.add(c.relPath);
    const publishedDate = c?.publishedDate ?? null;
    const status: ContentStatus = publishedDate ? "published" : "ready";
    const id = buildScheduleRowId({
      deliveryPath: d.relPath,
      contentPath: c?.relPath ?? null,
      title: d.title,
      platform: d.platform,
      plannedDate: null,
    });
    items.push({
      id,
      title: d.title,
      platform: d.platform,
      status,
      plannedDate: null,
      publishedDate,
      folderDate: d.folderDate,
      displayDate: chooseDisplayDate(status, null, publishedDate, d.folderDate),
      deliveryPath: d.relPath,
      contentPath: c?.relPath ?? null,
      notes: "",
      source: "discovered",
      accountName: d.accountName,
      versions: d.versions,
      latestVersion: d.latestVersion,
      imageCount: d.imageCount,
      hasCopy: d.hasCopy,
      hasPublishRecord: c?.hasPublishRecord ?? false,
    });
  }

  for (const c of contents) {
    if (usedContents.has(c.relPath) || matchedContentPaths.has(c.relPath)) continue;
    const status: ContentStatus = c.publishedDate ? "published" : "in_progress";
    const id = buildScheduleRowId({
      deliveryPath: null,
      contentPath: c.relPath,
      title: c.title,
      platform: c.platform,
      plannedDate: null,
    });
    items.push({
      id,
      title: c.title,
      platform: c.platform,
      status,
      plannedDate: null,
      publishedDate: c.publishedDate,
      folderDate: c.folderDate,
      displayDate: chooseDisplayDate(status, null, c.publishedDate, c.folderDate),
      deliveryPath: null,
      contentPath: c.relPath,
      notes: "",
      source: "discovered",
      accountName: binding.accountLabel,
      versions: [],
      latestVersion: null,
      imageCount: 0,
      hasCopy: false,
      hasPublishRecord: c.hasPublishRecord,
    });
  }

  items.sort((a, b) => {
    const da = a.displayDate ?? "0000-00-00";
    const db = b.displayDate ?? "0000-00-00";
    if (da !== db) return db.localeCompare(da);
    return a.title.localeCompare(b.title, "zh-CN");
  });

  return { items, scheduleFileExists, scheduleFileAbsolute, scheduleRows, warnings };
}

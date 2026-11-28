import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { FileEntry, ItemDetailData } from "../shared/contracts";
import { resolveWorkspacePath, sortVersionNames, toRelativePath } from "./scanner";

const execFileAsync = promisify(execFile);

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".heic"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm"]);
const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown", ".txt"]);
const HTML_EXTENSIONS = new Set([".html", ".htm"]);
const VERSION_DIR_REGEX = /^V(\d+)$/i;

const PREFERRED_DELIVERY_COPY_NAMES = new Set(["文案.md", "copy.md", "post.md", "final.md"]);
const PREFERRED_CONTENT_COPY_NAMES = new Set(["正文.md", "draft.md", "article.md", "post.md"]);

const MAX_TEXT_BYTES = 256 * 1024;
const IMAGE_CACHE_MAX = 80;
const imageCache = new Map<string, { mtimeMs: number; dataUri: string; mimeType: string }>();

function classifyFile(fileName: string): FileEntry["kind"] {
  const ext = path.extname(fileName).toLowerCase();
  if (MARKDOWN_EXTENSIONS.has(ext)) return "markdown";
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (HTML_EXTENSIONS.has(ext)) return "html";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  return "other";
}

function mimeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".bmp":
      return "image/bmp";
    default:
      return "image/png";
  }
}

async function collectFiles(
  workspaceCwd: string,
  baseDir: string,
  group: "delivery" | "content",
  version: string | null,
  maxDepth = 2,
): Promise<FileEntry[]> {
  const results: FileEntry[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN", { numeric: true }));
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth) {
          await walk(abs, depth + 1);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(abs).catch(() => null);
      if (!info) continue;
      results.push({
        name: entry.name,
        relativePath: toRelativePath(workspaceCwd, abs),
        absolutePath: abs,
        kind: classifyFile(entry.name),
        sizeBytes: info.size,
        group,
        version,
      });
    }
  }

  await walk(baseDir, 0);
  return results;
}

function extractCopyCodeBlock(markdown: string): string | null {
  const match = markdown.match(/```(?:text|markdown|txt)?\n([\s\S]*?)```/);
  return match ? match[1].trim() : null;
}

export async function loadItemDetail(input: {
  workspaceCwd: string;
  deliveryPath: string | null;
  contentPath: string | null;
  version?: string | null;
}): Promise<ItemDetailData> {
  const deliveryAbsolute = input.deliveryPath
    ? resolveWorkspacePath(input.workspaceCwd, input.deliveryPath)
    : null;
  const contentAbsolute = input.contentPath
    ? resolveWorkspacePath(input.workspaceCwd, input.contentPath)
    : null;

  let versions: string[] = [];
  let activeVersion: string | null = null;
  let deliveryFiles: FileEntry[] = [];

  if (deliveryAbsolute) {
    const topEntries = await readdir(deliveryAbsolute, { withFileTypes: true }).catch(() => []);
    versions = sortVersionNames(
      topEntries.filter((e) => e.isDirectory() && VERSION_DIR_REGEX.test(e.name)).map((e) => e.name),
    );
    if (versions.length > 0) {
      activeVersion =
        input.version && versions.includes(input.version)
          ? input.version
          : versions[versions.length - 1];
      deliveryFiles = await collectFiles(
        input.workspaceCwd,
        path.join(deliveryAbsolute, activeVersion),
        "delivery",
        activeVersion,
        2,
      );
    } else {
      deliveryFiles = await collectFiles(input.workspaceCwd, deliveryAbsolute, "delivery", null, 2);
    }
  }

  let contentFiles: FileEntry[] = [];
  if (contentAbsolute) {
    contentFiles = await collectFiles(input.workspaceCwd, contentAbsolute, "content", null, 2);
  }

  const copyFile =
    deliveryFiles.find(
      (f) => f.kind === "markdown" && PREFERRED_DELIVERY_COPY_NAMES.has(f.name.toLowerCase()),
    ) ??
    deliveryFiles.find((f) => f.kind === "markdown") ??
    contentFiles.find(
      (f) => f.kind === "markdown" && PREFERRED_CONTENT_COPY_NAMES.has(f.name.toLowerCase()),
    ) ??
    contentFiles.find((f) => f.kind === "markdown") ??
    null;

  let copyText: string | null = null;
  let copyCodeBlock: string | null = null;
  if (copyFile) {
    const { text } = await readSafeTextFile(copyFile.absolutePath);
    copyText = text;
    copyCodeBlock = extractCopyCodeBlock(text);
  }

  const images = deliveryFiles.filter((f) => f.kind === "image");
  const draftImages = contentFiles.filter((f) => f.kind === "image");
  const docs = [...deliveryFiles, ...contentFiles].filter((f) => f.kind === "markdown");
  const files = [...deliveryFiles, ...contentFiles];

  return {
    deliveryAbsolute,
    contentAbsolute,
    versions,
    activeVersion,
    copyFile,
    copyText,
    copyCodeBlock,
    docs,
    images,
    draftImages,
    files,
  };
}

export async function readSafeTextFile(
  absolutePath: string,
): Promise<{ text: string; truncated: boolean }> {
  const buf = await readFile(absolutePath);
  if (buf.byteLength > MAX_TEXT_BYTES) {
    return {
      text: `${buf.subarray(0, MAX_TEXT_BYTES).toString("utf8")}\n\n…（文件超过 256 KB，已截断显示）`,
      truncated: true,
    };
  }
  return { text: buf.toString("utf8"), truncated: false };
}

export async function readImagePreview(
  absolutePath: string,
  maxSize = 640,
): Promise<{ dataUri: string; mimeType: string }> {
  const info = await stat(absolutePath);
  const cacheKey = `${absolutePath}|${maxSize}`;
  const cached = imageCache.get(cacheKey);
  if (cached && cached.mtimeMs === info.mtimeMs) {
    return { dataUri: cached.dataUri, mimeType: cached.mimeType };
  }

  const ext = path.extname(absolutePath).toLowerCase();
  let buf: Buffer;
  let mimeType = mimeForExt(ext);

  // Use macOS `sips` to resize large images cleanly for fast thumbnails/previews
  if (process.platform === "darwin" && ext !== ".gif") {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "paseo-cal-img-"));
    const outFile = path.join(tmpDir, "preview.jpg");
    try {
      await execFileAsync("/usr/bin/sips", [
        "-s",
        "format",
        "jpeg",
        "-s",
        "formatOptions",
        "82",
        "-Z",
        String(maxSize),
        absolutePath,
        "--out",
        outFile,
      ]);
      buf = await readFile(outFile);
      mimeType = "image/jpeg";
    } catch {
      buf = await readFile(absolutePath);
    } finally {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  } else {
    buf = await readFile(absolutePath);
  }

  const dataUri = `data:${mimeType};base64,${buf.toString("base64")}`;
  if (imageCache.size >= IMAGE_CACHE_MAX) {
    const firstKey = imageCache.keys().next().value;
    if (firstKey) imageCache.delete(firstKey);
  }
  imageCache.set(cacheKey, { mtimeMs: info.mtimeMs, dataUri, mimeType });
  return { dataUri, mimeType };
}

export async function openLocalPath(
  absolutePath: string,
  mode: "open" | "reveal",
): Promise<{ ok: boolean }> {
  const info = await stat(absolutePath);
  if (process.platform === "darwin") {
    const args = mode === "reveal" ? ["-R", absolutePath] : [absolutePath];
    await execFileAsync("/usr/bin/open", args);
    return { ok: true };
  }
  if (process.platform === "win32") {
    const args =
      mode === "reveal" && info.isFile()
        ? [`/select,${absolutePath}`]
        : [mode === "reveal" ? path.dirname(absolutePath) : absolutePath];
    await execFileAsync("explorer.exe", args);
    return { ok: true };
  }
  const target = mode === "reveal" && info.isFile() ? path.dirname(absolutePath) : absolutePath;
  await execFileAsync("xdg-open", [target]);
  return { ok: true };
}

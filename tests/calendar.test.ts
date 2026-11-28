import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildScheduleRowId,
  parseScheduleMarkdown,
  serializeScheduleMarkdown,
  type ScheduleRow,
} from "../server/schedule-md.ts";
import { buildPresetsAndDefaultBinding, loadBoardItems } from "../server/scanner.ts";
import { buildShareCommand } from "../server/share.ts";
import { buildAgentGuidePrompt, buildSampleScheduleRows } from "../shared/guide.ts";

test("parseScheduleMarkdown & serializeScheduleMarkdown round-trip English and Chinese tables", () => {
  const enDoc = `# Editorial Plan

Intro notes stay intact.

| Title | Platform | Status | Planned | Published | Delivery | Content | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Release v1.2 | Blog | ready | 2026-12-01 |  | deliveries/v12 |  | Needs cover \\| alt |

Footer notes stay intact.
`;

  const parsed = parseScheduleMarkdown(enDoc);
  assert.equal(parsed.foundTable, true);
  assert.equal(parsed.language, "en");
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]?.title, "Release v1.2");
  assert.equal(parsed.rows[0]?.status, "ready");
  assert.equal(parsed.rows[0]?.notes, "Needs cover | alt");

  const reserialized = serializeScheduleMarkdown(parsed.rows, { existingContent: enDoc });
  assert.ok(reserialized.includes("| Title | Platform | Status |"));
  assert.ok(reserialized.includes("Intro notes stay intact."));
  assert.ok(reserialized.includes("Footer notes stay intact."));
  assert.ok(reserialized.includes("Needs cover \\| alt"));
});

test("serializeScheduleMarkdown includes self-describing comment header for new files", () => {
  const enSeeds = buildSampleScheduleRows("2026-12-01", "en");
  const enRows: ScheduleRow[] = enSeeds.map((s) => ({
    id: buildScheduleRowId({
      deliveryPath: s.deliveryPath,
      contentPath: s.contentPath,
      title: s.title,
      platform: s.platform,
      plannedDate: s.plannedDate,
    }),
    ...s,
  }));

  const zhSeeds = buildSampleScheduleRows("2026-12-01", "zh");
  const zhRows: ScheduleRow[] = zhSeeds.map((s) => ({
    id: buildScheduleRowId({
      deliveryPath: s.deliveryPath,
      contentPath: s.contentPath,
      title: s.title,
      platform: s.platform,
      plannedDate: s.plannedDate,
    }),
    ...s,
  }));

  const zhOut = serializeScheduleMarkdown(zhRows, { heading: "测试排期", language: "zh" });
  assert.ok(zhOut.includes("<!--"));
  assert.ok(zhOut.includes("YYYY-MM-DD"));
  assert.equal(parseScheduleMarkdown(zhOut).rows.length, 3);

  const enOut = serializeScheduleMarkdown(enRows, { heading: "Q4 Calendar", language: "en" });
  assert.ok(enOut.includes("| Title | Platform | Status |"));
  assert.ok(enOut.includes("Editorial Calendar (Paseo)"));
  assert.ok(enOut.includes("Product Release Notes"));
  assert.equal(parseScheduleMarkdown(enOut).rows.length, 3);
});

test("buildAgentGuidePrompt includes bound paths and format rules", () => {
  const prompt = buildAgentGuidePrompt({
    scheduleFile: "content/schedule.md",
    deliveryDir: "content/deliveries",
    contentDir: "content/drafts",
    accountLabel: "Product Blog",
  });
  assert.ok(prompt.includes("content/schedule.md"));
  assert.ok(prompt.includes("content/deliveries"));
  assert.ok(prompt.includes("content/drafts"));
  assert.ok(prompt.includes("Product Blog"));
  assert.ok(prompt.includes("YYYY-MM-DD"));
  assert.ok(prompt.includes("published"));
});

test("buildShareCommand uses osascript JXA with argv-only file paths", () => {
  const cmd = buildShareCommand(["/tmp/a 'quoted'.png", "/tmp/b.jpg"]);
  assert.equal(cmd.executable, "/usr/bin/osascript");
  assert.equal(cmd.args[0], "-l");
  assert.equal(cmd.args[1], "JavaScript");
  assert.equal(cmd.args[2], "-e");
  assert.equal(cmd.args[4], "--");
  assert.deepEqual(cmd.args.slice(5), ["/tmp/a 'quoted'.png", "/tmp/b.jpg"]);
  assert.equal(cmd.args[3]?.includes("quoted"), false);
});

test("buildPresetsAndDefaultBinding uses generic schedule.md for standard repos", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "cal-generic-"));
  try {
    await mkdir(path.join(tmpDir, "deliveries", "2026-12-01_Blog_Launch-Post"), {
      recursive: true,
    });
    await writeFile(
      path.join(tmpDir, "deliveries", "2026-12-01_Blog_Launch-Post", "copy.md"),
      "# Launch Post\n",
      "utf8",
    );

    const { defaultBinding, presets } = await buildPresetsAndDefaultBinding(
      "wks_test",
      tmpDir,
      "Product Launch",
    );
    assert.equal(defaultBinding.scheduleFile, "schedule.md");
    assert.equal(defaultBinding.deliveryDir, "deliveries");
    assert.equal(defaultBinding.autoInjectAgentGuide, true);
    assert.ok(presets.some((p) => p.scheduleFile === "schedule.md"));

    const board = await loadBoardItems(tmpDir, defaultBinding);
    assert.equal(board.scheduleFileExists, false);
    assert.equal(board.items.length, 1);
    assert.equal(board.items[0]?.title, "Launch-Post");
    assert.equal(board.items[0]?.platform, "Blog");
    assert.equal(board.items[0]?.hasCopy, true);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

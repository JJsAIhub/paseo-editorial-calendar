import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  createSampleScheduleRpc,
  deleteScheduleItemRpc,
  getItemDetailRpc,
  getWorkspaceBoardRpc,
  openPathRpc,
  readImagePreviewRpc,
  readTextFileRpc,
  saveWorkspaceBindingRpc,
  shareFilesRpc,
  syncDiscoveredRpc,
  upsertScheduleItemRpc,
} from "./shared/contracts";
import { buildAgentGuidePrompt, buildSampleScheduleRows } from "./shared/guide";
import { loadItemDetail, openLocalPath, readImagePreview, readSafeTextFile } from "./server/media";
import {
  buildPresetsAndDefaultBinding,
  loadBoardItems,
  resolveWorkspacePath,
} from "./server/scanner";
import {
  buildScheduleRowId,
  normalizeDateString,
  readScheduleFile,
  writeScheduleFile,
  type ScheduleRow,
} from "./server/schedule-md";
import { shareLocalFiles } from "./server/share";
import { getWorkspaceBinding, setWorkspaceBinding } from "./server/storage";

function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function contribute(server: PluginServerContext) {
  const removeOpenHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.background || request.purpose !== "interactive" || !request.workspaceId) {
      return;
    }
    const binding = await getWorkspaceBinding(request.workspaceId);
    if (!binding || binding.autoInjectAgentGuide === false) {
      return;
    }
    const prompt = buildAgentGuidePrompt(binding);
    const reqWithPrompt = request as typeof request & { appendSystemPrompt?: string[] };
    const existing = Array.isArray(reqWithPrompt.appendSystemPrompt)
      ? reqWithPrompt.appendSystemPrompt
      : [];
    return {
      ...request,
      appendSystemPrompt: [...existing, prompt],
    } as typeof request;
  });

  server.handle(getWorkspaceBoardRpc, async ({ workspaceId, workspaceCwd, workspaceName }) => {
    const saved = await getWorkspaceBinding(workspaceId);
    const { defaultBinding, presets } = await buildPresetsAndDefaultBinding(
      workspaceId,
      workspaceCwd,
      workspaceName,
    );
    const binding = saved
      ? {
          ...saved,
          autoInjectAgentGuide: saved.autoInjectAgentGuide ?? true,
        }
      : defaultBinding;
    const board = await loadBoardItems(workspaceCwd, binding);
    return {
      binding,
      isConfigured: saved !== null,
      scheduleFileExists: board.scheduleFileExists,
      scheduleFileAbsolute: board.scheduleFileAbsolute,
      presets,
      items: board.items,
      warnings: board.warnings,
      host: {
        platform: process.platform,
        canShare: process.platform === "darwin",
      },
      agentGuidePrompt: buildAgentGuidePrompt(binding),
    };
  });

  server.handle(saveWorkspaceBindingRpc, async (input) => {
    const binding = await setWorkspaceBinding({
      workspaceId: input.workspaceId,
      scheduleFile: input.scheduleFile.trim() || "schedule.md",
      deliveryDir: input.deliveryDir?.trim() || null,
      contentDir: input.contentDir?.trim() || null,
      accountLabel: input.accountLabel?.trim() || null,
      autoInjectAgentGuide: input.autoInjectAgentGuide ?? true,
    });

    let createdFile = false;
    let syncedCount = 0;
    if (input.createScheduleIfMissing) {
      const scheduleAbs = resolveWorkspacePath(input.workspaceCwd, binding.scheduleFile);
      const existing = await readScheduleFile(scheduleAbs);
      if (!existing.exists) {
        let initialRows: ScheduleRow[] = [];
        if (input.syncDiscoveredOnCreate) {
          const board = await loadBoardItems(input.workspaceCwd, binding);
          initialRows = board.items.map((item) => ({
            id: item.id,
            title: item.title,
            platform: item.platform,
            status: item.status,
            plannedDate: item.plannedDate,
            publishedDate: item.publishedDate,
            deliveryPath: item.deliveryPath,
            contentPath: item.contentPath,
            notes: item.notes,
          }));
          syncedCount = initialRows.length;
        }
        const heading = binding.accountLabel ? `排期｜${binding.accountLabel}` : "内容排期";
        await writeScheduleFile(scheduleAbs, initialRows, heading);
        createdFile = true;
      }
    }

    return { binding, createdFile, syncedCount };
  });

  server.handle(createSampleScheduleRpc, async (input) => {
    const existingBinding = await getWorkspaceBinding(input.workspaceId);
    const scheduleFile =
      input.scheduleFile?.trim() || existingBinding?.scheduleFile || "schedule.md";
    const binding = await setWorkspaceBinding({
      workspaceId: input.workspaceId,
      scheduleFile,
      deliveryDir: existingBinding?.deliveryDir ?? null,
      contentDir: existingBinding?.contentDir ?? null,
      accountLabel: existingBinding?.accountLabel ?? (input.workspaceName || null),
      autoInjectAgentGuide: existingBinding?.autoInjectAgentGuide ?? true,
    });

    const scheduleAbs = resolveWorkspacePath(input.workspaceCwd, binding.scheduleFile);
    const existing = await readScheduleFile(scheduleAbs);
    if (existing.exists && existing.rows.length > 0) {
      return {
        binding,
        scheduleFileAbsolute: scheduleAbs,
        createdFile: false,
        itemCount: existing.rows.length,
      };
    }

    const lang = input.language ?? "en";
    const sampleSeeds = buildSampleScheduleRows(todayYmd(), lang);
    const rows: ScheduleRow[] = sampleSeeds.map((seed) => ({
      id: buildScheduleRowId({
        deliveryPath: seed.deliveryPath,
        contentPath: seed.contentPath,
        title: seed.title,
        platform: seed.platform,
        plannedDate: seed.plannedDate,
      }),
      ...seed,
    }));

    const heading =
      lang === "zh"
        ? binding.accountLabel
          ? `内容排期｜${binding.accountLabel}`
          : "内容排期"
        : binding.accountLabel
          ? `Editorial Schedule — ${binding.accountLabel}`
          : "Editorial Schedule";
    await writeScheduleFile(scheduleAbs, rows, heading, lang);
    return {
      binding,
      scheduleFileAbsolute: scheduleAbs,
      createdFile: !existing.exists,
      itemCount: rows.length,
    };
  });

  server.handle(upsertScheduleItemRpc, async (input) => {
    const saved = await getWorkspaceBinding(input.workspaceId);
    const { defaultBinding } = await buildPresetsAndDefaultBinding(
      input.workspaceId,
      input.workspaceCwd,
      input.workspaceName,
    );
    const binding = saved ?? (await setWorkspaceBinding(defaultBinding));
    const scheduleAbs = resolveWorkspacePath(input.workspaceCwd, binding.scheduleFile);
    const { rows } = await readScheduleFile(scheduleAbs);

    const plannedDate = normalizeDateString(input.plannedDate);
    const publishedDate = normalizeDateString(input.publishedDate);
    const status = publishedDate ? "published" : input.status;
    const nextRow: ScheduleRow = {
      id: buildScheduleRowId({
        deliveryPath: input.deliveryPath?.trim() || null,
        contentPath: input.contentPath?.trim() || null,
        title: input.title.trim(),
        platform: input.platform.trim() || "未指定",
        plannedDate,
      }),
      title: input.title.trim(),
      platform: input.platform.trim() || "未指定",
      status,
      plannedDate,
      publishedDate,
      deliveryPath: input.deliveryPath?.trim() || null,
      contentPath: input.contentPath?.trim() || null,
      notes: input.notes.trim(),
    };

    const matchIdx = rows.findIndex(
      (r) =>
        (input.originalId && r.id === input.originalId) ||
        r.id === nextRow.id ||
        (nextRow.deliveryPath && r.deliveryPath === nextRow.deliveryPath) ||
        (nextRow.contentPath && r.contentPath === nextRow.contentPath),
    );
    const updated = [...rows];
    if (matchIdx >= 0) {
      updated[matchIdx] = nextRow;
    } else {
      updated.unshift(nextRow);
    }

    const heading = binding.accountLabel ? `排期｜${binding.accountLabel}` : "内容排期";
    await writeScheduleFile(scheduleAbs, updated, heading);
    return { itemId: nextRow.id, scheduleFileAbsolute: scheduleAbs };
  });

  server.handle(deleteScheduleItemRpc, async ({ workspaceId, workspaceCwd, itemId }) => {
    const saved = await getWorkspaceBinding(workspaceId);
    if (!saved) return { deleted: false };
    const scheduleAbs = resolveWorkspacePath(workspaceCwd, saved.scheduleFile);
    const { exists, rows } = await readScheduleFile(scheduleAbs);
    if (!exists) return { deleted: false };
    const filtered = rows.filter((r) => r.id !== itemId);
    if (filtered.length === rows.length) return { deleted: false };
    const heading = saved.accountLabel ? `排期｜${saved.accountLabel}` : "内容排期";
    await writeScheduleFile(scheduleAbs, filtered, heading);
    return { deleted: true };
  });

  server.handle(syncDiscoveredRpc, async ({ workspaceId, workspaceCwd, workspaceName }) => {
    const saved = await getWorkspaceBinding(workspaceId);
    const { defaultBinding } = await buildPresetsAndDefaultBinding(
      workspaceId,
      workspaceCwd,
      workspaceName,
    );
    const binding = saved ?? (await setWorkspaceBinding(defaultBinding));
    const board = await loadBoardItems(workspaceCwd, binding);
    const existingRows = [...board.scheduleRows];
    const discovered = board.items.filter((item) => item.source === "discovered");

    for (const item of discovered) {
      existingRows.push({
        id: item.id,
        title: item.title,
        platform: item.platform,
        status: item.status,
        plannedDate: item.plannedDate,
        publishedDate: item.publishedDate,
        deliveryPath: item.deliveryPath,
        contentPath: item.contentPath,
        notes: item.notes,
      });
    }

    const heading = binding.accountLabel ? `排期｜${binding.accountLabel}` : "内容排期";
    await writeScheduleFile(board.scheduleFileAbsolute, existingRows, heading);
    return {
      addedCount: discovered.length,
      totalCount: existingRows.length,
      scheduleFileAbsolute: board.scheduleFileAbsolute,
    };
  });

  server.handle(getItemDetailRpc, async (input) => loadItemDetail(input));
  server.handle(readTextFileRpc, async ({ absolutePath }) => readSafeTextFile(absolutePath));
  server.handle(readImagePreviewRpc, async ({ absolutePath, maxSize }) =>
    readImagePreview(absolutePath, maxSize),
  );
  server.handle(openPathRpc, async ({ absolutePath, mode }) => openLocalPath(absolutePath, mode));
  server.handle(shareFilesRpc, async ({ paths }) => shareLocalFiles(paths));

  return () => {
    removeOpenHook();
  };
}

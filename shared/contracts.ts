import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const ContentStatusSchema = z.enum([
  "planned",
  "in_progress",
  "ready",
  "scheduled",
  "published",
]);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;

export const WorkspaceBindingSchema = z.object({
  workspaceId: z.string(),
  scheduleFile: z.string(),
  deliveryDir: z.string().nullable(),
  contentDir: z.string().nullable(),
  accountLabel: z.string().nullable(),
  autoInjectAgentGuide: z.boolean().optional(),
});
export type WorkspaceBinding = z.infer<typeof WorkspaceBindingSchema>;

export const BindingPresetSchema = z.object({
  label: z.string(),
  description: z.string(),
  scheduleFile: z.string(),
  deliveryDir: z.string().nullable(),
  contentDir: z.string().nullable(),
  accountLabel: z.string().nullable(),
});
export type BindingPreset = z.infer<typeof BindingPresetSchema>;

export const HostCapabilitiesSchema = z.object({
  platform: z.string(),
  canShare: z.boolean(),
});
export type HostCapabilities = z.infer<typeof HostCapabilitiesSchema>;

export const CalendarItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  platform: z.string(),
  status: ContentStatusSchema,
  plannedDate: z.string().nullable(),
  publishedDate: z.string().nullable(),
  folderDate: z.string().nullable(),
  displayDate: z.string().nullable(),
  deliveryPath: z.string().nullable(),
  contentPath: z.string().nullable(),
  notes: z.string(),
  source: z.enum(["schedule", "merged", "discovered"]),
  accountName: z.string().nullable(),
  versions: z.array(z.string()),
  latestVersion: z.string().nullable(),
  imageCount: z.number(),
  hasCopy: z.boolean(),
  hasPublishRecord: z.boolean(),
});
export type CalendarItem = z.infer<typeof CalendarItemSchema>;

export const GetWorkspaceBoardInputSchema = z.object({
  workspaceId: z.string(),
  workspaceCwd: z.string(),
  workspaceName: z.string(),
});

export const GetWorkspaceBoardOutputSchema = z.object({
  binding: WorkspaceBindingSchema,
  isConfigured: z.boolean(),
  scheduleFileExists: z.boolean(),
  scheduleFileAbsolute: z.string(),
  presets: z.array(BindingPresetSchema),
  items: z.array(CalendarItemSchema),
  warnings: z.array(z.string()),
  host: HostCapabilitiesSchema,
  agentGuidePrompt: z.string(),
});
export type WorkspaceBoardData = z.infer<typeof GetWorkspaceBoardOutputSchema>;

export const SaveWorkspaceBindingInputSchema = z.object({
  workspaceId: z.string(),
  workspaceCwd: z.string(),
  scheduleFile: z.string(),
  deliveryDir: z.string().nullable(),
  contentDir: z.string().nullable(),
  accountLabel: z.string().nullable(),
  autoInjectAgentGuide: z.boolean().optional(),
  createScheduleIfMissing: z.boolean().optional(),
  syncDiscoveredOnCreate: z.boolean().optional(),
});

export const CreateSampleScheduleInputSchema = z.object({
  workspaceId: z.string(),
  workspaceCwd: z.string(),
  workspaceName: z.string(),
  scheduleFile: z.string().optional(),
  language: z.enum(["en", "zh"]).optional(),
});

export const UpsertScheduleItemInputSchema = z.object({
  workspaceId: z.string(),
  workspaceCwd: z.string(),
  workspaceName: z.string(),
  originalId: z.string().nullable(),
  title: z.string(),
  platform: z.string(),
  status: ContentStatusSchema,
  plannedDate: z.string().nullable(),
  publishedDate: z.string().nullable(),
  deliveryPath: z.string().nullable(),
  contentPath: z.string().nullable(),
  notes: z.string(),
});

export const DeleteScheduleItemInputSchema = z.object({
  workspaceId: z.string(),
  workspaceCwd: z.string(),
  itemId: z.string(),
});

export const SyncDiscoveredInputSchema = z.object({
  workspaceId: z.string(),
  workspaceCwd: z.string(),
  workspaceName: z.string(),
});

export const FileEntrySchema = z.object({
  name: z.string(),
  relativePath: z.string(),
  absolutePath: z.string(),
  kind: z.enum(["markdown", "image", "html", "video", "other"]),
  sizeBytes: z.number(),
  group: z.enum(["delivery", "content"]),
  version: z.string().nullable(),
});
export type FileEntry = z.infer<typeof FileEntrySchema>;

export const GetItemDetailInputSchema = z.object({
  workspaceCwd: z.string(),
  deliveryPath: z.string().nullable(),
  contentPath: z.string().nullable(),
  version: z.string().nullable().optional(),
});

export const GetItemDetailOutputSchema = z.object({
  deliveryAbsolute: z.string().nullable(),
  contentAbsolute: z.string().nullable(),
  versions: z.array(z.string()),
  activeVersion: z.string().nullable(),
  copyFile: FileEntrySchema.nullable(),
  copyText: z.string().nullable(),
  copyCodeBlock: z.string().nullable(),
  docs: z.array(FileEntrySchema),
  images: z.array(FileEntrySchema),
  draftImages: z.array(FileEntrySchema),
  files: z.array(FileEntrySchema),
});
export type ItemDetailData = z.infer<typeof GetItemDetailOutputSchema>;

export const ReadTextFileInputSchema = z.object({
  absolutePath: z.string(),
});

export const ReadTextFileOutputSchema = z.object({
  text: z.string(),
  truncated: z.boolean(),
});

export const ReadImagePreviewInputSchema = z.object({
  absolutePath: z.string(),
  maxSize: z.number().int().min(120).max(2000).optional(),
});

export const ReadImagePreviewOutputSchema = z.object({
  dataUri: z.string(),
  mimeType: z.string(),
});

export const OpenPathInputSchema = z.object({
  absolutePath: z.string(),
  mode: z.enum(["open", "reveal"]),
});

export const ShareFilesInputSchema = z.object({
  paths: z.array(z.string()).min(1),
});

export const getWorkspaceBoardRpc = defineRpc({
  name: "calendar.get-board",
  input: GetWorkspaceBoardInputSchema,
  output: GetWorkspaceBoardOutputSchema,
});

export const saveWorkspaceBindingRpc = defineRpc({
  name: "calendar.save-binding",
  input: SaveWorkspaceBindingInputSchema,
  output: z.object({
    binding: WorkspaceBindingSchema,
    createdFile: z.boolean(),
    syncedCount: z.number(),
  }),
});

export const createSampleScheduleRpc = defineRpc({
  name: "calendar.create-sample-schedule",
  input: CreateSampleScheduleInputSchema,
  output: z.object({
    binding: WorkspaceBindingSchema,
    scheduleFileAbsolute: z.string(),
    createdFile: z.boolean(),
    itemCount: z.number(),
  }),
});

export const upsertScheduleItemRpc = defineRpc({
  name: "calendar.upsert-item",
  input: UpsertScheduleItemInputSchema,
  output: z.object({
    itemId: z.string(),
    scheduleFileAbsolute: z.string(),
  }),
});

export const deleteScheduleItemRpc = defineRpc({
  name: "calendar.delete-item",
  input: DeleteScheduleItemInputSchema,
  output: z.object({
    deleted: z.boolean(),
  }),
});

export const syncDiscoveredRpc = defineRpc({
  name: "calendar.sync-discovered",
  input: SyncDiscoveredInputSchema,
  output: z.object({
    addedCount: z.number(),
    totalCount: z.number(),
    scheduleFileAbsolute: z.string(),
  }),
});

export const getItemDetailRpc = defineRpc({
  name: "calendar.get-item-detail",
  input: GetItemDetailInputSchema,
  output: GetItemDetailOutputSchema,
});

export const readTextFileRpc = defineRpc({
  name: "calendar.read-text-file",
  input: ReadTextFileInputSchema,
  output: ReadTextFileOutputSchema,
});

export const readImagePreviewRpc = defineRpc({
  name: "calendar.read-image-preview",
  input: ReadImagePreviewInputSchema,
  output: ReadImagePreviewOutputSchema,
});

export const openPathRpc = defineRpc({
  name: "calendar.open-path",
  input: OpenPathInputSchema,
  output: z.object({ ok: z.boolean() }),
});

export const shareFilesRpc = defineRpc({
  name: "calendar.share-files",
  input: ShareFilesInputSchema,
  output: z.object({ ok: z.boolean(), count: z.number() }),
});

import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Loading,
  Markdown,
  Modal,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import {
  type CalendarItem,
  type ContentStatus,
  type FileEntry,
  getItemDetailRpc,
  openPathRpc,
  readImagePreviewRpc,
  readTextFileRpc,
  shareFilesRpc,
} from "../shared/contracts";
import {
  formatBytes,
  formatShortMd,
  formatTodayYmd,
  getStatusColor,
  getStatusOptions,
} from "./calendar-utils";
import { isZhLocale, messages } from "./messages";

interface DetailDrawerProps {
  theme: PluginTheme;
  mode: "explorer" | "inline" | "compact";
  workspaceCwd: string;
  item: CalendarItem;
  saving: boolean;
  canShare?: boolean;
  hostPlatform?: string;
  onClose?: () => void;
  onPopToExplorer?: () => void;
  onSaveItem: (patch: {
    originalId: string;
    title: string;
    platform: string;
    status: ContentStatus;
    plannedDate: string | null;
    publishedDate: string | null;
    deliveryPath: string | null;
    contentPath: string | null;
    notes: string;
  }) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}

type DetailTab = "copy" | "images" | "files";

function ImageThumbCard({
  file,
  theme,
  selecting,
  selected,
  loadingText,
  noPreviewText,
  onToggleSelect,
  onPress,
}: {
  file: FileEntry;
  theme: PluginTheme;
  selecting: boolean;
  selected: boolean;
  loadingText: string;
  noPreviewText: string;
  onToggleSelect: () => void;
  onPress: () => void;
}) {
  const readPreview = useRpc(readImagePreviewRpc);
  const { data, isLoading } = useQuery({
    queryKey: ["content-calendar", "thumb", file.absolutePath],
    queryFn: () => readPreview({ absolutePath: file.absolutePath, maxSize: 440 }),
    staleTime: 60_000,
  });

  return (
    <Pressable
      onPress={selecting ? onToggleSelect : onPress}
      style={{
        width: "48.5%",
        borderRadius: 8,
        borderWidth: selecting && selected ? 1.5 : 1,
        borderColor: selecting && selected ? theme.colors.accent : theme.colors.border,
        backgroundColor: theme.colors.surface1,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          height: 152,
          backgroundColor: theme.colors.surface0,
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {data?.dataUri ? (
          <Image
            source={{ uri: data.dataUri }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
          />
        ) : (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            {isLoading ? loadingText : noPreviewText}
          </Text>
        )}

        {selecting ? (
          <View
            style={{
              position: "absolute",
              top: 6,
              left: 6,
              width: 22,
              height: 22,
              borderRadius: 6,
              borderWidth: 1.5,
              borderColor: selected ? theme.colors.accent : theme.colors.border,
              backgroundColor: selected ? theme.colors.accent : theme.colors.surface1,
              alignItems: "center",
              justifyContent: "center",
              opacity: selected ? 1 : 0.9,
            }}
          >
            {selected ? (
              <Icon name="Check" size={13} color={theme.colors.accentForeground} />
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 8, paddingVertical: 5, gap: 1 }}>
        <Text
          numberOfLines={1}
          style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "500" }}
        >
          {file.name}
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
          {formatBytes(file.sizeBytes)}
        </Text>
      </View>
    </Pressable>
  );
}

function ImageLightboxModal({
  files,
  index,
  theme,
  canShare,
  revealLabel,
  onChangeIndex,
  onClose,
  onOpenExternal,
  onShareFile,
}: {
  files: readonly FileEntry[];
  index: number | null;
  theme: PluginTheme;
  canShare: boolean;
  revealLabel: string;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
  onOpenExternal: (path: string, mode: "open" | "reveal") => void;
  onShareFile: (path: string) => void;
}) {
  const { t } = useTranslation(messages);
  const file = index !== null ? files[index] ?? null : null;
  const readPreview = useRpc(readImagePreviewRpc);
  const { data, isLoading } = useQuery({
    queryKey: ["content-calendar", "lightbox", file?.absolutePath],
    queryFn: () => readPreview({ absolutePath: file!.absolutePath, maxSize: 1600 }),
    enabled: file !== null,
    staleTime: 60_000,
  });

  return (
    <Modal
      open={file !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={file ? `${file.name} (${(index ?? 0) + 1}/${files.length})` : t("imagePreview")}
      icon={<Icon name="Image" size={16} color={theme.colors.foreground} />}
    >
      <Modal.Content contentContainerStyle={{ gap: 12, padding: 16 }}>
        <View
          style={{
            height: 480,
            borderRadius: 10,
            backgroundColor: theme.colors.surface0,
            borderWidth: 1,
            borderColor: theme.colors.border,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {data?.dataUri ? (
            <Image
              source={{ uri: data.dataUri }}
              style={{ width: "100%", height: "100%" }}
              resizeMode="contain"
            />
          ) : (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
              {isLoading ? t("loadingPreview") : t("imageLoadFailed")}
            </Text>
          )}
        </View>

        {file ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                disabled={(index ?? 0) <= 0}
                onPress={() => onChangeIndex(Math.max(0, (index ?? 0) - 1))}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                  opacity: (index ?? 0) <= 0 ? 0.4 : 1,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>
                  {t("prevImage")}
                </Text>
              </Pressable>
              <Pressable
                disabled={(index ?? 0) >= files.length - 1}
                onPress={() => onChangeIndex(Math.min(files.length - 1, (index ?? 0) + 1))}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                  opacity: (index ?? 0) >= files.length - 1 ? 0.4 : 1,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>
                  {t("nextImage")}
                </Text>
              </Pressable>
            </View>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {canShare ? (
                <Pressable
                  onPress={() => onShareFile(file.absolutePath)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface1,
                  }}
                >
                  <Icon name="Share" size={13} color={theme.colors.foreground} />
                  <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>{t("share")}</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => onOpenExternal(file.absolutePath, "reveal")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                }}
              >
                <Icon name="FolderOpen" size={13} color={theme.colors.foreground} />
                <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>{revealLabel}</Text>
              </Pressable>
              <Pressable
                onPress={() => onOpenExternal(file.absolutePath, "open")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 7,
                  backgroundColor: theme.colors.accent,
                }}
              >
                <Icon name="ExternalLink" size={13} color={theme.colors.accentForeground} />
                <Text
                  style={{ color: theme.colors.accentForeground, fontSize: 12, fontWeight: "600" }}
                >
                  {t("openOriginal")}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </Modal.Content>
    </Modal>
  );
}

export function DetailDrawer({
  theme,
  mode,
  workspaceCwd,
  item,
  saving,
  canShare = true,
  hostPlatform = "darwin",
  onClose,
  onPopToExplorer,
  onSaveItem,
  onDeleteItem,
}: DetailDrawerProps) {
  const { locale, t } = useTranslation(messages);
  const isZh = isZhLocale(locale);
  const statusOptions = getStatusOptions(isZh);
  const isMac = hostPlatform === "darwin";
  const revealShortLabel = isMac ? t("finderShort") : t("folderShort");
  const revealLongLabel = isMac ? t("finderLong") : t("folderLong");

  const toast = useToast();
  const getDetail = useRpc(getItemDetailRpc);
  const readText = useRpc(readTextFileRpc);
  const openPath = useRpc(openPathRpc);
  const shareFiles = useRpc(shareFilesRpc);

  const [tab, setTab] = useState<DetailTab>("copy");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(item.latestVersion);
  const [selectedDocPath, setSelectedDocPath] = useState<string | null>(null);
  const [imageSource, setImageSource] = useState<"delivery" | "draft">("delivery");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectingImages, setSelectingImages] = useState(false);
  const [selectedImagePaths, setSelectedImagePaths] = useState<readonly string[]>([]);
  const [sharing, setSharing] = useState(false);

  const [title, setTitle] = useState(item.title);
  const [platform, setPlatform] = useState(item.platform);
  const [status, setStatus] = useState<ContentStatus>(item.status);
  const [plannedDate, setPlannedDate] = useState(item.plannedDate ?? "");
  const [publishedDate, setPublishedDate] = useState(item.publishedDate ?? "");
  const [notes, setNotes] = useState(item.notes);
  const [editorExpanded, setEditorExpanded] = useState(false);

  useEffect(() => {
    setTitle(item.title);
    setPlatform(item.platform);
    setStatus(item.status);
    setPlannedDate(item.plannedDate ?? "");
    setPublishedDate(item.publishedDate ?? "");
    setNotes(item.notes);
    setSelectedVersion(item.latestVersion);
    setSelectedDocPath(null);
    setImageSource("delivery");
    setLightboxIndex(null);
    setSelectingImages(false);
    setSelectedImagePaths([]);
    setEditorExpanded(false);
  }, [
    item.id,
    item.latestVersion,
    item.plannedDate,
    item.publishedDate,
    item.status,
    item.notes,
    item.title,
    item.platform,
  ]);

  const detailQuery = useQuery({
    queryKey: [
      "content-calendar",
      "detail",
      workspaceCwd,
      item.deliveryPath,
      item.contentPath,
      selectedVersion,
    ],
    queryFn: () =>
      getDetail({
        workspaceCwd,
        deliveryPath: item.deliveryPath,
        contentPath: item.contentPath,
        version: selectedVersion,
      }),
  });

  const detail = detailQuery.data;
  const activeDocFile = useMemo(() => {
    if (!detail) return null;
    if (selectedDocPath) {
      return detail.docs.find((d) => d.absolutePath === selectedDocPath) ?? detail.copyFile;
    }
    return detail.copyFile;
  }, [detail, selectedDocPath]);

  const docTextQuery = useQuery({
    queryKey: ["content-calendar", "text", activeDocFile?.absolutePath],
    queryFn: () => readText({ absolutePath: activeDocFile!.absolutePath }),
    enabled:
      activeDocFile !== null && activeDocFile.absolutePath !== detail?.copyFile?.absolutePath,
  });

  const shownDocText =
    activeDocFile && activeDocFile.absolutePath === detail?.copyFile?.absolutePath
      ? detail.copyText
      : (docTextQuery.data?.text ?? null);

  const visibleImages =
    imageSource === "draft" ? (detail?.draftImages ?? []) : (detail?.images ?? []);

  const selectedVisiblePaths = useMemo(() => {
    const visibleSet = new Set(visibleImages.map((img) => img.absolutePath));
    return selectedImagePaths.filter((p) => visibleSet.has(p));
  }, [visibleImages, selectedImagePaths]);

  const allVisibleSelected =
    visibleImages.length > 0 && selectedVisiblePaths.length === visibleImages.length;

  const toggleImageSelection = (absPath: string) => {
    setSelectedImagePaths((prev) =>
      prev.includes(absPath) ? prev.filter((p) => p !== absPath) : [...prev, absPath],
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleImages.map((img) => img.absolutePath));
      setSelectedImagePaths((prev) => prev.filter((p) => !visibleSet.has(p)));
    } else {
      setSelectedImagePaths(visibleImages.map((img) => img.absolutePath));
    }
  };

  const handleSharePaths = async (paths: readonly string[]) => {
    if (paths.length === 0) {
      toast.show(t("shareSelectFirst"), { variant: "info" });
      return;
    }
    setSharing(true);
    try {
      const res = await shareFiles({ paths: [...paths] });
      toast.show(t("shareOpened", { count: res.count }), { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setSharing(false);
    }
  };

  const isDirty =
    title.trim() !== item.title ||
    platform.trim() !== item.platform ||
    status !== item.status ||
    (plannedDate.trim() || null) !== item.plannedDate ||
    (publishedDate.trim() || null) !== item.publishedDate ||
    notes.trim() !== item.notes;

  const handleOpenPath = async (absPath: string, openMode: "open" | "reveal") => {
    try {
      await openPath({ absolutePath: absPath, mode: openMode });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await copyText(text);
      toast.show(t("copiedLabel", { label }), { variant: "success" });
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  const saveWithOverrides = async (overrides?: {
    status?: ContentStatus;
    plannedDate?: string | null;
    publishedDate?: string | null;
  }) => {
    const nextStatus = overrides?.status ?? status;
    const nextPlanned =
      overrides && "plannedDate" in overrides
        ? (overrides.plannedDate ?? null)
        : plannedDate.trim() || null;
    const nextPublished =
      overrides && "publishedDate" in overrides
        ? (overrides.publishedDate ?? null)
        : publishedDate.trim() || null;
    await onSaveItem({
      originalId: item.id,
      title: title.trim() || item.title,
      platform: platform.trim() || item.platform,
      status: nextStatus,
      plannedDate: nextPlanned,
      publishedDate: nextPublished,
      deliveryPath: item.deliveryPath,
      contentPath: item.contentPath,
      notes: notes.trim(),
    });
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: mode === "inline" ? undefined : 1,
          width: mode === "inline" ? 440 : "100%",
          borderLeftWidth: mode === "inline" ? 1 : 0,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        },
        header: {
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          gap: 6,
        },
        titleRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        title: { color: theme.colors.foreground, fontSize: 14, fontWeight: "700", flex: 1 },
        muted: { color: theme.colors.foregroundMuted, fontSize: 11 },
        metaRow: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        },
        iconBtn: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 7,
          paddingVertical: 4,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        iconBtnActive: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        iconBtnText: { color: theme.colors.foreground, fontSize: 11, fontWeight: "500" },
        pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 5, alignItems: "center" },
        statusPill: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 7,
          paddingVertical: 3,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        pillActive: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        statusPillText: { color: theme.colors.foreground, fontSize: 11, fontWeight: "500" },
        dateSummaryBtn: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 7,
          paddingVertical: 3,
          borderRadius: 6,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        editorBox: {
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          gap: 8,
        },
        dateRow: { flexDirection: "row", gap: 8 },
        dateCol: { flex: 1, gap: 4 },
        smallLabel: { color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" },
        input: {
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 6,
          paddingHorizontal: 8,
          paddingVertical: 5,
          color: theme.colors.foreground,
          backgroundColor: theme.colors.surface0,
          fontSize: 12,
        },
        quickBtn: {
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 4,
          backgroundColor: theme.colors.surface2,
        },
        quickBtnText: { color: theme.colors.foregroundMuted, fontSize: 11 },
        actionBtnPrimary: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 9,
          paddingVertical: 5,
          borderRadius: 6,
          backgroundColor: theme.colors.accent,
        },
        actionTextPrimary: { color: theme.colors.accentForeground, fontSize: 11, fontWeight: "600" },
        tabsBar: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          gap: 6,
        },
        tabsGroup: { flexDirection: "row", alignItems: "center", gap: 4 },
        tabBtn: {
          paddingHorizontal: 8,
          paddingVertical: 7,
          borderBottomWidth: 2,
          borderBottomColor: "transparent",
        },
        tabBtnActive: {
          borderBottomColor: theme.colors.accent,
        },
        tabText: { color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" },
        tabTextActive: { color: theme.colors.foreground },
        body: { flex: 1 },
        bodyContent: { padding: 12, gap: 10 },
        imageGrid: {
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          justifyContent: "space-between",
        },
        fileRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingVertical: 7,
          paddingHorizontal: 10,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
      }),
    [theme, mode],
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {mode === "compact" && onClose ? (
            <Pressable onPress={onClose} style={styles.iconBtn}>
              <Icon name="ArrowLeft" size={13} color={theme.colors.foreground} />
            </Pressable>
          ) : null}
          <Text numberOfLines={1} style={styles.title}>
            {item.title}
          </Text>
          {detail?.deliveryAbsolute ? (
            <Pressable
              onPress={() => {
                void handleOpenPath(detail.deliveryAbsolute!, "open");
              }}
              style={styles.iconBtn}
            >
              <Icon name="FolderOpen" size={12} color={theme.colors.foregroundMuted} />
              <Text style={styles.iconBtnText}>{t("deliveryBtn")}</Text>
            </Pressable>
          ) : null}
          {detail?.contentAbsolute ? (
            <Pressable
              onPress={() => {
                void handleOpenPath(detail.contentAbsolute!, "open");
              }}
              style={styles.iconBtn}
            >
              <Icon name="Folder" size={12} color={theme.colors.foregroundMuted} />
              <Text style={styles.iconBtnText}>{t("contentBtn")}</Text>
            </Pressable>
          ) : null}
          {mode === "inline" && onPopToExplorer ? (
            <Pressable onPress={onPopToExplorer} style={styles.iconBtn}>
              <Icon name="PanelRightOpen" size={12} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
          {mode === "inline" && onClose ? (
            <Pressable onPress={onClose} style={styles.iconBtn}>
              <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.metaRow}>
          <View style={styles.pillRow}>
            {statusOptions.map((opt) => {
              const active = status === opt.value;
              const dotColor = getStatusColor(opt.value, theme);
              return (
                <Pressable
                  key={opt.value}
                  disabled={saving}
                  onPress={() => {
                    setStatus(opt.value);
                    const nextPub =
                      opt.value === "published"
                        ? publishedDate.trim() || formatTodayYmd()
                        : null;
                    setPublishedDate(nextPub ?? "");
                    void saveWithOverrides({ status: opt.value, publishedDate: nextPub });
                  }}
                  style={[styles.statusPill, active && styles.pillActive]}
                >
                  <View
                    style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dotColor }}
                  />
                  <Text style={styles.statusPillText}>{opt.shortLabel}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => setEditorExpanded((v) => !v)}
            style={[styles.dateSummaryBtn, editorExpanded && styles.pillActive]}
          >
            <Icon name="CalendarClock" size={12} color={theme.colors.foregroundMuted} />
            <Text style={styles.muted}>
              {t("dateSummary", {
                planned: formatShortMd(item.plannedDate),
                published: formatShortMd(item.publishedDate),
              })}
            </Text>
            <Icon
              name={editorExpanded ? "ChevronUp" : "ChevronDown"}
              size={12}
              color={theme.colors.foregroundMuted}
            />
          </Pressable>
        </View>
      </View>

      {editorExpanded ? (
        <View style={styles.editorBox}>
          <View style={styles.dateRow}>
            <View style={styles.dateCol}>
              <Text style={styles.smallLabel}>{t("fieldTitle")}</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={t("fieldTitle")}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={styles.input}
              />
            </View>
            <View style={{ width: 110, gap: 4 }}>
              <Text style={styles.smallLabel}>{t("fieldPlatform")}</Text>
              <TextInput
                value={platform}
                onChangeText={setPlatform}
                placeholder={t("fieldPlatform")}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.dateRow}>
            <View style={styles.dateCol}>
              <Text style={styles.smallLabel}>{t("fieldPlannedDate")}</Text>
              <TextInput
                value={plannedDate}
                onChangeText={setPlannedDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.colors.foregroundMuted}
                style={styles.input}
              />
              <View style={styles.pillRow}>
                <Pressable onPress={() => setPlannedDate(formatTodayYmd(0))} style={styles.quickBtn}>
                  <Text style={styles.quickBtnText}>{t("today")}</Text>
                </Pressable>
                <Pressable onPress={() => setPlannedDate(formatTodayYmd(1))} style={styles.quickBtn}>
                  <Text style={styles.quickBtnText}>{t("tomorrow")}</Text>
                </Pressable>
                <Pressable onPress={() => setPlannedDate(formatTodayYmd(2))} style={styles.quickBtn}>
                  <Text style={styles.quickBtnText}>{t("dayAfter")}</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.dateCol}>
              <Text style={styles.smallLabel}>{t("fieldPublishedDate")}</Text>
              <TextInput
                value={publishedDate}
                onChangeText={setPublishedDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.colors.foregroundMuted}
                style={styles.input}
              />
              <View style={styles.pillRow}>
                <Pressable
                  onPress={() => {
                    const today = formatTodayYmd(0);
                    setPublishedDate(today);
                    setStatus("published");
                  }}
                  style={styles.quickBtn}
                >
                  <Text style={styles.quickBtnText}>{t("publishedToday")}</Text>
                </Pressable>
                {publishedDate ? (
                  <Pressable onPress={() => setPublishedDate("")} style={styles.quickBtn}>
                    <Text style={styles.quickBtnText}>{t("clear")}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder={t("fieldNotesPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />

          <View style={styles.metaRow}>
            <View style={styles.pillRow}>
              {isDirty || item.source === "discovered" ? (
                <Pressable
                  disabled={saving}
                  onPress={() => {
                    void saveWithOverrides();
                  }}
                  style={styles.actionBtnPrimary}
                >
                  <Icon name="Save" size={12} color={theme.colors.accentForeground} />
                  <Text style={styles.actionTextPrimary}>
                    {saving
                      ? t("saving")
                      : item.source === "discovered"
                        ? t("addToSchedule")
                        : t("saveItem")}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => setEditorExpanded(false)} style={styles.iconBtn}>
                <Text style={styles.iconBtnText}>{t("collapse")}</Text>
              </Pressable>
            </View>

            {item.source !== "discovered" ? (
              <Pressable
                onPress={() => {
                  void onDeleteItem(item.id);
                }}
                style={styles.iconBtn}
              >
                <Icon name="Trash2" size={12} color={theme.colors.statusDanger} />
                <Text style={[styles.iconBtnText, { color: theme.colors.statusDanger }]}>
                  {t("removeFromSchedule")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.tabsBar}>
        <View style={styles.tabsGroup}>
          {(
            [
              {
                id: "copy",
                label: `${t("tabCopy")}${detail?.docs.length ? ` (${detail.docs.length})` : ""}`,
              },
              {
                id: "images",
                label: t("tabImages", {
                  count: (detail?.images.length ?? 0) + (detail?.draftImages.length ?? 0),
                }),
              },
              {
                id: "files",
                label: t("tabFiles", { count: detail?.files.length ?? 0 }),
              },
            ] as const
          ).map((tabEntry) => {
            const active = tab === tabEntry.id;
            return (
              <Pressable
                key={tabEntry.id}
                onPress={() => setTab(tabEntry.id)}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {tabEntry.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.tabsGroup}>
          {tab === "copy" && activeDocFile ? (
            <>
              {activeDocFile.absolutePath === detail?.copyFile?.absolutePath &&
              detail.copyCodeBlock ? (
                <Pressable
                  onPress={() => {
                    void handleCopy(detail.copyCodeBlock!, t("tabCopy"));
                  }}
                  style={styles.actionBtnPrimary}
                >
                  <Icon name="Copy" size={11} color={theme.colors.accentForeground} />
                  <Text style={styles.actionTextPrimary}>{t("copyBody")}</Text>
                </Pressable>
              ) : null}
              {shownDocText ? (
                <Pressable
                  onPress={() => {
                    void handleCopy(shownDocText, activeDocFile.name);
                  }}
                  style={styles.iconBtn}
                >
                  <Icon name="ClipboardCopy" size={12} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  void handleOpenPath(activeDocFile.absolutePath, "open");
                }}
                style={styles.iconBtn}
              >
                <Icon name="ExternalLink" size={12} color={theme.colors.foregroundMuted} />
              </Pressable>
            </>
          ) : null}

          {tab === "images" && detail ? (
            <>
              {detail.draftImages.length > 0 ? (
                <>
                  <Pressable
                    onPress={() => setImageSource("delivery")}
                    style={[styles.statusPill, imageSource === "delivery" && styles.pillActive]}
                  >
                    <Text style={styles.statusPillText}>
                      {t("deliveryImages", { count: detail.images.length })}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setImageSource("draft")}
                    style={[styles.statusPill, imageSource === "draft" && styles.pillActive]}
                  >
                    <Text style={styles.statusPillText}>
                      {t("draftImages", { count: detail.draftImages.length })}
                    </Text>
                  </Pressable>
                </>
              ) : null}
              {canShare && visibleImages.length > 0 ? (
                <Pressable
                  onPress={() => {
                    if (selectingImages) {
                      setSelectingImages(false);
                      setSelectedImagePaths([]);
                    } else {
                      setSelectingImages(true);
                    }
                  }}
                  style={[styles.statusPill, selectingImages && styles.pillActive]}
                >
                  <Text style={styles.statusPillText}>
                    {selectingImages ? t("done") : t("select")}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </View>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {detailQuery.isLoading ? (
          <View style={{ paddingVertical: 32 }}>
            <Loading />
          </View>
        ) : tab === "copy" ? (
          <>
            {detail && (detail.versions.length > 0 || detail.docs.length > 1) ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, alignItems: "center" }}
              >
                {detail.versions.map((ver) => {
                  const active = (detail.activeVersion ?? selectedVersion) === ver;
                  return (
                    <Pressable
                      key={`ver-${ver}`}
                      onPress={() => {
                        setSelectedVersion(ver);
                        setSelectedDocPath(null);
                      }}
                      style={[styles.statusPill, active && styles.pillActive]}
                    >
                      <Text style={styles.statusPillText}>{ver}</Text>
                    </Pressable>
                  );
                })}
                {detail.docs.map((doc) => {
                  const active = activeDocFile?.absolutePath === doc.absolutePath;
                  const tag = doc.group === "delivery" ? t("deliveryTag") : t("contentTag");
                  return (
                    <Pressable
                      key={doc.absolutePath}
                      onPress={() => setSelectedDocPath(doc.absolutePath)}
                      style={[styles.statusPill, active && styles.pillActive]}
                    >
                      <Text style={styles.statusPillText}>
                        {doc.name} ({tag})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {shownDocText ? (
              <View
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                }}
              >
                <Markdown>{shownDocText}</Markdown>
              </View>
            ) : (
              <Text style={styles.muted}>{t("noCopyFile")}</Text>
            )}
          </>
        ) : tab === "images" ? (
          visibleImages.length > 0 ? (
            <View style={{ gap: 10 }}>
              {selectingImages ? (
                <View style={styles.metaRow}>
                  <View style={styles.pillRow}>
                    <Pressable
                      onPress={toggleSelectAllVisible}
                      style={[styles.iconBtn, allVisibleSelected && styles.iconBtnActive]}
                    >
                      <Icon
                        name={allVisibleSelected ? "CheckSquare" : "Square"}
                        size={12}
                        color={
                          allVisibleSelected ? theme.colors.accent : theme.colors.foregroundMuted
                        }
                      />
                      <Text style={styles.iconBtnText}>
                        {allVisibleSelected
                          ? t("unselectAll", { count: visibleImages.length })
                          : t("selectAll", { count: visibleImages.length })}
                      </Text>
                    </Pressable>
                    {selectedVisiblePaths.length > 0 && !allVisibleSelected ? (
                      <Pressable
                        onPress={() => setSelectedImagePaths([])}
                        style={styles.quickBtn}
                      >
                        <Text style={styles.quickBtnText}>
                          {t("selectedClear", { count: selectedVisiblePaths.length })}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <Pressable
                    disabled={sharing}
                    onPress={() => {
                      void handleSharePaths(selectedVisiblePaths);
                    }}
                    style={[
                      selectedVisiblePaths.length > 0 ? styles.actionBtnPrimary : styles.iconBtn,
                      sharing && { opacity: 0.5 },
                    ]}
                  >
                    <Icon
                      name="Share"
                      size={12}
                      color={
                        selectedVisiblePaths.length > 0
                          ? theme.colors.accentForeground
                          : theme.colors.foregroundMuted
                      }
                    />
                    <Text
                      style={
                        selectedVisiblePaths.length > 0
                          ? styles.actionTextPrimary
                          : styles.iconBtnText
                      }
                    >
                      {sharing
                        ? t("sharing")
                        : selectedVisiblePaths.length > 0
                          ? t("shareCount", { count: selectedVisiblePaths.length })
                          : t("share")}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.imageGrid}>
                {visibleImages.map((img, idx) => (
                  <ImageThumbCard
                    key={img.absolutePath}
                    file={img}
                    theme={theme}
                    selecting={selectingImages}
                    selected={selectedVisiblePaths.includes(img.absolutePath)}
                    loadingText={t("loadingPreview")}
                    noPreviewText={t("noPreview")}
                    onToggleSelect={() => toggleImageSelection(img.absolutePath)}
                    onPress={() => setLightboxIndex(idx)}
                  />
                ))}
              </View>
            </View>
          ) : (
            <Text style={styles.muted}>{t("noImages")}</Text>
          )
        ) : (
          <View style={{ gap: 6 }}>
            {detail && detail.files.length > 0 ? (
              detail.files.map((file) => (
                <View key={file.absolutePath} style={styles.fileRow}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}
                    >
                      {file.name}
                    </Text>
                    <Text numberOfLines={1} style={styles.muted}>
                      {file.group === "delivery" ? t("deliveryTag") : t("contentTag")} ·{" "}
                      {formatBytes(file.sizeBytes)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 5 }}>
                    {file.kind === "markdown" ? (
                      <Pressable
                        onPress={() => {
                          setSelectedDocPath(file.absolutePath);
                          setTab("copy");
                        }}
                        style={styles.quickBtn}
                      >
                        <Text style={styles.quickBtnText}>{t("preview")}</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => {
                        void handleOpenPath(file.absolutePath, "open");
                      }}
                      style={styles.quickBtn}
                    >
                      <Text style={styles.quickBtnText}>{t("open")}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        void handleOpenPath(file.absolutePath, "reveal");
                      }}
                      style={styles.quickBtn}
                    >
                      <Text style={styles.quickBtnText}>{revealShortLabel}</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.muted}>{t("noFiles")}</Text>
            )}
          </View>
        )}
      </ScrollView>

      <ImageLightboxModal
        files={visibleImages}
        index={lightboxIndex}
        theme={theme}
        canShare={canShare}
        revealLabel={revealLongLabel}
        onChangeIndex={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onOpenExternal={(abs, openMode) => {
          void handleOpenPath(abs, openMode);
        }}
        onShareFile={(abs) => {
          void handleSharePaths([abs]);
        }}
      />
    </View>
  );
}

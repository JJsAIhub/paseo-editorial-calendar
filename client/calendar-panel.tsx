import {
  type PluginWorkspacePanelProps,
  useRpc,
  useTabState,
  useTranslation,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { z } from "zod";
import {
  type CalendarItem,
  type ContentStatus,
  type WorkspaceBoardData,
  createSampleScheduleRpc,
  deleteScheduleItemRpc,
  getWorkspaceBoardRpc,
  openPathRpc,
  saveWorkspaceBindingRpc,
  syncDiscoveredRpc,
  upsertScheduleItemRpc,
} from "../shared/contracts";
import { BindingModal } from "./binding-modal";
import {
  CalendarDragOverlay,
  DraggableCalendarItem,
  useCalendarDrag,
} from "./calendar-drag";
import {
  buildMonthGrid,
  formatMonthKey,
  formatMonthTitle,
  formatShortMd,
  formatTodayYmd,
  getStatusColor,
  getStatusLabel,
  getStatusOptions,
  getWeekdayLabels,
  parseMonthKey,
  shiftMonthKey,
  shortPlatform,
} from "./calendar-utils";
import { DetailDrawer } from "./detail-drawer";
import { GuideModal } from "./guide-modal";
import { ItemEditorModal } from "./item-editor-modal";
import { isZhLocale, messages } from "./messages";
import {
  openItemInRightWindow,
  setSelectedItemId,
  useSelectedItemId,
} from "./selection-store";

type ListSortMode = "nearest" | "asc" | "desc";

const LIST_SORT_META: Record<
  ListSortMode,
  { key: "sortNearest" | "sortAsc" | "sortDesc"; icon: string; next: ListSortMode }
> = {
  nearest: { key: "sortNearest", icon: "CalendarClock", next: "asc" },
  asc: { key: "sortAsc", icon: "ArrowUpNarrowWide", next: "desc" },
  desc: { key: "sortDesc", icon: "ArrowDownWideNarrow", next: "nearest" },
};

function slotRank(notes: string): number {
  if (notes.includes("早档")) return 0;
  if (notes.includes("午档")) return 1;
  if (notes.includes("晚档")) return 2;
  return 1;
}

function compareSameDay(a: CalendarItem, b: CalendarItem): number {
  const sr = slotRank(a.notes) - slotRank(b.notes);
  if (sr !== 0) return sr;
  return a.title.localeCompare(b.title, undefined, { numeric: true });
}

function sortListItems(items: readonly CalendarItem[], mode: ListSortMode): CalendarItem[] {
  const today = formatTodayYmd();
  return [...items].sort((a, b) => {
    const da = a.displayDate;
    const db = b.displayDate;
    if (!da && !db) return compareSameDay(a, b);
    if (!da) return 1;
    if (!db) return -1;

    if (mode === "asc") {
      if (da !== db) return da.localeCompare(db);
      return compareSameDay(a, b);
    }
    if (mode === "desc") {
      if (da !== db) return db.localeCompare(da);
      return compareSameDay(a, b);
    }

    const aUpcoming = da >= today;
    const bUpcoming = db >= today;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    if (da !== db) {
      return aUpcoming ? da.localeCompare(db) : db.localeCompare(da);
    }
    return compareSameDay(a, b);
  });
}

const TabStateSchema = z.object({
  view: z.enum(["calendar", "list"]),
  month: z.string(),
  detailPlacement: z.enum(["explorer", "inline"]).optional(),
  listSort: z.enum(["nearest", "asc", "desc"]).optional(),
});

export function CalendarPanel({ theme, layout, workspaceId, tab }: PluginWorkspacePanelProps) {
  const { locale, t } = useTranslation(messages);
  const isZh = isZhLocale(locale);
  const statusOptions = getStatusOptions(isZh);
  const weekdayLabels = getWeekdayLabels(isZh);

  const workspace = useWorkspace(workspaceId, (w) => ({
    name: w.title ?? w.name,
    directory: w.directory,
  }));
  const toast = useToast();
  const queryClient = useQueryClient();

  const getBoard = useRpc(getWorkspaceBoardRpc);
  const saveBinding = useRpc(saveWorkspaceBindingRpc);
  const createSampleSchedule = useRpc(createSampleScheduleRpc);
  const upsertItem = useRpc(upsertScheduleItemRpc);
  const deleteItem = useRpc(deleteScheduleItemRpc);
  const syncDiscovered = useRpc(syncDiscoveredRpc);
  const openPath = useRpc(openPathRpc);

  const now = new Date();
  const defaultMonth = formatMonthKey(now.getFullYear(), now.getMonth());
  const [tabState, setTabState] = useTabState(tab, TabStateSchema, {
    view: "calendar",
    month: defaultMonth,
    detailPlacement: "explorer",
    listSort: "nearest",
  });

  const detailPlacement = tabState.detailPlacement ?? "explorer";
  const listSort: ListSortMode = tabState.listSort ?? "nearest";
  const selectedItemId = useSelectedItemId(workspaceId);
  const [inlineDetailOpen, setInlineDetailOpen] = useState(false);

  const [statusFilter, setStatusFilter] = useState<ContentStatus | "all">("all");
  const [searchText, setSearchText] = useState("");
  const [bindingModalOpen, setBindingModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [createModalDate, setCreateModalDate] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [mutating, setMutating] = useState(false);

  const workspaceCwd = workspace?.directory ?? "";
  const workspaceName = workspace?.name ?? "";

  const boardQuery = useQuery({
    queryKey: ["content-calendar", "board", workspaceId, workspaceCwd],
    queryFn: () =>
      getBoard({
        workspaceId,
        workspaceCwd,
        workspaceName,
      }),
    enabled: Boolean(workspaceCwd),
  });

  const board = boardQuery.data;

  const filteredItems = useMemo(() => {
    if (!board) return [];
    const q = searchText.trim().toLowerCase();
    return board.items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.platform.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        (item.accountName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [board, statusFilter, searchText]);

  const sortedListItems = useMemo(
    () => sortListItems(filteredItems, listSort),
    [filteredItems, listSort],
  );

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    const undated: CalendarItem[] = [];
    for (const item of filteredItems) {
      if (item.displayDate) {
        const list = map.get(item.displayDate) ?? [];
        list.push(item);
        map.set(item.displayDate, list);
      } else {
        undated.push(item);
      }
    }
    return { map, undated };
  }, [filteredItems]);

  const selectedItem = useMemo(() => {
    if (!selectedItemId || !board) return null;
    return board.items.find((item) => item.id === selectedItemId) ?? null;
  }, [board, selectedItemId]);

  const monthWeeks = useMemo(() => buildMonthGrid(tabState.month), [tabState.month]);
  const { year: activeYear, monthIndex: activeMonthIndex } = useMemo(
    () => parseMonthKey(tabState.month),
    [tabState.month],
  );

  const discoveredCount = useMemo(
    () => board?.items.filter((i) => i.source === "discovered").length ?? 0,
    [board],
  );

  const refreshBoard = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["content-calendar", "board", workspaceId],
    });
  };

  const handleDropOnDate = async (item: CalendarItem, targetDate: string) => {
    const isPublished = item.status === "published";
    const nextPlanned = isPublished ? item.plannedDate : targetDate;
    const nextPublished = isPublished ? targetDate : item.publishedDate;
    const queryKey = ["content-calendar", "board", workspaceId, workspaceCwd] as const;
    const previous = queryClient.getQueryData<WorkspaceBoardData>(queryKey);

    if (previous) {
      queryClient.setQueryData<WorkspaceBoardData>(queryKey, {
        ...previous,
        items: previous.items.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                plannedDate: nextPlanned,
                publishedDate: nextPublished,
                displayDate: targetDate,
                source: entry.source === "discovered" ? "merged" : entry.source,
              }
            : entry,
        ),
      });
    }

    setMutating(true);
    try {
      const res = await upsertItem({
        workspaceId,
        workspaceCwd,
        workspaceName,
        originalId: item.id,
        title: item.title,
        platform: item.platform,
        status: item.status,
        plannedDate: nextPlanned,
        publishedDate: nextPublished,
        deliveryPath: item.deliveryPath,
        contentPath: item.contentPath,
        notes: item.notes,
      });
      if (selectedItemId === item.id) {
        setSelectedItemId(workspaceId, res.itemId);
      }
      await refreshBoard();
      toast.show(t("movedDate", { title: item.title, date: targetDate }), { variant: "success" });
    } catch (err) {
      if (previous) {
        queryClient.setQueryData(queryKey, previous);
      }
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  const drag = useCalendarDrag((item, targetDate) => {
    void handleDropOnDate(item, targetDate);
  });

  const handleSelectItem = (itemId: string) => {
    if (drag.justDropped()) return;
    if (layout.compact) {
      setSelectedItemId(workspaceId, itemId);
      setInlineDetailOpen(true);
      return;
    }
    if (detailPlacement === "explorer") {
      setInlineDetailOpen(false);
      openItemInRightWindow(workspaceId, itemId);
    } else {
      setSelectedItemId(workspaceId, itemId);
      setInlineDetailOpen(true);
    }
  };

  const handleSaveBinding = async (input: {
    scheduleFile: string;
    deliveryDir: string | null;
    contentDir: string | null;
    accountLabel: string | null;
    autoInjectAgentGuide: boolean;
    createScheduleIfMissing: boolean;
    syncDiscoveredOnCreate: boolean;
  }) => {
    setMutating(true);
    try {
      const res = await saveBinding({
        workspaceId,
        workspaceCwd,
        ...input,
      });
      setBindingModalOpen(false);
      await refreshBoard();
      if (res.createdFile) {
        toast.show(
          res.syncedCount > 0
            ? t("scheduleCreatedSynced", { count: res.syncedCount })
            : t("scheduleCreated"),
          { variant: "success" },
        );
      } else {
        toast.show(t("bindingUpdated"), { variant: "success" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  const handleCreateSampleSchedule = async () => {
    setMutating(true);
    try {
      const res = await createSampleSchedule({
        workspaceId,
        workspaceCwd,
        workspaceName,
        scheduleFile: board?.binding.scheduleFile,
        language: isZh ? "zh" : "en",
      });
      await refreshBoard();
      toast.show(
        res.createdFile
          ? t("sampleCreated", { file: res.binding.scheduleFile, count: res.itemCount })
          : t("scheduleBound", { file: res.binding.scheduleFile }),
        { variant: "success" },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  const handleUpsertItem = async (input: {
    originalId: string | null;
    title: string;
    platform: string;
    status: ContentStatus;
    plannedDate: string | null;
    publishedDate: string | null;
    deliveryPath: string | null;
    contentPath: string | null;
    notes: string;
  }) => {
    setMutating(true);
    try {
      const res = await upsertItem({
        workspaceId,
        workspaceCwd,
        workspaceName,
        ...input,
      });
      setSelectedItemId(workspaceId, res.itemId);
      setCreateModalOpen(false);
      await refreshBoard();
      toast.show(t("itemSaved"), { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    setMutating(true);
    try {
      const res = await deleteItem({ workspaceId, workspaceCwd, itemId });
      if (res.deleted) {
        setSelectedItemId(workspaceId, null);
        setInlineDetailOpen(false);
        await refreshBoard();
        toast.show(t("itemRemoved"), { variant: "info" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  const handleSyncDiscovered = async () => {
    setMutating(true);
    try {
      const res = await syncDiscovered({ workspaceId, workspaceCwd, workspaceName });
      await refreshBoard();
      toast.show(t("syncedCount", { count: res.addedCount }), { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  const handleOpenFolder = async (relOrAbs: string) => {
    try {
      const target = relOrAbs.startsWith("/") ? relOrAbs : `${workspaceCwd}/${relOrAbs}`;
      await openPath({ absolutePath: target, mode: "open" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    }
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: theme.colors.surface0 },
        toolbar: {
          paddingHorizontal: layout.compact ? 8 : 12,
          paddingVertical: 6,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        },
        group: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5 },
        segWrap: {
          flexDirection: "row",
          borderRadius: 6,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          padding: 1,
        },
        segBtn: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 5,
        },
        segBtnActive: {
          backgroundColor: theme.colors.surface2,
        },
        segText: { color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" },
        segTextActive: { color: theme.colors.foreground },
        monthTitle: {
          color: theme.colors.foreground,
          fontSize: 13,
          fontWeight: "700",
          minWidth: 78,
          textAlign: "center",
        },
        btn: {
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
        btnPrimary: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 6,
          backgroundColor: theme.colors.accent,
        },
        btnText: { color: theme.colors.foreground, fontSize: 11, fontWeight: "500" },
        btnPrimaryText: { color: theme.colors.accentForeground, fontSize: 11, fontWeight: "600" },
        chip: {
          paddingHorizontal: 7,
          paddingVertical: 3,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        chipActive: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        chipText: { color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "500" },
        chipTextActive: { color: theme.colors.foreground },
        banner: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 5,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        bannerText: { color: theme.colors.foregroundMuted, fontSize: 11, flex: 1 },
        mainSplit: { flex: 1, flexDirection: "row" },
        contentPane: { flex: 1 },
        weekdayHeader: {
          flexDirection: "row",
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        weekdayCell: {
          flex: 1,
          paddingVertical: 4,
          alignItems: "center",
        },
        weekdayText: { color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" },
        weekRow: {
          flexDirection: "row",
          minHeight: layout.compact ? 84 : 118,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
        },
        dayCell: {
          flex: 1,
          borderRightWidth: 1,
          borderColor: theme.colors.border,
          padding: layout.compact ? 4 : 5,
          gap: 3,
        },
        dayTop: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        },
        dayNumWrap: {
          minWidth: 20,
          height: 20,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 4,
        },
        dayNumToday: {
          backgroundColor: theme.colors.accent,
        },
        dayNumText: { fontSize: 11, fontWeight: "600" },
        eventPill: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 5,
          paddingVertical: 2.5,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        eventPillSelected: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        eventText: { color: theme.colors.foreground, fontSize: 11, flex: 1 },
        searchInput: {
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 6,
          paddingHorizontal: 8,
          paddingVertical: 4,
          color: theme.colors.foreground,
          backgroundColor: theme.colors.surface1,
          fontSize: 11,
          width: layout.compact ? 140 : 180,
        },
        listCard: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 12,
          paddingVertical: 9,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        listCardSelected: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
      }),
    [theme, layout.compact],
  );

  if (!workspace) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
          {t("noWorkspace")}
        </Text>
      </View>
    );
  }

  if (layout.compact && inlineDetailOpen && selectedItem && board) {
    return (
      <View style={styles.root}>
        <DetailDrawer
          theme={theme}
          mode="compact"
          workspaceCwd={workspaceCwd}
          item={selectedItem}
          saving={mutating}
          canShare={board.host.canShare}
          hostPlatform={board.host.platform}
          onClose={() => setInlineDetailOpen(false)}
          onSaveItem={(patch) => handleUpsertItem(patch)}
          onDeleteItem={handleDeleteItem}
        />
      </View>
    );
  }

  return (
    <View ref={drag.rootRef} collapsable={false} style={styles.root}>
      <View style={styles.toolbar}>
        <View style={styles.group}>
          <View style={styles.segWrap}>
            <Pressable
              onPress={() => setTabState({ ...tabState, view: "calendar" })}
              style={[styles.segBtn, tabState.view === "calendar" && styles.segBtnActive]}
            >
              <Icon
                name="Calendar"
                size={12}
                color={
                  tabState.view === "calendar"
                    ? theme.colors.foreground
                    : theme.colors.foregroundMuted
                }
              />
              <Text style={[styles.segText, tabState.view === "calendar" && styles.segTextActive]}>
                {t("monthView")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTabState({ ...tabState, view: "list" })}
              style={[styles.segBtn, tabState.view === "list" && styles.segBtnActive]}
            >
              <Icon
                name="List"
                size={12}
                color={
                  tabState.view === "list" ? theme.colors.foreground : theme.colors.foregroundMuted
                }
              />
              <Text style={[styles.segText, tabState.view === "list" && styles.segTextActive]}>
                {t("listView")}
              </Text>
            </Pressable>
          </View>

          {tabState.view === "calendar" ? (
            <View style={styles.group}>
              <Pressable
                onPress={() =>
                  setTabState({ ...tabState, month: shiftMonthKey(tabState.month, -1) })
                }
                style={styles.btn}
              >
                <Icon name="ChevronLeft" size={12} color={theme.colors.foreground} />
              </Pressable>
              <Text style={styles.monthTitle}>
                {formatMonthTitle(activeYear, activeMonthIndex, isZh)}
              </Text>
              <Pressable
                onPress={() =>
                  setTabState({ ...tabState, month: shiftMonthKey(tabState.month, 1) })
                }
                style={styles.btn}
              >
                <Icon name="ChevronRight" size={12} color={theme.colors.foreground} />
              </Pressable>
              <Pressable
                onPress={() => setTabState({ ...tabState, month: defaultMonth })}
                style={styles.btn}
              >
                <Text style={styles.btnText}>{t("today")}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.group}>
              <TextInput
                value={searchText}
                onChangeText={setSearchText}
                placeholder={t("searchPlaceholder")}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={styles.searchInput}
              />
              <Pressable
                onPress={() =>
                  setTabState({ ...tabState, listSort: LIST_SORT_META[listSort].next })
                }
                style={styles.btn}
              >
                <Icon
                  name={LIST_SORT_META[listSort].icon}
                  size={12}
                  color={theme.colors.foregroundMuted}
                />
                <Text style={styles.btnText}>{t(LIST_SORT_META[listSort].key)}</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.group}>
            <Pressable
              onPress={() => setStatusFilter("all")}
              style={[styles.chip, statusFilter === "all" && styles.chipActive]}
            >
              <Text style={[styles.chipText, statusFilter === "all" && styles.chipTextActive]}>
                {t("allCount", { count: board?.items.length ?? 0 })}
              </Text>
            </Pressable>
            {statusOptions.map((opt) => {
              const count = board?.items.filter((i) => i.status === opt.value).length ?? 0;
              const active = statusFilter === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setStatusFilter(opt.value)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {opt.shortLabel} {count}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.group}>
          {!layout.compact ? (
            <Pressable
              onPress={() => {
                const next = detailPlacement === "explorer" ? "inline" : "explorer";
                setTabState({ ...tabState, detailPlacement: next });
                if (next === "explorer") {
                  setInlineDetailOpen(false);
                  if (selectedItemId) openItemInRightWindow(workspaceId, selectedItemId);
                } else if (selectedItemId) {
                  setInlineDetailOpen(true);
                }
              }}
              style={styles.btn}
            >
              <Icon
                name={detailPlacement === "explorer" ? "PanelRight" : "Columns2"}
                size={12}
                color={theme.colors.foregroundMuted}
              />
              <Text style={styles.btnText}>
                {detailPlacement === "explorer" ? t("detailExplorer") : t("detailInline")}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              setCreateModalDate(formatTodayYmd());
              setCreateModalOpen(true);
            }}
            style={styles.btnPrimary}
          >
            <Icon name="Plus" size={12} color={theme.colors.accentForeground} />
            <Text style={styles.btnPrimaryText}>{t("newItem")}</Text>
          </Pressable>

          <Pressable onPress={() => setBindingModalOpen(true)} style={styles.btn}>
            <Icon name="FileSpreadsheet" size={12} color={theme.colors.foregroundMuted} />
            <Text numberOfLines={1} style={styles.btnText}>
              {board?.binding.accountLabel || board?.binding.scheduleFile || t("bind")}
            </Text>
          </Pressable>

          <Pressable onPress={() => setGuideModalOpen(true)} style={styles.btn}>
            <Icon name="CircleHelp" size={12} color={theme.colors.foregroundMuted} />
            <Text style={styles.btnText}>{t("guide")}</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              void refreshBoard();
            }}
            style={styles.btn}
          >
            <Icon name="RefreshCw" size={12} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      </View>

      {board && !board.scheduleFileExists && board.items.length === 0 ? (
        <View style={styles.banner}>
          <Text numberOfLines={1} style={styles.bannerText}>
            {t("noScheduleFile", { file: board.binding.scheduleFile })}
          </Text>
          <View style={styles.group}>
            <Pressable
              disabled={mutating}
              onPress={() => {
                void handleCreateSampleSchedule();
              }}
              style={styles.btnPrimary}
            >
              <Icon name="Sparkles" size={11} color={theme.colors.accentForeground} />
              <Text style={styles.btnPrimaryText}>{t("createSample")}</Text>
            </Pressable>
            <Pressable onPress={() => setBindingModalOpen(true)} style={styles.btn}>
              <Text style={styles.btnText}>{t("bind")}</Text>
            </Pressable>
            <Pressable onPress={() => setGuideModalOpen(true)} style={styles.btn}>
              <Text style={styles.btnText}>{t("guide")}</Text>
            </Pressable>
          </View>
        </View>
      ) : board && (!board.scheduleFileExists || discoveredCount > 0) ? (
        <View style={styles.banner}>
          <Text numberOfLines={1} style={styles.bannerText}>
            {!board.scheduleFileExists
              ? t("noScheduleWithDiscovered", {
                  file: board.binding.scheduleFile,
                  count: board.items.length,
                })
              : t("unsyncedBanner", {
                  file: board.binding.scheduleFile,
                  count: discoveredCount,
                })}
          </Text>
          <View style={styles.group}>
            <Pressable
              disabled={mutating}
              onPress={() => {
                void handleSyncDiscovered();
              }}
              style={styles.btn}
            >
              <Icon name="FilePlus2" size={11} color={theme.colors.foreground} />
              <Text style={styles.btnText}>
                {!board.scheduleFileExists ? t("createSchedule") : t("syncFolders")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.mainSplit}>
        <View style={styles.contentPane}>
          {boardQuery.isLoading ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Loading />
            </View>
          ) : boardQuery.error ? (
            <View style={{ padding: 20, gap: 8 }}>
              <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
                {t("loadFailed", {
                  error: boardQuery.error instanceof Error ? boardQuery.error.message : "unknown",
                })}
              </Text>
            </View>
          ) : tabState.view === "calendar" ? (
            <ScrollView style={{ flex: 1 }} scrollEnabled={!drag.active}>
              <View style={styles.weekdayHeader}>
                {weekdayLabels.map((day) => (
                  <View key={day} style={styles.weekdayCell}>
                    <Text style={styles.weekdayText}>{day}</Text>
                  </View>
                ))}
              </View>

              {monthWeeks.map((week) => (
                <View key={week[0].ymd} style={styles.weekRow}>
                  {week.map((cell) => {
                    const dayItems = itemsByDate.map.get(cell.ymd) ?? [];
                    const isDropTarget = drag.hoverDate === cell.ymd;
                    return (
                      <View
                        key={cell.ymd}
                        ref={drag.target(cell.ymd)}
                        collapsable={false}
                        style={[
                          styles.dayCell,
                          !cell.inCurrentMonth && { opacity: isDropTarget ? 0.9 : 0.45 },
                          isDropTarget && {
                            backgroundColor: theme.colors.surface2,
                            borderColor: theme.colors.accent,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <View style={styles.dayTop}>
                          <View style={[styles.dayNumWrap, cell.isToday && styles.dayNumToday]}>
                            <Text
                              style={[
                                styles.dayNumText,
                                {
                                  color: cell.isToday
                                    ? theme.colors.accentForeground
                                    : theme.colors.foreground,
                                },
                              ]}
                            >
                              {cell.day}
                            </Text>
                          </View>
                          <Pressable
                            onPress={() => {
                              setCreateModalDate(cell.ymd);
                              setCreateModalOpen(true);
                            }}
                            style={{ padding: 2 }}
                          >
                            <Icon name="Plus" size={11} color={theme.colors.foregroundMuted} />
                          </Pressable>
                        </View>

                        {dayItems.map((item) => {
                          const dotColor = getStatusColor(item.status, theme);
                          const selected = selectedItemId === item.id;
                          return (
                            <DraggableCalendarItem key={item.id} drag={drag} item={item}>
                              <Pressable
                                onPress={() => handleSelectItem(item.id)}
                                onLongPress={drag.arm ? () => drag.arm?.(item.id) : undefined}
                                onPressOut={drag.disarm}
                                style={[styles.eventPill, selected && styles.eventPillSelected]}
                              >
                                <View
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: 3,
                                    backgroundColor: dotColor,
                                  }}
                                />
                                <Text numberOfLines={1} style={styles.eventText}>
                                  {layout.compact
                                    ? item.title
                                    : `[${shortPlatform(item.platform)}] ${item.title}`}
                                </Text>
                              </Pressable>
                            </DraggableCalendarItem>
                          );
                        })}
                      </View>
                    );
                  })}
                </View>
              ))}

              {itemsByDate.undated.length > 0 ? (
                <View style={{ padding: 12, gap: 6 }}>
                  <Text
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: 11,
                      fontWeight: "600",
                    }}
                  >
                    {t("undatedHeading", { count: itemsByDate.undated.length })}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {itemsByDate.undated.map((item) => (
                      <DraggableCalendarItem key={item.id} drag={drag} item={item}>
                        <Pressable
                          onPress={() => handleSelectItem(item.id)}
                          onLongPress={drag.arm ? () => drag.arm?.(item.id) : undefined}
                          onPressOut={drag.disarm}
                          style={[
                            styles.eventPill,
                            selectedItemId === item.id && styles.eventPillSelected,
                          ]}
                        >
                          <View
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 3,
                              backgroundColor: getStatusColor(item.status, theme),
                            }}
                          />
                          <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>
                            {item.title}
                          </Text>
                        </Pressable>
                      </DraggableCalendarItem>
                    ))}
                  </View>
                </View>
              ) : null}
            </ScrollView>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 7 }}>
              {sortedListItems.length === 0 ? (
                <View style={{ paddingVertical: 40, alignItems: "center", gap: 6 }}>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
                    {t("emptyFiltered")}
                  </Text>
                </View>
              ) : (
                sortedListItems.map((item) => {
                  const selected = selectedItemId === item.id;
                  const statusColor = getStatusColor(item.status, theme);
                  const folderPath = item.deliveryPath ?? item.contentPath;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => handleSelectItem(item.id)}
                      style={[styles.listCard, selected && styles.listCardSelected]}
                    >
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: statusColor,
                        }}
                      />
                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: theme.colors.foreground,
                              fontSize: 13,
                              fontWeight: "600",
                              flexShrink: 1,
                            }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: theme.colors.foregroundMuted,
                              fontSize: 11,
                              flexShrink: 0,
                            }}
                          >
                            {item.platform}
                          </Text>
                          {item.latestVersion ? (
                            <Text style={{ color: theme.colors.accent, fontSize: 11 }}>
                              {item.latestVersion}
                            </Text>
                          ) : null}
                        </View>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                          <Text style={{ color: statusColor, fontSize: 11, fontWeight: "600" }}>
                            {getStatusLabel(item.status, isZh)}
                          </Text>
                          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                            {t("plannedShort", { date: formatShortMd(item.plannedDate) })}
                          </Text>
                          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                            {t("publishedShort", { date: formatShortMd(item.publishedDate) })}
                          </Text>
                          {item.hasCopy ? (
                            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                              {t("hasCopy")}
                            </Text>
                          ) : null}
                          {item.imageCount > 0 ? (
                            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                              {t("imageCount", { count: item.imageCount })}
                            </Text>
                          ) : null}
                          {item.notes ? (
                            <Text
                              numberOfLines={1}
                              style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}
                            >
                              {item.notes}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      {folderPath ? (
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            void handleOpenFolder(folderPath);
                          }}
                          style={styles.btn}
                        >
                          <Icon name="FolderOpen" size={12} color={theme.colors.foregroundMuted} />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>

        {!layout.compact && detailPlacement === "inline" && inlineDetailOpen && selectedItem && board ? (
          <DetailDrawer
            theme={theme}
            mode="inline"
            workspaceCwd={workspaceCwd}
            item={selectedItem}
            saving={mutating}
            canShare={board.host.canShare}
            hostPlatform={board.host.platform}
            onClose={() => setInlineDetailOpen(false)}
            onPopToExplorer={() => {
              setTabState({ ...tabState, detailPlacement: "explorer" });
              setInlineDetailOpen(false);
              openItemInRightWindow(workspaceId, selectedItem.id);
            }}
            onSaveItem={(patch) => handleUpsertItem(patch)}
            onDeleteItem={handleDeleteItem}
          />
        ) : null}
      </View>

      {board ? (
        <>
          <BindingModal
            open={bindingModalOpen}
            onOpenChange={setBindingModalOpen}
            theme={theme}
            workspaceName={workspaceName}
            workspaceId={workspaceId}
            binding={board.binding}
            scheduleFileExists={board.scheduleFileExists}
            presets={board.presets}
            saving={mutating}
            onSave={handleSaveBinding}
            onOpenScheduleFile={() => {
              void handleOpenFolder(board.scheduleFileAbsolute);
            }}
          />
          <GuideModal
            open={guideModalOpen}
            onOpenChange={setGuideModalOpen}
            theme={theme}
            binding={board.binding}
            isConfigured={board.isConfigured}
            scheduleFileExists={board.scheduleFileExists}
            agentGuidePrompt={board.agentGuidePrompt}
            onOpenBinding={() => setBindingModalOpen(true)}
            onCreateSample={() => {
              void handleCreateSampleSchedule();
            }}
          />
        </>
      ) : null}

      <ItemEditorModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        theme={theme}
        initialPlannedDate={createModalDate}
        saving={mutating}
        onSubmit={(input) => handleUpsertItem({ originalId: null, ...input })}
      />

      <CalendarDragOverlay drag={drag}>
        {(item, hoverDate) => (
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1.5,
              borderColor: theme.colors.accent,
              backgroundColor: theme.colors.surface2,
              gap: 3,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: getStatusColor(item.status, theme),
                }}
              />
              <Text
                numberOfLines={1}
                style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "600", flex: 1 }}
              >
                [{shortPlatform(item.platform)}] {item.title}
              </Text>
            </View>
            {hoverDate ? (
              <Text style={{ color: theme.colors.accent, fontSize: 10, fontWeight: "600" }}>
                → {hoverDate}
              </Text>
            ) : null}
          </View>
        )}
      </CalendarDragOverlay>
    </View>
  );
}

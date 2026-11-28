import {
  type PluginWorkspacePanelProps,
  useRpc,
  useTranslation,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { Icon, Loading, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import {
  type ContentStatus,
  deleteScheduleItemRpc,
  getWorkspaceBoardRpc,
  upsertScheduleItemRpc,
} from "../shared/contracts";
import { DetailDrawer } from "./detail-drawer";
import { messages } from "./messages";
import { setSelectedItemId, useSelectedItemId } from "./selection-store";

export function CalendarDetailPanel({ theme, workspaceId }: PluginWorkspacePanelProps) {
  const { t } = useTranslation(messages);
  const workspace = useWorkspace(workspaceId, (w) => ({
    name: w.title ?? w.name,
    directory: w.directory,
  }));
  const toast = useToast();
  const queryClient = useQueryClient();

  const getBoard = useRpc(getWorkspaceBoardRpc);
  const upsertItem = useRpc(upsertScheduleItemRpc);
  const deleteItem = useRpc(deleteScheduleItemRpc);
  const [mutating, setMutating] = useState(false);

  const selectedItemId = useSelectedItemId(workspaceId);
  const workspaceCwd = workspace?.directory ?? "";
  const workspaceName = workspace?.name ?? "";

  const boardQuery = useQuery({
    queryKey: ["content-calendar", "board", workspaceId, workspaceCwd],
    queryFn: () => getBoard({ workspaceId, workspaceCwd, workspaceName }),
    enabled: Boolean(workspaceCwd),
  });

  const item = useMemo(() => {
    const items = boardQuery.data?.items ?? [];
    if (!items.length) return null;
    if (selectedItemId) {
      return items.find((entry) => entry.id === selectedItemId) ?? items[0];
    }
    return items[0];
  }, [boardQuery.data, selectedItemId]);

  const refreshBoard = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["content-calendar", "board", workspaceId],
    });
  };

  const handleSaveItem = async (patch: {
    originalId: string;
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
        ...patch,
      });
      setSelectedItemId(workspaceId, res.itemId);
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
        await refreshBoard();
        toast.show(t("itemRemoved"), { variant: "info" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("opFailed"));
    } finally {
      setMutating(false);
    }
  };

  if (boardQuery.isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.surface0,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Loading />
      </View>
    );
  }

  if (!item || !workspaceCwd) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.surface0,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          gap: 8,
        }}
      >
        <Icon name="FileText" size={22} color={theme.colors.foregroundMuted} />
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13, textAlign: "center" }}>
          {t("detailEmptyHint")}
        </Text>
      </View>
    );
  }

  return (
    <DetailDrawer
      theme={theme}
      mode="explorer"
      workspaceCwd={workspaceCwd}
      item={item}
      saving={mutating}
      canShare={boardQuery.data?.host.canShare ?? true}
      hostPlatform={boardQuery.data?.host.platform ?? "darwin"}
      onSaveItem={handleSaveItem}
      onDeleteItem={handleDeleteItem}
    />
  );
}

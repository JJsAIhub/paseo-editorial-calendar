import type { PluginTheme } from "@getpaseo/plugin";
import { useTranslation } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ContentStatus } from "../shared/contracts";
import { formatTodayYmd, getStatusOptions } from "./calendar-utils";
import { isZhLocale, messages } from "./messages";

interface ItemEditorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: PluginTheme;
  initialPlannedDate: string | null;
  saving: boolean;
  onSubmit: (input: {
    title: string;
    platform: string;
    status: ContentStatus;
    plannedDate: string | null;
    publishedDate: string | null;
    deliveryPath: string | null;
    contentPath: string | null;
    notes: string;
  }) => Promise<void>;
}

const PLATFORM_PRESETS_EN = ["Blog", "X / Twitter", "YouTube", "Newsletter", "Multi"] as const;
const PLATFORM_PRESETS_ZH = ["小红书", "微信公众号", "Blog", "YouTube", "多平台"] as const;

export function ItemEditorModal({
  open,
  onOpenChange,
  theme,
  initialPlannedDate,
  saving,
  onSubmit,
}: ItemEditorModalProps) {
  const { locale, t } = useTranslation(messages);
  const isZh = isZhLocale(locale);
  const statusOptions = getStatusOptions(isZh);
  const platformPresets = isZh ? PLATFORM_PRESETS_ZH : PLATFORM_PRESETS_EN;

  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<string>(platformPresets[0]);
  const [status, setStatus] = useState<ContentStatus>("planned");
  const [plannedDate, setPlannedDate] = useState(initialPlannedDate ?? formatTodayYmd());
  const [publishedDate, setPublishedDate] = useState("");
  const [deliveryPath, setDeliveryPath] = useState("");
  const [contentPath, setContentPath] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (open) {
      setTitle("");
      setPlatform(isZh ? PLATFORM_PRESETS_ZH[0] : PLATFORM_PRESETS_EN[0]);
      setStatus("planned");
      setPlannedDate(initialPlannedDate ?? formatTodayYmd());
      setPublishedDate("");
      setDeliveryPath("");
      setContentPath("");
      setNotes("");
    }
  }, [open, initialPlannedDate, isZh]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        field: { gap: 6 },
        label: { color: theme.colors.foreground, fontSize: 13, fontWeight: "600" },
        row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
        chip: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        chipActive: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        chipText: { color: theme.colors.foreground, fontSize: 12 },
        input: {
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 8,
          paddingHorizontal: 10,
          paddingVertical: 8,
          color: theme.colors.foreground,
          backgroundColor: theme.colors.surface1,
          fontSize: 13,
        },
        twoCol: { flexDirection: "row", gap: 10 },
        col: { flex: 1, gap: 6 },
        footer: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 6 },
        btnGhost: {
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        btnGhostText: { color: theme.colors.foreground, fontSize: 13 },
        btnPrimary: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 8,
          backgroundColor: theme.colors.accent,
        },
        btnPrimaryText: { color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" },
      }),
    [theme],
  );

  const canSubmit = title.trim().length > 0 && !saving;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("newItemTitle")}
      icon={<Icon name="CalendarPlus" size={16} color={theme.colors.foreground} />}
    >
      <Modal.Content contentContainerStyle={{ gap: 12, padding: 20 }}>
        <View style={styles.field}>
          <Text style={styles.label}>{t("fieldTitle")}</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t("fieldTitlePlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("fieldPlatform")}</Text>
          <View style={styles.row}>
            {platformPresets.map((p) => (
              <Pressable
                key={p}
                onPress={() => setPlatform(p)}
                style={[styles.chip, platform === p && styles.chipActive]}
              >
                <Text style={styles.chipText}>{p}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={platform}
            onChangeText={setPlatform}
            placeholder={t("fieldPlatformPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("fieldStatus")}</Text>
          <View style={styles.row}>
            {statusOptions.map((opt) => (
              <Pressable
                key={opt.value}
                onPress={() => setStatus(opt.value)}
                style={[styles.chip, status === opt.value && styles.chipActive]}
              >
                <Text style={styles.chipText}>{opt.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.col}>
            <Text style={styles.label}>{t("fieldPlannedDate")}</Text>
            <TextInput
              value={plannedDate}
              onChangeText={setPlannedDate}
              placeholder="2026-12-01"
              placeholderTextColor={theme.colors.foregroundMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>{t("fieldPublishedDate")}</Text>
            <TextInput
              value={publishedDate}
              onChangeText={setPublishedDate}
              placeholder={t("fieldPublishedPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("fieldNotes")}</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder={t("fieldNotesPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("fieldFolders")}</Text>
          <TextInput
            value={deliveryPath}
            onChangeText={setDeliveryPath}
            placeholder={t("fieldDeliveryPathPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
          <TextInput
            value={contentPath}
            onChangeText={setContentPath}
            placeholder={t("fieldContentPathPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.footer}>
          <Pressable onPress={() => onOpenChange(false)} style={styles.btnGhost}>
            <Text style={styles.btnGhostText}>{t("cancel")}</Text>
          </Pressable>
          <Pressable
            disabled={!canSubmit}
            onPress={() => {
              void onSubmit({
                title: title.trim(),
                platform: platform.trim() || t("defaultPlatform"),
                status,
                plannedDate: plannedDate.trim() || null,
                publishedDate: publishedDate.trim() || null,
                deliveryPath: deliveryPath.trim() || null,
                contentPath: contentPath.trim() || null,
                notes: notes.trim(),
              });
            }}
            style={[styles.btnPrimary, !canSubmit && { opacity: 0.45 }]}
          >
            <Icon name="Plus" size={14} color={theme.colors.accentForeground} />
            <Text style={styles.btnPrimaryText}>{saving ? t("saving") : t("saveItem")}</Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}

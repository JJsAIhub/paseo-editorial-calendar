import type { PluginTheme } from "@getpaseo/plugin";
import { useTranslation } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { BindingPreset, WorkspaceBinding } from "../shared/contracts";
import { messages } from "./messages";

interface BindingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: PluginTheme;
  workspaceName: string;
  workspaceId: string;
  binding: WorkspaceBinding;
  scheduleFileExists: boolean;
  presets: readonly BindingPreset[];
  saving: boolean;
  onSave: (input: {
    scheduleFile: string;
    deliveryDir: string | null;
    contentDir: string | null;
    accountLabel: string | null;
    autoInjectAgentGuide: boolean;
    createScheduleIfMissing: boolean;
    syncDiscoveredOnCreate: boolean;
  }) => Promise<void>;
  onOpenScheduleFile: () => void;
}

export function BindingModal({
  open,
  onOpenChange,
  theme,
  binding,
  scheduleFileExists,
  presets,
  saving,
  onSave,
  onOpenScheduleFile,
}: BindingModalProps) {
  const { t } = useTranslation(messages);
  const [scheduleFile, setScheduleFile] = useState(binding.scheduleFile);
  const [deliveryDir, setDeliveryDir] = useState(binding.deliveryDir ?? "");
  const [contentDir, setContentDir] = useState(binding.contentDir ?? "");
  const [accountLabel, setAccountLabel] = useState(binding.accountLabel ?? "");
  const [autoInjectAgentGuide, setAutoInjectAgentGuide] = useState(
    binding.autoInjectAgentGuide ?? true,
  );

  useEffect(() => {
    if (open) {
      setScheduleFile(binding.scheduleFile);
      setDeliveryDir(binding.deliveryDir ?? "");
      setContentDir(binding.contentDir ?? "");
      setAccountLabel(binding.accountLabel ?? "");
      setAutoInjectAgentGuide(binding.autoInjectAgentGuide ?? true);
    }
  }, [open, binding]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        section: { gap: 6 },
        label: { color: theme.colors.foreground, fontSize: 13, fontWeight: "600" },
        presetWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
        presetChip: {
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        presetChipActive: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        presetText: { color: theme.colors.foreground, fontSize: 12, fontWeight: "500" },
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
        toggleRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        togglePill: {
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        },
        togglePillOn: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.accent,
        },
        actionsRow: {
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          justifyContent: "flex-end",
          marginTop: 6,
        },
        btnSecondary: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        btnSecondaryText: { color: theme.colors.foreground, fontSize: 13, fontWeight: "500" },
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

  const applyPreset = (preset: BindingPreset) => {
    setScheduleFile(preset.scheduleFile);
    setDeliveryDir(preset.deliveryDir ?? "");
    setContentDir(preset.contentDir ?? "");
    setAccountLabel(preset.accountLabel ?? "");
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("bindingModalTitle")}
      icon={<Icon name="CalendarCog" size={16} color={theme.colors.foreground} />}
    >
      <Modal.Content contentContainerStyle={{ gap: 12, padding: 20 }}>
        {presets.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.label}>{t("presetsLabel")}</Text>
            <View style={styles.presetWrap}>
              {presets.map((preset) => {
                const active = scheduleFile.trim() === preset.scheduleFile;
                return (
                  <Pressable
                    key={`${preset.label}-${preset.scheduleFile}`}
                    onPress={() => applyPreset(preset)}
                    style={[styles.presetChip, active && styles.presetChipActive]}
                  >
                    <Text style={styles.presetText}>{preset.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.label}>{t("scheduleFileLabel")}</Text>
          <TextInput
            value={scheduleFile}
            onChangeText={setScheduleFile}
            placeholder={t("scheduleFilePlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t("deliveryDirLabel")}</Text>
          <TextInput
            value={deliveryDir}
            onChangeText={setDeliveryDir}
            placeholder={t("deliveryDirPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t("contentDirLabel")}</Text>
          <TextInput
            value={contentDir}
            onChangeText={setContentDir}
            placeholder={t("contentDirPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t("labelField")}</Text>
          <TextInput
            value={accountLabel}
            onChangeText={setAccountLabel}
            placeholder={t("labelPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.input}
          />
        </View>

        <Pressable
          onPress={() => setAutoInjectAgentGuide((prev) => !prev)}
          style={styles.toggleRow}
        >
          <Text style={[styles.label, { flex: 1 }]}>{t("autoInjectLabel")}</Text>
          <View style={[styles.togglePill, autoInjectAgentGuide && styles.togglePillOn]}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: autoInjectAgentGuide
                  ? theme.colors.accentForeground
                  : theme.colors.foregroundMuted,
              }}
            >
              {autoInjectAgentGuide ? t("on") : t("off")}
            </Text>
          </View>
        </Pressable>

        <View style={styles.actionsRow}>
          {scheduleFileExists ? (
            <Pressable onPress={onOpenScheduleFile} style={styles.btnSecondary}>
              <Icon name="FileText" size={14} color={theme.colors.foreground} />
              <Text style={styles.btnSecondaryText}>{t("openScheduleFile")}</Text>
            </Pressable>
          ) : null}

          <Pressable
            disabled={saving}
            onPress={() => {
              void onSave({
                scheduleFile: scheduleFile.trim() || "schedule.md",
                deliveryDir: deliveryDir.trim() || null,
                contentDir: contentDir.trim() || null,
                accountLabel: accountLabel.trim() || null,
                autoInjectAgentGuide,
                createScheduleIfMissing: false,
                syncDiscoveredOnCreate: false,
              });
            }}
            style={styles.btnSecondary}
          >
            <Text style={styles.btnSecondaryText}>{t("saveOnly")}</Text>
          </Pressable>

          <Pressable
            disabled={saving}
            onPress={() => {
              void onSave({
                scheduleFile: scheduleFile.trim() || "schedule.md",
                deliveryDir: deliveryDir.trim() || null,
                contentDir: contentDir.trim() || null,
                accountLabel: accountLabel.trim() || null,
                autoInjectAgentGuide,
                createScheduleIfMissing: true,
                syncDiscoveredOnCreate: true,
              });
            }}
            style={styles.btnPrimary}
          >
            <Icon name="Check" size={14} color={theme.colors.accentForeground} />
            <Text style={styles.btnPrimaryText}>{saving ? t("saving") : t("saveAndInit")}</Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}

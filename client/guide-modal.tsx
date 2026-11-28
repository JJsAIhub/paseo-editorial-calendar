import type { PluginTheme } from "@getpaseo/plugin";
import { useTranslation } from "@getpaseo/plugin/client";
import { copyText, Icon, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { WorkspaceBinding } from "../shared/contracts";
import { SCHEDULE_FORMAT_EXAMPLE_EN, SCHEDULE_FORMAT_EXAMPLE_ZH } from "../shared/guide";
import { isZhLocale, messages } from "./messages";

interface GuideModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: PluginTheme;
  binding: WorkspaceBinding;
  isConfigured: boolean;
  scheduleFileExists: boolean;
  agentGuidePrompt: string;
  onOpenBinding: () => void;
  onCreateSample?: () => void;
}

type GuideTab = "human" | "agent";

export function GuideModal({
  open,
  onOpenChange,
  theme,
  binding,
  isConfigured,
  scheduleFileExists,
  agentGuidePrompt,
  onOpenBinding,
  onCreateSample,
}: GuideModalProps) {
  const toast = useToast();
  const { locale, t } = useTranslation(messages);
  const isZh = isZhLocale(locale);
  const [tab, setTab] = useState<GuideTab>("human");

  const autoInjectEnabled = isConfigured && binding.autoInjectAgentGuide !== false;
  const formatExample = isZh ? SCHEDULE_FORMAT_EXAMPLE_ZH : SCHEDULE_FORMAT_EXAMPLE_EN;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        segWrap: {
          flexDirection: "row",
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          padding: 2,
          alignSelf: "flex-start",
        },
        segBtn: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 6,
        },
        segBtnActive: {
          backgroundColor: theme.colors.surface2,
        },
        segText: { color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" },
        segTextActive: { color: theme.colors.foreground },
        card: {
          padding: 12,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          gap: 6,
        },
        heading: { color: theme.colors.foreground, fontSize: 13, fontWeight: "700" },
        body: { color: theme.colors.foreground, fontSize: 12.5, lineHeight: 19 },
        muted: { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 18 },
        codeBox: {
          padding: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        },
        codeText: {
          color: theme.colors.foreground,
          fontSize: 11.5,
          lineHeight: 18,
          fontFamily: "monospace",
        },
        row: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        btnSecondary: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 11,
          paddingVertical: 7,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        btnSecondaryText: { color: theme.colors.foreground, fontSize: 12, fontWeight: "500" },
        btnPrimary: {
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 7,
          backgroundColor: theme.colors.accent,
        },
        btnPrimaryText: { color: theme.colors.accentForeground, fontSize: 12, fontWeight: "600" },
        statusBadge: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 9,
          paddingVertical: 4,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          alignSelf: "flex-start",
        },
      }),
    [theme],
  );

  const handleCopyPrompt = async () => {
    try {
      await copyText(agentGuidePrompt);
      toast.show(t("guideCopiedPrompt"), { variant: "success" });
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("guideModalTitle")}
      icon={<Icon name="BookOpen" size={16} color={theme.colors.foreground} />}
    >
      <Modal.Content contentContainerStyle={{ gap: 12, padding: 20 }}>
        <View style={styles.row}>
          <View style={styles.segWrap}>
            <Pressable
              onPress={() => setTab("human")}
              style={[styles.segBtn, tab === "human" && styles.segBtnActive]}
            >
              <Icon
                name="User"
                size={13}
                color={tab === "human" ? theme.colors.foreground : theme.colors.foregroundMuted}
              />
              <Text style={[styles.segText, tab === "human" && styles.segTextActive]}>
                {t("guideHumanTab")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTab("agent")}
              style={[styles.segBtn, tab === "agent" && styles.segBtnActive]}
            >
              <Icon
                name="Bot"
                size={13}
                color={tab === "agent" ? theme.colors.foreground : theme.colors.foregroundMuted}
              />
              <Text style={[styles.segText, tab === "agent" && styles.segTextActive]}>
                {t("guideAgentTab")}
              </Text>
            </Pressable>
          </View>

          {tab === "agent" ? (
            <View style={styles.statusBadge}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: autoInjectEnabled
                    ? theme.colors.statusSuccess
                    : theme.colors.foregroundMuted,
                }}
              />
              <Text style={styles.muted}>
                {autoInjectEnabled
                  ? t("guideAutoInjectOn")
                  : !isConfigured
                    ? t("guideAutoInjectUnbound")
                    : t("guideAutoInjectOff")}
              </Text>
            </View>
          ) : null}
        </View>

        {tab === "human" ? (
          <>
            <View style={styles.card}>
              <Text style={styles.body}>{t("guideStep1")}</Text>
              <Text style={styles.body}>{t("guideStep2")}</Text>
              <Text style={styles.body}>{t("guideStep3")}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.heading}>{t("guideFormatHeading")}</Text>
              <Text style={styles.muted}>{t("guideFormatRules")}</Text>
              <View style={styles.codeBox}>
                <Text selectable style={styles.codeText}>
                  {formatExample}
                </Text>
              </View>
            </View>

            <View style={styles.row}>
              <Pressable
                onPress={() => {
                  onOpenChange(false);
                  onOpenBinding();
                }}
                style={styles.btnSecondary}
              >
                <Icon name="Settings2" size={13} color={theme.colors.foreground} />
                <Text style={styles.btnSecondaryText}>{t("guideConfigBinding")}</Text>
              </Pressable>

              {!scheduleFileExists && onCreateSample ? (
                <Pressable
                  onPress={() => {
                    onOpenChange(false);
                    onCreateSample();
                  }}
                  style={styles.btnPrimary}
                >
                  <Icon name="Sparkles" size={13} color={theme.colors.accentForeground} />
                  <Text style={styles.btnPrimaryText}>{t("createSample")}</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        ) : (
          <>
            <View style={styles.codeBox}>
              <Text selectable style={styles.codeText}>
                {agentGuidePrompt}
              </Text>
            </View>

            <View style={styles.row}>
              <Pressable
                onPress={() => {
                  onOpenChange(false);
                  onOpenBinding();
                }}
                style={styles.btnSecondary}
              >
                <Icon name="SlidersHorizontal" size={13} color={theme.colors.foreground} />
                <Text style={styles.btnSecondaryText}>{t("guideConfigBinding")}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void handleCopyPrompt();
                }}
                style={styles.btnPrimary}
              >
                <Icon name="Copy" size={13} color={theme.colors.accentForeground} />
                <Text style={styles.btnPrimaryText}>{t("guideCopyPrompt")}</Text>
              </Pressable>
            </View>
          </>
        )}
      </Modal.Content>
    </Modal>
  );
}

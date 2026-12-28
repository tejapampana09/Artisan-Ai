import React from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppLanguage, useI18n } from "../i18n";
import { theme } from "../theme";

const LANGUAGES: {
  code: AppLanguage;
  name: string;
  label: string;
  flag: string;
  region: string;
}[] = [
  { code: "te", name: "తెలుగు", label: "Telugu", flag: "🇮🇳", region: "ఆంధ్రప్రదేశ్ & తెలంగాణ" },
  { code: "hi", name: "हिन्दी", label: "Hindi", flag: "🇮🇳", region: "उत्तर एवं मध्य भारत" },
  { code: "en", name: "English", label: "English", flag: "🇬🇧", region: "Global / All Regions" },
  { code: "ta", name: "தமிழ்", label: "Tamil", flag: "🇮🇳", region: "தமிழ்நாடு" },
  { code: "bn", name: "বাংলা", label: "Bengali", flag: "🇮🇳", region: "পশ্চিমবঙ্গ / West Bengal" }
];

interface Props {
  visible: boolean;
  onClose: () => void;
}

export const LanguageSelectorModal: React.FC<Props> = ({ visible, onClose }) => {
  const { language, setLanguage, t } = useI18n();

  const handleSelect = async (code: AppLanguage) => {
    await setLanguage(code);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.scrim} onPress={onClose} />
        <View style={styles.dialog}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerTitleBox}>
              <Text style={styles.title}>{t("appLanguage")}</Text>
              <Text style={styles.sub}>{t("selectInterfaceLanguage")}</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
              <Ionicons name="close" size={20} color={theme.colors.ink} />
            </Pressable>
          </View>

          <View style={styles.list}>
            {LANGUAGES.map((item) => {
              const active = language === item.code;
              return (
                <Pressable
                  key={item.code}
                  style={({ pressed }) => [
                    styles.langItem,
                    active && styles.langItemActive,
                    pressed && { opacity: theme.press.opacity }
                  ]}
                  onPress={() => handleSelect(item.code)}
                >
                  <View style={styles.langLeft}>
                    <View style={[styles.flagCircle, active && styles.flagCircleActive]}>
                      <Text style={{ fontSize: 18 }}>{item.flag}</Text>
                    </View>
                    <View style={{ marginLeft: 12, flex: 1 }}>
                      <Text style={[styles.langName, active && styles.langNameActive]}>
                        {item.name}
                      </Text>
                      <Text style={styles.langSub} numberOfLines={1}>
                        {item.label} • {item.region}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                    {active && <View style={styles.radioInner} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.45)",
    justifyContent: "flex-end"
  },
  scrim: {
    ...StyleSheet.absoluteFillObject
  },
  dialog: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    width: "100%",
    paddingBottom: 24,
    borderTopWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.lg
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.borderDark,
    marginTop: 10,
    marginBottom: 4
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight
  },
  headerTitleBox: {
    flex: 1,
    paddingRight: 10
  },
  title: {
    fontSize: 18,
    fontWeight: theme.typography.weights.extrabold,
    color: theme.colors.ink
  },
  sub: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 2
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center"
  },
  list: {
    padding: 16,
    gap: 10
  },
  langItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: theme.colors.cream,
    borderWidth: 1.5,
    borderColor: theme.colors.borderLight
  },
  langItemActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primaryLight
  },
  langLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 8
  },
  flagCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center"
  },
  flagCircleActive: {
    backgroundColor: theme.colors.surface
  },
  langName: {
    fontSize: 15,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.ink
  },
  langNameActive: {
    color: theme.colors.primary
  },
  langSub: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    marginTop: 1
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.borderDark,
    alignItems: "center",
    justifyContent: "center"
  },
  radioCircleActive: {
    borderColor: theme.colors.primary
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.primary
  }
});

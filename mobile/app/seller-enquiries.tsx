import { useI18n } from "../src/i18n";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  Modal,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { theme } from "../src/theme";
import { ArtisanLogoLoader } from "../src/components";
import {
  Screen,
  Header,
  BottomNavigation,
  Card,
  StatusBadge,
  EmptyState,
  PrimaryButton,
  SecondaryButton,
  OutlineButton
} from "../src/components";
import { useRoleGuard } from "../src/authGuard";

export default function SellerEnquiries() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  useRoleGuard("seller");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEnquiry, setSelectedEnquiry] = useState<any | null>(null);
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchEnquiries = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.enquiries("seller");
      setItems(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to load enquiries.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEnquiries();
  }, [fetchEnquiries]);

  const handleOpenReply = (enquiry: any) => {
    setSelectedEnquiry(enquiry);
    setReplyText(enquiry.artisan_reply || "");
  };

  const handleSendReply = async () => {
    if (!selectedEnquiry) return;
    if (!replyText.trim()) {
      Alert.alert("Empty Reply", "Please write a response to the buyer.");
      return;
    }

    setSubmitting(true);
    try {
      await api.replyEnquiry(selectedEnquiry.id, replyText.trim());
      setItems((prev) =>
        prev.map((item) =>
          item.id === selectedEnquiry.id
            ? { ...item, artisan_reply: replyText.trim(), status: "RESPONDED" }
            : item
        )
      );
      setSelectedEnquiry(null);
      setReplyText("");
      Alert.alert("Reply Sent", "Your response has been sent directly to the prospective buyer.");
    } catch (e: any) {
      Alert.alert("Failed to Send Reply", e?.detail || e?.message || "Unable to send response.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen scrollable={false} safeArea={true} withBottomNavPadding={true}>
      <Header
        title={tr("Buyer enquiries", "కొనుగోలుదారుల సందేశాలు")}
        subtitle={`${items.length} conversations received`}
        showBack={false}
        rightAction={{
          icon: "refresh-outline",
          onPress: fetchEnquiries
        }}
      />

      <FlatList
        contentContainerStyle={styles.listContent}
        data={items}
        keyExtractor={(x, i) => String(x.id ?? i)}
        refreshing={loading}
        onRefresh={fetchEnquiries}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              icon="chatbubbles-outline"
              title={tr("No Inquiries Yet", "ఇంకా సందేశాలు లేవు")}
              description={tr("Questions about your products will appear here.", "వస్తువుల గురించి కొనుగోలుదారులు అడిగిన ప్రశ్నలు ఇక్కడ కనిపిస్తాయి.")}
            />
          ) : (
            <ArtisanLogoLoader fullscreen size={64} />
          )
        }
        renderItem={({ item }) => {
          const hasReplied = Boolean(item.artisan_reply);

          return (
            <Card style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.badgePill}>
                  <Text style={styles.badgeText}>INQUIRY #{item.id || "NEW"}</Text>
                </View>
                <StatusBadge status={hasReplied ? "RESPONDED" : "PENDING"} />
              </View>

              <Text style={styles.name}>
                {item.product_title || item.subject || `Inquiry on Craft #${item.product_id || ""}`}
              </Text>

              <View style={styles.buyerRow}>
                <Ionicons name="person-outline" size={14} color={theme.colors.inkMuted} />
                <Text style={styles.buyerName}>
                  From: {item.buyer_name || "Verified Patron"}
                </Text>
                <Text style={styles.dateText}>
                  {item.created_at ? new Date(item.created_at).toLocaleDateString("en-IN") : ""}
                </Text>
              </View>

              <View style={styles.messageBox}>
                <Text style={styles.messageLabel}>Customer Message:</Text>
                <Text style={styles.messageText}>
                  {item.message || item.enquiry_text || "Customer has enquired about this craft."}
                </Text>
              </View>

              {hasReplied && (
                <View style={styles.replyBox}>
                  <View style={styles.replyHead}>
                    <Ionicons name="sparkles" size={14} color={theme.colors.primary} />
                    <Text style={styles.replyHeadText}>Your Artisan Reply</Text>
                  </View>
                  <Text style={styles.replyText}>{item.artisan_reply}</Text>
                </View>
              )}

              <View style={styles.actionRow}>
                <SecondaryButton
                  title={hasReplied ? "Edit Response" : "Reply to Buyer"}
                  size="small"
                  icon="arrow-undo-outline"
                  onPress={() => handleOpenReply(item)}
                />
              </View>
            </Card>
          );
        }}
      />

      {/* Reply Composer Modal */}
      <Modal
        visible={!!selectedEnquiry}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedEnquiry(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Respond to Patron</Text>
              <Pressable onPress={() => setSelectedEnquiry(null)} hitSlop={10} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={theme.colors.ink} />
              </Pressable>
            </View>

            <Text style={styles.modalContext}>
              Replying to {selectedEnquiry?.buyer_name || "Buyer"} on{" "}
              <Text style={{ fontWeight: "700", color: theme.colors.ink }}>
                {selectedEnquiry?.product_title || "Craft"}
              </Text>
            </Text>

            <View style={styles.quoteBox}>
              <Text style={styles.quoteText}>
                "{selectedEnquiry?.message || selectedEnquiry?.enquiry_text || ""}"
              </Text>
            </View>

            <Text style={styles.inputLabel}>Your Artisan Response</Text>
            <TextInput
              style={styles.textInput}
              multiline
              numberOfLines={4}
              placeholder="Provide craft context, customization availability, or dispatch timelines..."
              placeholderTextColor={theme.colors.inkLight}
              value={replyText}
              onChangeText={setReplyText}
              textAlignVertical="top"
            />

            <View style={styles.modalActions}>
              <PrimaryButton
                title={submitting ? "Sending…" : "Send Response"}
                icon="send-outline"
                onPress={handleSendReply}
                disabled={submitting}
              />
              <OutlineButton
                title={tr("Cancel", "రద్దు")}
                onPress={() => setSelectedEnquiry(null)}
                disabled={submitting}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BottomNavigation role="seller" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: 16,
    paddingBottom: 24,
    flexGrow: 1
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 12,
    ...theme.shadows.sm
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8
  },
  badgePill: {
    backgroundColor: theme.colors.cream,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    borderColor: theme.colors.borderLight
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.primary,
    letterSpacing: 0.5
  },
  name: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 4
  },
  buyerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10
  },
  buyerName: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    fontWeight: "600",
    flex: 1
  },
  dateText: {
    fontSize: 11,
    color: theme.colors.inkMuted
  },
  messageBox: {
    backgroundColor: theme.colors.cream,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 10
  },
  messageLabel: {
    fontSize: 10.5,
    color: theme.colors.inkMuted,
    fontWeight: "700",
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5
  },
  messageText: {
    fontSize: 13.5,
    color: theme.colors.ink,
    lineHeight: 19
  },
  replyBox: {
    backgroundColor: theme.colors.primaryLight,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.primaryMuted,
    marginBottom: 10
  },
  replyHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4
  },
  replyHeadText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.primary
  },
  replyText: {
    fontSize: 13,
    color: theme.colors.ink,
    lineHeight: 19
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: theme.spacing.xs
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.5)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xxl,
    borderTopRightRadius: theme.radius.xxl,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: 12,
    paddingBottom: 32
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: "center",
    marginBottom: 14
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.cream,
    alignItems: "center",
    justifyContent: "center"
  },
  modalTitle: {
    ...theme.typography.h3,
    color: theme.colors.ink,
    flex: 1
  },
  modalContext: {
    ...theme.typography.bodySmall,
    color: theme.colors.inkMuted,
    marginBottom: 12
  },
  quoteBox: {
    backgroundColor: theme.colors.cream,
    padding: theme.spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: theme.spacing.md
  },
  quoteText: {
    ...theme.typography.bodySmall,
    fontStyle: "italic",
    color: theme.colors.inkMuted,
    lineHeight: 19
  },
  inputLabel: {
    ...theme.typography.subtitle,
    color: theme.colors.ink,
    marginBottom: 6
  },
  textInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.md,
    ...theme.typography.body,
    color: theme.colors.ink,
    backgroundColor: theme.colors.cream,
    minHeight: 108,
    marginBottom: theme.spacing.md
  },
  modalActions: {
    gap: 8
  }
});


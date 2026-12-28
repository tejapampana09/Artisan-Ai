import { useI18n } from "../src/i18n";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { theme } from "../src/theme";
import { ArtisanLogoLoader } from "../src/components";
import {
  Screen,
  Header,
  Card,
  StatusBadge,
  EmptyState
} from "../src/components";
import { useRoleGuard } from "../src/authGuard";

export default function BuyerEnquiriesScreen() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  useRoleGuard("buyer");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEnquiries = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.enquiries("buyer");
      setItems(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to load your inquiries.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEnquiries();
  }, [fetchEnquiries]);

  return (
    <Screen scrollable={false} safeArea={true} withBottomNavPadding={false}>
      <Header
        title={tr("My enquiries", "నా సందేశాలు")}
        subtitle={tr("Conversations with master artisans", "కళాకారులతో సంభాషణలు")}
        showBack={true}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/buyer");
        }}
        rightAction={{
          icon: "refresh-outline",
          onPress: fetchEnquiries
        }}
      />

      <FlatList
        data={items}
        keyExtractor={(item, idx) => String(item.id || idx)}
        contentContainerStyle={styles.listContent}
        refreshing={loading}
        onRefresh={fetchEnquiries}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              icon="chatbubble-ellipses-outline"
              title={tr("No Inquiries Yet", "ఇంకా సందేశాలు లేవు")}
              description={tr("Have questions about craft customization or bulk orders? You can message artisans directly from any product page.", "వస్తువు పేజీలో కళాకారుడికి సందేశం పంపండి.")}
              actionLabel="Browse Crafts"
              onAction={() => router.replace("/buyer")}
            />
          ) : (
            <ArtisanLogoLoader fullscreen size={64} />
          )
        }
        renderItem={({ item }) => {
          const hasReply = Boolean(item.artisan_reply);

          return (
            <Card style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.productTitle}>
                  {item.product_title || `Craft Query #${item.product_id || ""}`}
                </Text>
                <StatusBadge status={hasReply ? "RESPONDED" : "PENDING"} />
              </View>

              <Text style={styles.queryDate}>
                Sent on{" "}
                {item.created_at
                  ? new Date(item.created_at).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric"
                    })
                  : "Recently"}
              </Text>

              <View style={styles.queryBox}>
                <Text style={styles.queryLabel}>Your Message:</Text>
                <Text style={styles.queryText}>
                  {item.message || item.enquiry_text || "Sent an inquiry."}
                </Text>
              </View>

              {hasReply ? (
                <View style={styles.replyBox}>
                  <View style={styles.replyHeader}>
                    <Ionicons name="sparkles" size={14} color={theme.colors.primary} />
                    <Text style={styles.replyTitle}>Artisan Response</Text>
                  </View>
                  <Text style={styles.replyText}>{item.artisan_reply}</Text>
                </View>
              ) : (
                <View style={styles.waitingBox}>
                  <Ionicons name="time-outline" size={15} color={theme.colors.warning} />
                  <Text style={styles.waitingText}>
                    The artisan is reviewing your query. Response will appear here.
                  </Text>
                </View>
              )}
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: theme.spacing.lg,
    paddingBottom: 32,
    flexGrow: 1
  },
  card: {
    marginBottom: theme.spacing.md
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 4
  },
  productTitle: {
    ...theme.typography.subtitle,
    color: theme.colors.ink,
    flex: 1,
    marginRight: 8
  },
  queryDate: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginBottom: 10
  },
  queryBox: {
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: theme.spacing.md,
    borderRadius: 14,
    marginBottom: 10
  },
  queryLabel: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    fontWeight: "700",
    marginBottom: 3,
    textTransform: "uppercase",
    letterSpacing: 0.4
  },
  queryText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: theme.colors.ink
  },
  replyBox: {
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderColor: theme.colors.primaryMuted,
    padding: theme.spacing.md,
    borderRadius: 14
  },
  replyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4
  },
  replyTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: theme.colors.primary
  },
  replyText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: theme.colors.ink
  },
  waitingBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    backgroundColor: theme.colors.warningLight,
    borderWidth: 1,
    borderColor: theme.colors.accentMuted
  },
  waitingText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.warning,
    fontWeight: "600"
  }
});

import { useI18n } from "../src/i18n";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  ActivityIndicator
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../src/theme";
import {
  Screen,
  Header,
  Card,
  EmptyState,
  ErrorState,
  ArtisanLogoLoader
} from "../src/components";
import {
  NotificationItem,
  fetchNotifications,
  markAsRead,
  markAllAsRead,
  subscribeNotifications
} from "../src/notifications";
import { getSession } from "../src/storage";

export default function NotificationsScreen() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "UNREAD">("ALL");
  const [role, setRole] = useState<"seller" | "buyer">("seller");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const session = await getSession();
      const isSeller = session.domain === "STUDIO" || session.user?.role === "ARTISAN";
      setRole(isSeller ? "seller" : "buyer");
      await fetchNotifications(session.domain || undefined);
    } catch {
      setLoadError("Could not refresh notifications right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const unsub = subscribeNotifications((items) => {
      setNotifications(items);
    });
    return () => unsub();
  }, [load]);

  const handleNotificationPress = async (item: NotificationItem) => {
    if (!item.is_read) {
      await markAsRead(item.id);
    }

    const type = (item.type || "").toUpperCase();
    if (type.includes("ENQUIRY")) {
      if (role === "seller") {
        router.push("/seller-enquiries");
      } else {
        router.push("/buyer-enquiries");
      }
    } else if (type.includes("ORDER")) {
      if (role === "seller") {
        router.push("/seller-orders");
      } else {
        router.push("/buyer-orders");
      }
    } else if (type.includes("PRICE") || type.includes("PRODUCT")) {
      if (role === "seller") {
        router.push("/seller-products");
      } else {
        router.push("/buyer");
      }
    }
  };

  const getIconMeta = (type: string = "") => {
    const t = type.toUpperCase();
    if (t.includes("ORDER")) {
      return { icon: "cube-outline" as const, color: theme.colors.primary, bg: theme.colors.primaryLight };
    }
    if (t.includes("ENQUIRY_REPLY")) {
      return { icon: "sparkles" as const, color: theme.colors.accentDark, bg: theme.colors.accentLight };
    }
    if (t.includes("ENQUIRY")) {
      return { icon: "chatbubble-ellipses-outline" as const, color: theme.colors.info, bg: theme.colors.infoLight };
    }
    if (t.includes("REVIEW")) {
      return { icon: "star-outline" as const, color: theme.colors.warning, bg: theme.colors.warningLight };
    }
    if (t.includes("PAYMENT")) {
      return { icon: "card-outline" as const, color: theme.colors.success, bg: theme.colors.successLight };
    }
    return { icon: "notifications-outline" as const, color: theme.colors.inkMuted, bg: theme.colors.surfaceMuted };
  };

  const filtered = notifications.filter((n) => {
    if (filter === "UNREAD") return !n.is_read;
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <Screen scrollable={false} safeArea={true} withBottomNavPadding={false}>
      <Header
        title={tr("Notifications", "నోటిఫికేషన్లు")}
        subtitle={unreadCount ? tr(`${unreadCount} unread`, `${unreadCount} చదవనివి`) : tr("All caught up", "అన్నీ చదివారు")}
        showNotificationBell={false}
        showBack={true}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace(role === "seller" ? "/seller" : "/buyer");
        }}
        rightAction={
          unreadCount > 0 ? (
            <Pressable
              style={({ pressed }) => [styles.markAllBtn, pressed && { opacity: 0.75 }]}
              onPress={() => markAllAsRead()}
              hitSlop={8}
            >
              <Text style={styles.markAllText}>{tr("Mark all read", "అన్నీ చదివాను")}</Text>
            </Pressable>
          ) : undefined
        }
      />

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        <Pressable
          style={({ pressed }) => [
            styles.tabChip,
            filter === "ALL" && styles.tabChipActive,
            pressed && { opacity: 0.85 }
          ]}
          onPress={() => setFilter("ALL")}
        >
          <Text style={[styles.tabText, filter === "ALL" && styles.tabTextActive]}>
            {tr("All", "అన్నీ")} ({notifications.length})
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.tabChip,
            filter === "UNREAD" && styles.tabChipActive,
            pressed && { opacity: 0.85 }
          ]}
          onPress={() => setFilter("UNREAD")}
        >
          <Text style={[styles.tabText, filter === "UNREAD" && styles.tabTextActive]}>
            {tr("Unread", "చదవనివి")} ({unreadCount})
          </Text>
        </Pressable>
      </View>

      {loading && notifications.length === 0 ? (
        <ArtisanLogoLoader fullscreen size={64} />
      ) : loadError && notifications.length === 0 ? (
        <ErrorState
          message={loadError}
          onRetry={load}
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshing={loading}
          onRefresh={load}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState
              icon="notifications-off-outline"
              title={tr("No Notifications", "నోటిఫికేషన్లు లేవు")}
              description={
                filter === "UNREAD"
                  ? tr("You have read all your notifications!", "మీరు అన్నీ చదివారు.")
                  : tr("Look here for order updates and messages.", "ఆర్డర్లు, సందేశాల వివరాలు ఇక్కడ కనిపిస్తాయి.")
              }
            />
          }
          renderItem={({ item }) => {
            const meta = getIconMeta(item.type);
            const isUnread = !item.is_read;

            return (
              <Card
                onPress={() => handleNotificationPress(item)}
                style={[styles.card, isUnread && styles.unreadCard]}
              >
                <View style={styles.cardRow}>
                  <View style={[styles.iconCircle, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon} size={20} color={meta.color} />
                  </View>

                  <View style={styles.contentCol}>
                    <View style={styles.headRow}>
                      <Text style={[styles.title, isUnread && styles.unreadTitle]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {isUnread && <View style={styles.unreadDot} />}
                    </View>

                    <Text style={styles.message} numberOfLines={3}>
                      {item.message}
                    </Text>

                    <Text style={styles.timeText}>
                      {item.created_at
                        ? new Date(item.created_at).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit"
                          })
                        : "Recent alert"}
                    </Text>
                  </View>
                </View>
              </Card>
            );
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    flexDirection: "row",
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm + 2,
    gap: 8,
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight
  },
  tabChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: "center",
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.borderLight
  },
  tabChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
    ...theme.shadows.xs
  },
  tabText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    fontWeight: "600"
  },
  tabTextActive: {
    color: "#FFFFFF",
    fontWeight: "700"
  },
  markAllBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.primaryLight
  },
  markAllText: {
    fontSize: 11.5,
    color: theme.colors.primary,
    fontWeight: "700"
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13.5,
    fontWeight: "600",
    color: theme.colors.inkMuted
  },
  listContent: {
    padding: theme.spacing.lg,
    paddingBottom: 32,
    flexGrow: 1
  },
  card: {
    marginBottom: theme.spacing.sm + 2,
    padding: theme.spacing.md
  },
  unreadCard: {
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.primary,
    backgroundColor: theme.colors.surface
  },
  cardRow: {
    flexDirection: "row",
    gap: 12
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center"
  },
  contentCol: {
    flex: 1
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3
  },
  title: {
    fontSize: 14.5,
    fontWeight: "700",
    color: theme.colors.ink,
    flex: 1
  },
  unreadTitle: {
    fontWeight: "800",
    color: theme.colors.ink
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary,
    marginLeft: 8
  },
  message: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    lineHeight: 19,
    marginBottom: 6
  },
  timeText: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.inkLight
  }
});
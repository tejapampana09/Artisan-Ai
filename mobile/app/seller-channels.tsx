import { useI18n } from "../src/i18n";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator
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
  SectionHeader,
  PrimaryButton,
  SecondaryButton
} from "../src/components";
import { useRoleGuard } from "../src/authGuard";

export default function SellerChannelsScreen() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  useRoleGuard("seller");
  const [loading, setLoading] = useState(true);
  const [ondc, setOndc] = useState<any>(null);
  const [channels, setChannels] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [publishing, setPublishing] = useState<string | null>(null);
  const publishedProducts = products.filter(
    (product) => String(product.status || "").toUpperCase() === "PUBLISHED"
  );
  const inReviewCount = products.filter(
    (product) => String(product.status || "").toUpperCase() === "PENDING_APPROVAL"
  ).length;
  const ondcStatus = ondc?.verification_status || ondc?.status || "NOT_CONFIGURED";

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ondcRes, chanRes, prodRes] = await Promise.allSettled([
        api.ondcStatus(),
        api.salesChannels(),
        api.sellerProducts()
      ]);

      if (ondcRes.status === "fulfilled") setOndc(ondcRes.value);
      if (chanRes.status === "fulfilled") setChannels(Array.isArray(chanRes.value) ? chanRes.value : []);
      if (prodRes.status === "fulfilled") setProducts(Array.isArray(prodRes.value) ? prodRes.value : []);
    } catch (e: any) {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePublishAll = async (channelName: string) => {
    if (publishedProducts.length === 0) {
      Alert.alert(
        "No Published Crafts",
        inReviewCount > 0
          ? `${inReviewCount} craft${inReviewCount === 1 ? " is" : "s are"} still in review. Only approved and published crafts can be checked for channel eligibility.`
          : "Submit a craft for review and wait for approval before checking channel eligibility."
      );
      return;
    }

    setPublishing(channelName);
    try {
      let eligibleCount = 0;
      for (const p of publishedProducts) {
        try {
          await api.publishToChannel(p.id, channelName);
          eligibleCount++;
        } catch (e) {
          // Continue to report the result for the rest of the published catalog.
        }
      }
      Alert.alert(
        "Channel Eligibility Checked",
        `${eligibleCount} of ${publishedProducts.length} published craft${publishedProducts.length === 1 ? " is" : "s are"} eligible for ${channelName}. Network discovery still depends on the connection status shown here.`
      );
    } catch (e: any) {
      Alert.alert("Publish Error", e?.message || "Could not publish catalog.");
    } finally {
      setPublishing(null);
    }
  };

  return (
    <Screen scrollable={false} safeArea={true} withBottomNavPadding={false}>
      <Header
        title={tr("Sales Channels", "అమ్మకాల మార్గాలు")}
        subtitle={tr("Marketplace connections", "ONDC అనుసంధానం")}
        showBack={true}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/seller");
        }}
        rightAction={{
          icon: "refresh-outline",
          onPress: loadData
        }}
      />

      {loading && !ondc && products.length === 0 ? (
        <ArtisanLogoLoader fullscreen size={64} />
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* ONDC Foundation Truth Card */}
          <Card style={styles.ondcCard}>
            <View style={styles.ondcHead}>
              <View style={styles.ondcIcon}>
                <Ionicons name="globe-outline" size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ondcTitle}>ONDC connection</Text>
                <Text style={styles.ondcSub}>Seller network status</Text>
              </View>
              <StatusBadge status={ondcStatus} />
            </View>

            <Text style={styles.ondcStatement}>
              {tr("Only approved, published crafts are eligible for ONDC. Buyer apps can discover them once your network connection is verified.", "ఆమోదించి ప్రచురించిన వస్తువులే ONDCకి అర్హమైనవి. నెట్‌వర్క్ ధృవీకరణ తర్వాత అవి కొనుగోలుదారుల యాప్‌లలో కనిపించవచ్చు.")}
            </Text>

            <View style={styles.truthBox}>
              <View style={styles.truthRow}>
                <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                <Text style={styles.truthText}>
                  Protocol: <Text style={styles.truthBold}>{ondc?.schema_version || "Beckn v1.2.0"}</Text>
                </Text>
              </View>
              <View style={styles.truthRow}>
                <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                <Text style={styles.truthText}>
                  Network verification: <Text style={styles.truthBold}>{ondcStatus}</Text>
                </Text>
              </View>
              <View style={styles.truthRow}>
                <Ionicons name="shield-checkmark" size={16} color={theme.colors.primary} />
                <Text style={styles.truthText}>
                  Published catalog:{" "}
                  <Text style={[styles.truthBold, { color: theme.colors.success }]}>
                    {publishedProducts.length} eligible to check
                  </Text>
                </Text>
              </View>
            </View>
          </Card>

          {/* Channels List */}
          <SectionHeader
            title={tr("Active Channels", "అందుబాటులో ఉన్న మార్గాలు")}
            subtitle="Current availability and verified channel eligibility"
          />

          <Card style={styles.channelItem}>
            <View style={styles.channelRow}>
              <View style={styles.channelAvatar}>
                <Ionicons name="storefront" size={20} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.channelTitle}>Artisan Direct Marketplace</Text>
                <Text style={styles.channelMeta}>Primary direct-to-consumer store</Text>
              </View>
              <StatusBadge status="ACTIVE" />
            </View>
            <Text style={styles.channelDesc}>
              Your primary high-resolution storefront with craft passports, artisan story, and live price transparency.
            </Text>
          </Card>

          <Card style={styles.channelItem}>
            <View style={styles.channelRow}>
              <View style={[styles.channelAvatar, { backgroundColor: theme.colors.accentLight }]}>
                <Ionicons name="git-network-outline" size={20} color={theme.colors.accentDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.channelTitle}>ONDC Open Commerce Network</Text>
                <Text style={styles.channelMeta}>Connection status: {ondcStatus}</Text>
              </View>
              <StatusBadge status={ondcStatus} />
            </View>
            <Text style={styles.channelDesc}>
              Checks whether your approved catalog meets ONDC discovery requirements. It does not claim live buyer-app reachability until verification succeeds.
            </Text>
            <View style={{ marginTop: 12 }}>
              <SecondaryButton
                title={publishing ? "Checking eligibility…" : "Check ONDC eligibility"}
                icon="radio-outline"
                onPress={() => handlePublishAll("ONDC")}
                disabled={!!publishing}
              />
            </View>
          </Card>

          <Card style={styles.channelItem}>
            <View style={styles.channelRow}>
              <View style={[styles.channelAvatar, { backgroundColor: theme.colors.warningLight }]}>
                <Ionicons name="airplane-outline" size={20} color={theme.colors.warning} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.channelTitle}>Global Craft Heritage Exchange</Text>
                <Text style={styles.channelMeta}>Sandbox demonstration channel</Text>
              </View>
              <StatusBadge status="SANDBOX" />
            </View>
            <Text style={styles.channelDesc}>
              A simulated export adapter for demonstrations; it does not create a live international listing or customs paperwork.
            </Text>
          </Card>
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loadingState: {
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
  content: {
    padding: theme.spacing.lg,
    paddingBottom: 32
  },
  ondcCard: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.primary,
    borderWidth: 1.5,
    marginBottom: theme.spacing.lg
  },
  ondcHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: theme.spacing.sm
  },
  ondcIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  ondcTitle: {
    ...theme.typography.subtitle,
    color: theme.colors.ink,
    fontWeight: "800"
  },
  ondcSub: {
    ...theme.typography.caption,
    color: theme.colors.inkMuted
  },
  ondcStatement: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    lineHeight: 20,
    marginBottom: theme.spacing.md
  },
  truthBox: {
    backgroundColor: theme.colors.cream,
    padding: theme.spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    gap: 9
  },
  truthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  truthText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    flex: 1
  },
  truthBold: {
    fontWeight: "700",
    color: theme.colors.ink
  },
  channelItem: {
    marginBottom: theme.spacing.md
  },
  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 8
  },
  channelAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center"
  },
  channelTitle: {
    ...theme.typography.subtitle,
    color: theme.colors.ink
  },
  channelMeta: {
    ...theme.typography.caption,
    color: theme.colors.inkMuted
  },
  channelDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    lineHeight: 19
  }
});

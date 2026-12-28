import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Image,
  Keyboard
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import * as Speech from "expo-speech";
import { api } from "../src/api";
import { theme } from "../src/theme";
import { useI18n } from "../src/i18n";
import { useRoleGuard } from "../src/authGuard";
import { BottomNavigation } from "../src/components";

interface ProductCardData {
  id: number;
  title: string;
  category?: string;
  price: number;
  image_url?: string;
  enhanced_image_url?: string;
}

interface ChatMessage {
  id: string;
  sender: "ai" | "user";
  text: string;
  timestamp: string;
  products?: ProductCardData[];
}

const SUGGESTIONS_BY_LANG: Record<string, string[]> = {
  te: [
    "కలంకారి కళ గురించి చెప్పు",
    "హస్తకళల ప్రామాణికతను ఎలా గుర్తిస్తారు?",
    "₹2,000 లోపు చేతివృత్తుల బహుమతులు",
    "చెన్నపట్న బొమ్మల విశిష్టత ఏమిటి?",
    "స్వచ్ఛమైన చందేరి పట్టు ఎలా గుర్తించాలి?",
    "ఆర్డర్ స్టేటస్ & డెలివరీ"
  ],
  hi: [
    "कलमकारी कला के बारे में बताएं",
    "हस्तशिल्प की प्रामाणिकता कैसे जानें?",
    "₹2,000 से कम के हस्तशिल्प उपहार",
    "चन्नापटना खिलौनों की क्या खासियत है?",
    "शुद्ध चंदेरी रेशम की पहचान कैसे करें?",
    "ऑर्डर स्टेटस और डिलीवरी"
  ],
  ta: [
    "கலம்காரி கலை பற்றி சொல்லுங்கள்",
    "கைவினை உண்மைத்தன்மையை எப்படி அறிவது?",
    "₹2,000க்குள் கைவினைப் பரிசுகள்",
    "ஆர்டர் நிலை மற்றும் டெலிவரி"
  ],
  bn: [
    "কলমকারি শিল্প সম্পর্কে বলুন",
    "হস্তশিল্পের আসলত্ব কীভাবে চিনব?",
    "₹2,000 এর মধ্যে হস্তশিল্প উপহার",
    "অর্ডার স্ট্যাটাস ও ডেলিভারি"
  ],
  en: [
    "Tell me about Kalamkari art",
    "How is craft authenticity verified?",
    "Handmade gifts under ₹2,000",
    "How to identify pure Chanderi silk?",
    "Channapatna Wooden Toys history",
    "Order Status & Delivery"
  ]
};

export default function BuyerAssistant() {
  useRoleGuard("buyer");
  const { language } = useI18n();
  const insets = useSafeAreaInsets();

  const getGreeting = () => {
    if (language === "te") {
      return "నమస్కారం! 🙏 నేను మీ ఆర్టిసన్ AI గైడ్. సంప్రదాయ భారతీయ హస్తకళలు, ప్రామాణిక మాస్టర్ కళారూపాలు, సహజసిద్ధమైన ఉత్పత్తుల గురించి నన్ను అడగండి.";
    }
    if (language === "hi") {
      return "नमस्ते! 🙏 मैं आपका कारीगर AI साथी हूँ। पारंपरिक भारतीय हस्तशिल्प, प्रामाणिक कलाकृतियों और प्राकृतिक उत्पादों के बारे में मुझसे पूछें।";
    }
    if (language === "ta") {
      return "வணக்கம்! 🙏 நான் உங்கள் கைவினை AI வழிகாட்டி. பாரம்பரிய இந்திய கைவினைப்பொருட்கள் மற்றும் உண்மையான கலைகள் பற்றி என்னிடம் கேளுங்கள்.";
    }
    if (language === "bn") {
      return "নমস্কার! 🙏 আমি আপনার কারিগর AI সহায়ক। ভারতের ঐতিহ্যবাহী হস্তশিল্প এবং প্রামাণিক শিল্পকর্ম সম্পর্কে যেকোনো প্রশ্ন করতে পারেন।";
    }
    return "Namaste! 🙏 I am your Artisan AI Companion. I can help you discover authentic traditional Indian craft forms, explore master artisan heritages, find the perfect handmade creations, or answer questions about natural materials and artisans.";
  };

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "intro",
      sender: "ai",
      text: getGreeting(),
      timestamp: "Just now"
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        setIsKeyboardVisible(true);
        setTimeout(() => {
          scrollRef.current?.scrollToEnd({ animated: true });
        }, 100);
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => {
        setIsKeyboardVisible(false);
      }
    );
    return () => {
      showSub.remove();
      hideSub.remove();
      Speech.stop();
    };
  }, []);

  const handleToggleSpeech = async (msgId: string, text: string) => {
    if (!text || text.trim() === "") return;
    try {
      if (speakingMsgId === msgId) {
        Speech.stop();
        setSpeakingMsgId(null);
        return;
      }
      Speech.stop();
      setSpeakingMsgId(msgId);

      const langMap: Record<string, string> = {
        te: "te-IN",
        hi: "hi-IN",
        ta: "ta-IN",
        bn: "bn-IN",
        en: "en-US"
      };
      const voiceLang = langMap[language] || "en-US";

      Speech.speak(text, {
        language: voiceLang,
        pitch: 1.0,
        rate: 0.95,
        onDone: () => setSpeakingMsgId(null),
        onError: () => {
          if (voiceLang !== "en-US") {
            Speech.speak(text, {
              language: "en-US",
              pitch: 1.0,
              rate: 0.95,
              onDone: () => setSpeakingMsgId(null),
              onError: () => setSpeakingMsgId(null)
            });
          } else {
            setSpeakingMsgId(null);
          }
        }
      });
    } catch {
      setSpeakingMsgId(null);
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: String(Date.now()),
      sender: "user",
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 100);

    try {
      const res = await api.buyerCopilot({ message: query, language });
      const answerText =
        res?.reply_text ||
        res?.response ||
        res?.message ||
        res?.reply ||
        (typeof res === "string"
          ? res
          : (language === "te"
              ? "మా మార్కెట్‌ప్లేస్‌లో మీకోసం కొన్ని అథెంటిక్ కళారూపాలు లభించాయి. కింద చూడవచ్చు."
              : "I found some heritage crafts for you in our marketplace. Explore the recommendations below."));

      const aiMsg: ChatMessage = {
        id: String(Date.now() + 1),
        sender: "ai",
        text: answerText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        products: Array.isArray(res?.recommended_products) ? res.recommended_products : []
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: String(Date.now() + 1),
        sender: "ai",
        text:
          "I had trouble connecting to the artisan intelligence network. " +
          (err?.detail || err?.message || "Please check your connection and try again."),
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FCF9F8" />

      {/* Top App Bar (Exact Stitch Design) */}
      <View style={styles.topBar}>
        <View style={styles.topBarLeft}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/buyer");
            }}
            style={styles.iconBtn}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={20} color={theme.accent} />
          </Pressable>
          <View style={styles.brandGroup}>
            <MaterialIcons name="storefront" size={24} color={theme.accent} />
            <Text style={styles.brandTitle}>Artisan-Ai</Text>
          </View>
        </View>

        <View style={styles.topBarRight}>
          <Pressable
            style={styles.cartIconBtn}
            onPress={() => router.push("/buyer-cart")}
            hitSlop={10}
          >
            <Ionicons name="bag-handle-outline" size={20} color={theme.ink} />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Date Divider */}
          <View style={styles.dateDivider}>
            <Text style={styles.dateDividerText}>Heritage Companion</Text>
          </View>

          {/* Messages Feed */}
          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.messageRow,
                m.sender === "user" ? styles.userRow : styles.aiRow
              ]}
            >
              {m.sender === "ai" && (
                <View style={styles.aiAvatar}>
                  <Ionicons name="sparkles" size={14} color="#fff" />
                </View>
              )}

              <View
                style={[
                  styles.bubble,
                  m.sender === "user" ? styles.userBubble : styles.aiBubble
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    m.sender === "user" ? styles.userText : styles.aiText
                  ]}
                >
                  {m.text}
                </Text>

                {/* Embedded Product Cards (Stitch Design) */}
                {m.products && m.products.length > 0 && (
                  <View style={styles.productsContainer}>
                    <Text style={styles.productsHeader}>
                      {language === "te" ? "సిఫార్సు చేయబడిన కళారూపాలు:" : language === "hi" ? "सुझाए गए हस्तशिल्प:" : "Recommended Crafts:"}
                    </Text>
                    {m.products.slice(0, 3).map((prod) => {
                      const img = prod.enhanced_image_url || prod.image_url;
                      return (
                        <Pressable
                          key={prod.id}
                          style={styles.productCard}
                          onPress={() => router.push(`/product?id=${prod.id}`)}
                        >
                          <Image
                            source={{
                              uri:
                                img ||
                                "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=400"
                            }}
                            style={styles.productThumb}
                            resizeMode="cover"
                          />
                          <View style={styles.productInfo}>
                            <Text style={styles.productTitle} numberOfLines={1}>
                              {prod.title}
                            </Text>
                            <Text style={styles.productCategory} numberOfLines={1}>
                              {prod.category || "Authentic Craft"}
                            </Text>
                            <Text style={styles.productPrice}>
                              ₹{Number(prod.price || 0).toLocaleString("en-IN")}
                            </Text>
                          </View>
                          <View style={styles.viewBtn}>
                            <Ionicons name="arrow-forward" size={16} color="#fff" />
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                <View style={styles.bubbleBottomRow}>
                  {m.sender === "ai" && (
                    <Pressable
                      style={styles.speakBtn}
                      onPress={() => handleToggleSpeech(m.id, m.text)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Read aloud"
                    >
                      <Ionicons
                        name={speakingMsgId === m.id ? "volume-high" : "volume-medium-outline"}
                        size={15}
                        color={speakingMsgId === m.id ? theme.colors.primary : theme.colors.inkMuted}
                      />
                      <Text
                        style={[
                          styles.speakBtnText,
                          speakingMsgId === m.id && { color: theme.colors.primary }
                        ]}
                      >
                        {speakingMsgId === m.id
                          ? (language === "te" ? "వివరిస్తోంది…" : "Speaking…")
                          : (language === "te" ? "వినండి" : "Listen")}
                      </Text>
                    </Pressable>
                  )}
                  <Text
                    style={[
                      styles.timestamp,
                      m.sender === "user" ? styles.userTimestamp : styles.aiTimestamp
                    ]}
                  >
                    {m.timestamp}
                  </Text>
                </View>
              </View>

              {m.sender === "user" && (
                <View style={styles.userAvatar}>
                  <Ionicons name="person" size={14} color="#fff" />
                </View>
              )}
            </View>
          ))}

          {loading && (
            <View style={[styles.messageRow, styles.aiRow]}>
              <View style={styles.aiAvatar}>
                <Ionicons name="sparkles" size={14} color="#fff" />
              </View>
              <View style={[styles.bubble, styles.aiBubble, styles.loadingBubble]}>
                <ActivityIndicator size="small" color={theme.accent} />
                <Text style={styles.thinkingText}>
                  {language === "te"
                    ? "సాంప్రదాయ కళాఖండాల వివరాలు పరిశీలిస్తోంది…"
                    : language === "hi"
                    ? "पारंपरिक कलाकृतियों की जानकारी खोजी जा रही है…"
                    : "Searching heritage archives & craft lineage…"}
                </Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Suggestion Chips Above Input */}
        <View style={styles.chipsContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}
          >
            {(SUGGESTIONS_BY_LANG[language] || SUGGESTIONS_BY_LANG.en).map((item, idx) => (
              <Pressable
                key={idx}
                onPress={() => sendMessage(item)}
                style={styles.chip}
                disabled={loading}
              >
                <Text style={styles.chipText}>{item}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Bottom Chat Input Bar */}
        <View style={[styles.inputContainer, !isKeyboardVisible && { paddingBottom: insets.bottom + 76 }]}>
          <View style={styles.inputPill}>
            <TextInput
              style={styles.input}
              placeholder={
                language === "te"
                  ? "కళలు, చేతివృత్తులు, బహుమతుల గురించి అడగండి..."
                  : language === "hi"
                  ? "हस्तशिल्प, पारंपरिक कला, साड़ियों के बारे में पूछें..."
                  : "Ask about crafts, handmade gifts, silk, pottery…"
              }
              placeholderTextColor="#A89F95"
              value={input}
              onChangeText={setInput}
              onFocus={() => {
                setTimeout(() => {
                  scrollRef.current?.scrollToEnd({ animated: true });
                }, 150);
              }}
              onSubmitEditing={() => sendMessage()}
              returnKeyType="send"
              editable={!loading}
            />
          </View>
          <Pressable
            onPress={() => sendMessage()}
            style={[
              styles.sendBtn,
              (!input.trim() || loading) && styles.sendBtnDisabled
            ]}
            disabled={!input.trim() || loading}
          >
            <Ionicons name="send" size={16} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <BottomNavigation role="buyer" visible={!isKeyboardVisible} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#FCF9F8"
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: "#FCF9F8",
    borderBottomWidth: 1,
    borderBottomColor: "#F0EDED"
  },
  topBarLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  topBarRight: {
    flexDirection: "row",
    alignItems: "center"
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F6F3F2",
    alignItems: "center",
    justifyContent: "center"
  },
  cartIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F6F3F2",
    alignItems: "center",
    justifyContent: "center"
  },
  brandGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginLeft: 4
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#9F3C16",
    letterSpacing: -0.5
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingBottom: 24
  },
  dateDivider: {
    alignSelf: "center",
    backgroundColor: "#F0EDED",
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 20,
    marginBottom: 16
  },
  dateDividerText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#57423B"
  },
  messageRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginBottom: 16,
    gap: 8
  },
  userRow: {
    justifyContent: "flex-end"
  },
  aiRow: {
    justifyContent: "flex-start"
  },
  aiAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#9F3C16",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#9F3C16",
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2
  },
  userAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#835500",
    alignItems: "center",
    justifyContent: "center",
    elevation: 2
  },
  bubble: {
    maxWidth: "80%",
    borderRadius: 18,
    padding: 14,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1
  },
  aiBubble: {
    backgroundColor: "#F6F3F2",
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(222, 192, 183, 0.4)"
  },
  userBubble: {
    backgroundColor: "#BF542C",
    borderBottomRightRadius: 4
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 21
  },
  aiText: {
    color: "#1B1C1C"
  },
  userText: {
    color: "#FFFFFF",
    fontWeight: "500"
  },
  bubbleBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    gap: 8
  },
  speakBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(159, 60, 22, 0.08)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    gap: 4
  },
  speakBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8A726A"
  },
  timestamp: {
    fontSize: 10.5,
    textAlign: "right"
  },
  aiTimestamp: {
    color: theme.colors.inkMuted
  },
  userTimestamp: {
    color: "rgba(255, 255, 255, 0.8)"
  },
  productsContainer: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight
  },
  productsHeader: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    marginBottom: 8
  },
  productCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 9,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.xs
  },
  productThumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: theme.colors.cream
  },
  productInfo: {
    flex: 1,
    marginLeft: 10
  },
  productTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink
  },
  productCategory: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    marginTop: 1
  },
  productPrice: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.primary,
    marginTop: 2,
    fontVariant: ["tabular-nums"]
  },
  viewBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8
  },
  loadingBubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  thinkingText: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    fontStyle: "italic",
    flexShrink: 1
  },
  chipsContainer: {
    backgroundColor: theme.colors.background,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight
  },
  chipsScroll: {
    paddingHorizontal: 16,
    gap: 8
  },
  chip: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.full,
    paddingHorizontal: 14,
    minHeight: 36,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.border
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.ink
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: theme.colors.background,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight,
    gap: 10
  },
  inputPill: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: 24,
    paddingHorizontal: 16,
    minHeight: 46,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.border
  },
  input: {
    fontSize: 14,
    color: theme.colors.ink
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.sm
  },
  sendBtnDisabled: {
    backgroundColor: theme.colors.border,
    shadowOpacity: 0,
    elevation: 0
  }
});

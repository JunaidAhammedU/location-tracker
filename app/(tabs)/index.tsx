import { IconSymbol } from "@/components/ui/icon-symbol";
import { BorderRadius, Colors, Spacing } from "@/constants/theme";
import { tools } from "@/constants/tools";
import { useRouter } from "expo-router";
import React from "react";
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CARD_GAP = Spacing.md;
const CARD_WIDTH = (SCREEN_WIDTH - Spacing.lg * 2 - CARD_GAP) / 2;

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>TOOLBOX</Text>
        </View>

        {/* Tool Grid */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Tools</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{tools.length}</Text>
          </View>
        </View>

        <View style={styles.grid}>
          {tools.map((tool) => (
            <Pressable
              key={tool.id}
              onPress={() => router.push(tool.route as any)}
              style={({ pressed }) => [
                styles.card,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.cardGlow} />
              <View style={styles.cardContent}>
                <View style={styles.iconContainer}>
                  <IconSymbol
                    name={tool.icon as any}
                    size={28}
                    color="#FFFFFF"
                  />
                </View>
                <Text style={styles.cardTitle}>{tool.name}</Text>
                <Text style={styles.cardDescription}>{tool.description}</Text>
              </View>
              <View style={styles.cardArrow}>
                <IconSymbol
                  name="chevron.right"
                  size={14}
                  color={Colors.dark.textSecondary}
                />
              </View>
            </Pressable>
          ))}

          {/* Coming Soon card */}
          <View style={[styles.card, styles.comingSoonCard]}>
            <View style={styles.cardContent}>
              <View style={[styles.iconContainer, styles.comingSoonIcon]}>
                <IconSymbol
                  name="plus"
                  size={28}
                  color={Colors.dark.textSecondary}
                />
              </View>
              <Text style={[styles.cardTitle, styles.comingSoonText]}>
                More Soon
              </Text>
              <Text style={styles.cardDescription}>Stay tuned!</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.dark.background,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  header: {
    alignItems: "center",
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xl,
  },
  titleGlow: {
    fontSize: 48,
    marginBottom: Spacing.sm,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: Colors.dark.text,
    letterSpacing: 3,
    textShadowColor: "rgba(139, 92, 246, 0.5)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 15,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: Spacing.xs,
    letterSpacing: 0.5,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.dark.text,
    letterSpacing: 0.5,
  },
  badge: {
    backgroundColor: Colors.dark.accent,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: CARD_GAP,
  },
  card: {
    width: CARD_WIDTH,
    backgroundColor: Colors.dark.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    minHeight: 150,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  cardPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  cardGlow: {
    position: "absolute",
    top: -20,
    right: -20,
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(139, 92, 246, 0.15)",
  },
  cardContent: {
    flex: 1,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.md,
    backgroundColor: "rgba(139, 92, 246, 0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.dark.text,
    marginBottom: 4,
  },
  cardDescription: {
    fontSize: 12,
    color: Colors.dark.textSecondary,
    lineHeight: 16,
  },
  cardArrow: {
    alignSelf: "flex-end",
    marginTop: Spacing.sm,
  },
  comingSoonCard: {
    borderStyle: "dashed",
    borderColor: Colors.dark.border,
    opacity: 0.6,
  },
  comingSoonIcon: {
    backgroundColor: "rgba(155, 161, 166, 0.15)",
  },
  comingSoonText: {
    color: Colors.dark.textSecondary,
  },
});

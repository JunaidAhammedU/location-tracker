import { Audio } from "expo-av";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// ─── Colors per dice value ──────────────────────────────────────
const DICE_COLORS: Record<number, string> = {
  1: "#352a53ff", // Vibrant orange
  2: "#2c2334ff", // Bold blue
  3: "#352a53ff", // Bright yellow
  4: "#2c2334ff", // Neon green
  5: "#352a53ff", // Electric purple
  6: "#2c2334ff", // Hot red
};

// ─── Dot layouts: [yFraction, xFraction] on screen ──────────────
const DOT_SIZE = Math.min(SCREEN_WIDTH * 0.15, 64);

const DOT_LAYOUTS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.38, 0.5],
    [0.62, 0.5],
  ],
  3: [
    [0.32, 0.5],
    [0.5, 0.5],
    [0.68, 0.5],
  ],
  4: [
    [0.35, 0.35],
    [0.35, 0.65],
    [0.65, 0.35],
    [0.65, 0.65],
  ],
  5: [
    [0.3, 0.32],
    [0.3, 0.68],
    [0.5, 0.5],
    [0.7, 0.32],
    [0.7, 0.68],
  ],
  6: [
    [0.3, 0.35],
    [0.3, 0.65],
    [0.5, 0.35],
    [0.5, 0.65],
    [0.7, 0.35],
    [0.7, 0.65],
  ],
};

// ─── Single full-screen dice panel ──────────────────────────────
function DicePanel({ value }: { value: number }) {
  const color = DICE_COLORS[value];
  const dots = DOT_LAYOUTS[value];

  return (
    <View style={[styles.panel, { backgroundColor: color }]}>
      {dots.map(([yFrac, xFrac], i) => (
        <View
          key={i}
          style={[
            styles.dot,
            {
              top: yFrac * SCREEN_HEIGHT - DOT_SIZE / 2,
              left: xFrac * SCREEN_WIDTH - DOT_SIZE / 2,
            },
          ]}
        />
      ))}
    </View>
  );
}

// ─── Generate scroll sequence ───────────────────────────────────
// Creates a random sequence of dice values, ending on finalValue
function generateSequence(finalValue: number, length: number): number[] {
  const seq: number[] = [];
  for (let i = 0; i < length - 1; i++) {
    seq.push(Math.floor(Math.random() * 6) + 1);
  }
  seq.push(finalValue);
  return seq;
}

const SCROLL_PANELS = 16; // Number of panels to scroll through
const SCROLL_DURATION = 2800; // ms — total animation time

// ─── Main screen ────────────────────────────────────────────────
export default function DiceRollerScreen() {
  const [diceValue, setDiceValue] = useState(1);
  const [isRolling, setIsRolling] = useState(false);
  const [rollCount, setRollCount] = useState(0);
  const [sequence, setSequence] = useState<number[]>([1]);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const scrollX = useSharedValue(0);
  const lastPanelIndex = useRef(0);
  const tickSound = useRef<Audio.Sound | null>(null);

  // Preload tick sound on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const { sound } = await Audio.Sound.createAsync(
        require("@/assets/sounds/tick.wav"),
        { volume: 0.6 },
      );
      if (mounted) tickSound.current = sound;
    })();
    return () => {
      mounted = false;
      tickSound.current?.unloadAsync();
    };
  }, []);

  // Play tick sound
  const playTick = useCallback(async () => {
    try {
      if (tickSound.current) {
        await tickSound.current.setPositionAsync(0);
        await tickSound.current.playAsync();
      }
    } catch {}
  }, []);

  // Haptic + sound feedback when crossing panel boundaries
  const triggerPanelHaptic = useCallback(
    (panelIndex: number) => {
      if (panelIndex !== lastPanelIndex.current && panelIndex >= 0) {
        lastPanelIndex.current = panelIndex;

        // Play tick sound on every panel transition
        playTick();

        // Heavier haptic as we slow down (last 3 panels)
        const remaining = SCROLL_PANELS - panelIndex;
        if (remaining <= 2) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        } else if (remaining <= 5) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }
    },
    [playTick],
  );

  useAnimatedReaction(
    () => {
      // Current panel index based on scroll position
      return Math.floor(Math.abs(scrollX.value) / SCREEN_WIDTH);
    },
    (currentPanel) => {
      runOnJS(triggerPanelHaptic)(currentPanel);
    },
  );

  const rollDice = useCallback(() => {
    if (isRolling) return;
    setIsRolling(true);

    // Initial heavy tap haptic
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    // Pick final result
    const finalValue = Math.floor(Math.random() * 6) + 1;
    const seq = generateSequence(finalValue, SCROLL_PANELS);
    setSequence(seq);

    // Reset scroll position
    lastPanelIndex.current = 0;
    scrollX.value = 0;

    // Small delay to let state update, then animate
    requestAnimationFrame(() => {
      const totalDistance = (SCROLL_PANELS - 1) * SCREEN_WIDTH;

      scrollX.value = withTiming(-totalDistance, {
        duration: SCROLL_DURATION,
        easing: Easing.bezier(0.2, 0.0, 0.1, 1.0), // Fast start, very slow end
      });

      // Finalize after animation
      setTimeout(() => {
        setDiceValue(finalValue);
        setRollCount((c) => c + 1);

        // Final landing haptic
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        // Reset: collapse to single panel showing result
        setTimeout(() => {
          setSequence([finalValue]);
          scrollX.value = 0;
          setIsRolling(false);
        }, 100);
      }, SCROLL_DURATION + 50);
    });
  }, [isRolling, scrollX]);

  // Animated strip style
  const stripStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: scrollX.value }],
  }));

  return (
    <View style={styles.container}>
      {/* Scrolling strip of panels */}
      <Animated.View
        style={[
          styles.strip,
          { width: sequence.length * SCREEN_WIDTH },
          stripStyle,
        ]}
      >
        {sequence.map((val, i) => (
          <DicePanel key={`${i}-${val}`} value={val} />
        ))}
      </Animated.View>

      {/* Tap overlay (captures taps) */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={rollDice}
        disabled={isRolling}
      />

      {/* Back button */}
      <Pressable
        style={[styles.backButton, { top: insets.top + 8 }]}
        onPress={() => router.back()}
        hitSlop={20}
      >
        <Text style={styles.backButtonText}>←</Text>
      </Pressable>

      {/* Bottom info bar */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.bottomContent}>
          <View style={styles.rollInfo}>
            <Text style={styles.diceEmoji}>🎲</Text>
            <Text style={styles.valueText}>{diceValue}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.rollCountContainer}>
            <Text style={styles.rollCountLabel}>ROLLS</Text>
            <Text style={styles.rollCountValue}>{rollCount}</Text>
          </View>
        </View>

        <Text style={styles.tapHint}>
          {isRolling ? "Rolling..." : "Tap anywhere to roll"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#000",
  },
  strip: {
    flexDirection: "row",
    height: SCREEN_HEIGHT,
  },
  panel: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  },
  dot: {
    position: "absolute",
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: "#FFFFFF",
    shadowColor: "rgba(0,0,0,0.25)",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 6,
  },
  backButton: {
    position: "absolute",
    left: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.2)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 10,
  },
  backButtonText: {
    fontSize: 22,
    color: "#FFFFFF",
    fontWeight: "700",
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 24,
    paddingTop: 20,
    backgroundColor: "rgba(0,0,0,0.15)",
  },
  bottomContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  rollInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  diceEmoji: {
    fontSize: 24,
  },
  valueText: {
    fontSize: 36,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 1,
  },
  divider: {
    width: 1,
    height: 30,
    backgroundColor: "rgba(255,255,255,0.3)",
  },
  rollCountContainer: {
    alignItems: "center",
  },
  rollCountLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.6)",
    letterSpacing: 2,
  },
  rollCountValue: {
    fontSize: 24,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  tapHint: {
    textAlign: "center",
    fontSize: 13,
    color: "rgba(255,255,255,0.5)",
    marginTop: 12,
    letterSpacing: 0.5,
  },
});

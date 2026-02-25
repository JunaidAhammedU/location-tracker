import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  GestureResponderEvent,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// ─── HSB ↔ RGB ──────────────────────────────────────────────────
function hsbToRgb(h: number, s: number, v: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r1: number, g1: number, b1: number;
  if (h < 60) {
    r1 = c;
    g1 = x;
    b1 = 0;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
    b1 = 0;
  } else if (h < 180) {
    r1 = 0;
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    r1 = 0;
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    g1 = 0;
    b1 = c;
  } else {
    r1 = c;
    g1 = 0;
    b1 = x;
  }
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function lum(r: number, g: number, b: number): boolean {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55;
}

// ─── Layout ─────────────────────────────────────────────────────
const PAD = 20;
const AREA_W = SCREEN_WIDTH - PAD * 2;
const AREA_H = 200;
const HUE_H = 32;
const MAG_SIZE = 90;
const SHADE_N = 10;
const SHADE_GAP = 8;
const SHADE_W = (AREA_W - SHADE_GAP * (SHADE_N - 1)) / SHADE_N;

// Reduced grid: 18×12 = 216 cells (was 504)
const COLS = 18;
const ROWS = 12;
const CELL_W = AREA_W / COLS;
const CELL_H = AREA_H / ROWS;

// ─── Memoised gradient ──────────────────────────────────────────
const GradientGrid = React.memo(({ hue }: { hue: number }) => {
  const cells = useMemo(() => {
    const out: React.JSX.Element[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const s = col / (COLS - 1);
        const v = 1 - row / (ROWS - 1);
        const [r, g, b] = hsbToRgb(hue, s, v);
        out.push(
          <View
            key={`${row}-${col}`}
            style={{
              position: "absolute",
              left: col * CELL_W,
              top: row * CELL_H,
              width: CELL_W + 1,
              height: CELL_H + 1,
              backgroundColor: `rgb(${r},${g},${b})`,
            }}
          />,
        );
      }
    }
    return out;
  }, [hue]);
  return <>{cells}</>;
});

// ─── Static hue strip ───────────────────────────────────────────
const HueStrip = React.memo(() => {
  const segs = 48;
  const segW = AREA_W / segs;
  const segments = useMemo(
    () =>
      Array.from({ length: segs }, (_, i) => {
        const h = (i / segs) * 360;
        const [r, g, b] = hsbToRgb(h, 1, 1);
        return (
          <View
            key={i}
            style={{
              position: "absolute",
              left: i * segW,
              top: 0,
              width: segW + 1,
              height: HUE_H,
              backgroundColor: `rgb(${r},${g},${b})`,
            }}
          />
        );
      }),
    [],
  );
  return <>{segments}</>;
});

// ═════════════════════════════════════════════════════════════════
export default function ColorPickerScreen() {
  // Display state — updated via throttled RAF, not every touch move
  const [displayR, setR] = useState(41);
  const [displayG, setG] = useState(121);
  const [displayB, setB] = useState(255);
  const [displayHex, setHex] = useState("#2979FF");
  const [hue, setHue] = useState(210);
  const [copied, setCopied] = useState(false);

  // Refs for live values during drag (no re-renders)
  const satRef = useRef(0.75);
  const briRef = useRef(0.9);
  const hueRef = useRef(210);
  const lastStateUpdate = useRef(0);
  const pendingRAF = useRef<number | null>(null);

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const copyPulse = useSharedValue(1);

  // ── Shared values for cursor & magnifier (UI thread, no re-renders) ──
  const cursorXSV = useSharedValue(0.75 * AREA_W);
  const cursorYSV = useSharedValue((1 - 0.9) * AREA_H);
  const hueCursorXSV = useSharedValue((210 / 360) * AREA_W);
  const magXSV = useSharedValue(0);
  const magYSV = useSharedValue(0);
  const touchingSV = useSharedValue(0);
  const magColorSV = useSharedValue("#2979FF");
  const magLightSV = useSharedValue(false);

  // ── Animated styles (run on UI thread) ─────────────────────────
  const cursorStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: cursorXSV.value - 13 },
      { translateY: cursorYSV.value - 13 },
    ],
  }));

  const hueCursorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: hueCursorXSV.value - 10 }],
  }));

  const magStyle = useAnimatedStyle(() => {
    const rawLeft = magXSV.value - MAG_SIZE / 2;
    const left = Math.max(0, Math.min(rawLeft, AREA_W - MAG_SIZE));
    const rawTop = magYSV.value - MAG_SIZE - 24;
    const top = rawTop < 0 ? magYSV.value + 24 : rawTop;
    return {
      opacity: touchingSV.value,
      transform: [
        { translateX: left },
        { translateY: top },
        { scale: touchingSV.value },
      ],
    };
  });

  // ── Computed display values ────────────────────────────────────
  const light = lum(displayR, displayG, displayB);
  const fg = light ? "#000" : "#FFF";
  const fgSub = light ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.45)";

  const shades = useMemo(() => {
    return Array.from({ length: SHADE_N }, (_, i) => {
      const v = 1 - (i / (SHADE_N - 1)) * 0.85;
      const [sr, sg, sb] = hsbToRgb(hue, satRef.current, v);
      return { hex: rgbToHex(sr, sg, sb), v };
    });
  }, [hue, displayHex]); // recompute when color changes

  // ── Flush state update (RAF-throttled) ─────────────────────────
  const flushState = useCallback(() => {
    const [r, g, b] = hsbToRgb(hueRef.current, satRef.current, briRef.current);
    setR(r);
    setG(g);
    setB(b);
    setHex(rgbToHex(r, g, b));
    pendingRAF.current = null;
  }, []);

  const scheduleUpdate = useCallback(() => {
    if (pendingRAF.current !== null) return;
    pendingRAF.current = requestAnimationFrame(flushState);
  }, [flushState]);

  // ── Gradient touch handlers ────────────────────────────────────
  const handleGradientTouch = useCallback(
    (x: number, y: number) => {
      const cx = Math.max(0, Math.min(x, AREA_W));
      const cy = Math.max(0, Math.min(y, AREA_H));
      const newSat = cx / AREA_W;
      const newBri = 1 - cy / AREA_H;

      // Update refs (no re-render)
      satRef.current = newSat;
      briRef.current = newBri;

      // Move cursor & magnifier instantly via shared values
      cursorXSV.value = cx;
      cursorYSV.value = cy;
      magXSV.value = cx;
      magYSV.value = cy;

      // Compute color for magnifier label
      const [r, g, b] = hsbToRgb(hueRef.current, newSat, newBri);
      magColorSV.value = rgbToHex(r, g, b);
      magLightSV.value = lum(r, g, b);

      // Schedule throttled React state update
      scheduleUpdate();
    },
    [
      cursorXSV,
      cursorYSV,
      magXSV,
      magYSV,
      magColorSV,
      magLightSV,
      scheduleUpdate,
    ],
  );

  const gradientGrant = useCallback(
    (e: GestureResponderEvent) => {
      touchingSV.value = withTiming(1, { duration: 120 });
      handleGradientTouch(e.nativeEvent.locationX, e.nativeEvent.locationY);
    },
    [touchingSV, handleGradientTouch],
  );

  const gradientMove = useCallback(
    (e: GestureResponderEvent) => {
      handleGradientTouch(e.nativeEvent.locationX, e.nativeEvent.locationY);
    },
    [handleGradientTouch],
  );

  const gradientRelease = useCallback(() => {
    touchingSV.value = withTiming(0, { duration: 200 });
    flushState(); // Final accurate update
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [touchingSV, flushState]);

  // ── Hue touch handlers ─────────────────────────────────────────
  const handleHueTouch = useCallback(
    (x: number) => {
      const cx = Math.max(0, Math.min(x, AREA_W));
      const newHue = (cx / AREA_W) * 360;
      hueRef.current = newHue;
      hueCursorXSV.value = cx;
      setHue(Math.round(newHue)); // Hue changes are less frequent, OK to setState
      scheduleUpdate();
    },
    [hueCursorXSV, scheduleUpdate],
  );

  const hueGrant = useCallback(
    (e: GestureResponderEvent) => {
      handleHueTouch(e.nativeEvent.locationX);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [handleHueTouch],
  );

  const hueMove = useCallback(
    (e: GestureResponderEvent) => {
      handleHueTouch(e.nativeEvent.locationX);
    },
    [handleHueTouch],
  );

  // ── Copy / share ──────────────────────────────────────────────
  const copyHex = useCallback(async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    copyPulse.value = withSequence(
      withTiming(1.12, { duration: 80 }),
      withSpring(1, { damping: 8, stiffness: 300 }),
    );
    try {
      await Share.share({
        message: `${displayHex}\nRGB(${displayR}, ${displayG}, ${displayB})`,
      });
    } catch {}
    setTimeout(() => setCopied(false), 2000);
  }, [displayHex, displayR, displayG, displayB, copyPulse]);

  const selectShade = useCallback(
    (v: number) => {
      briRef.current = v;
      cursorYSV.value = withTiming((1 - v) * AREA_H, { duration: 150 });
      flushState();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [cursorYSV, flushState],
  );

  const copyAnim = useAnimatedStyle(() => ({
    transform: [{ scale: copyPulse.value }],
  }));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={20}
        >
          <Text style={styles.backIcon}>←</Text>
        </Pressable>
        <Text style={styles.title}>Color Picker</Text>
        <Pressable onPress={copyHex} hitSlop={12}>
          <Animated.View style={copyAnim}>
            <Text style={styles.shareIcon}>{copied ? "✓" : "↗"}</Text>
          </Animated.View>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Preview ─────────────────────────────────────────── */}
        <View style={[styles.preview, { backgroundColor: displayHex }]}>
          <View>
            <Text style={[styles.pHex, { color: fg }]}>{displayHex}</Text>
            <Text style={[styles.pRgb, { color: fgSub }]}>
              RGB({displayR}, {displayG}, {displayB})
            </Text>
          </View>
          <Pressable
            onPress={copyHex}
            style={[
              styles.copyChip,
              {
                backgroundColor: light
                  ? "rgba(0,0,0,0.08)"
                  : "rgba(255,255,255,0.12)",
              },
            ]}
          >
            <Text style={[styles.copyTxt, { color: fg }]}>
              {copied ? "✓ Copied" : "Copy HEX"}
            </Text>
          </Pressable>
        </View>

        {/* ── Gradient area ───────────────────────────────────── */}
        <Text style={styles.label}>SATURATION & BRIGHTNESS</Text>
        <View
          style={styles.gradientBox}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={gradientGrant}
          onResponderMove={gradientMove}
          onResponderRelease={gradientRelease}
          onResponderTerminate={gradientRelease}
        >
          <GradientGrid hue={hue} />

          {/* Animated cursor (shared value driven, no re-renders) */}
          <Animated.View
            style={[
              styles.cursor,
              { borderColor: light ? "rgba(0,0,0,0.5)" : "#FFF" },
              cursorStyle,
            ]}
          >
            <View
              style={[styles.cursorInner, { backgroundColor: displayHex }]}
            />
          </Animated.View>

          {/* Animated magnifier */}
          <Animated.View style={[styles.magnifier, magStyle]}>
            <View style={[styles.magColor, { backgroundColor: displayHex }]} />
            <Text style={styles.magEmoji}>🔍</Text>
            <Text style={[styles.magHex, { color: fg }]}>{displayHex}</Text>
          </Animated.View>
        </View>

        {/* ── Hue slider ──────────────────────────────────────── */}
        <Text style={styles.label}>HUE</Text>
        <View
          style={styles.hueBar}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={hueGrant}
          onResponderMove={hueMove}
          onResponderRelease={() =>
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          }
        >
          <HueStrip />
          <Animated.View style={[styles.hueCursor, hueCursorStyle]} />
        </View>

        {/* ── Shade strip ─────────────────────────────────────── */}
        <Text style={styles.label}>SHADES</Text>
        <View style={styles.shadeRow}>
          {shades.map((sh, i) => {
            const isSel = Math.abs(sh.v - briRef.current) < 0.06;
            return (
              <Pressable
                key={i}
                onPress={() => selectShade(sh.v)}
                style={[
                  styles.shade,
                  { backgroundColor: sh.hex },
                  isSel && styles.shadeSel,
                ]}
              />
            );
          })}
        </View>

        {/* ── Info row ────────────────────────────────────────── */}
        <View style={styles.infoRow}>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>HEX</Text>
            <Pressable onPress={copyHex}>
              <Text style={styles.infoVal}>{displayHex}</Text>
            </Pressable>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>R</Text>
            <Text style={styles.infoVal}>{displayR}</Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>G</Text>
            <Text style={styles.infoVal}>{displayG}</Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>B</Text>
            <Text style={styles.infoVal}>{displayB}</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0A0A0F" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: PAD,
    paddingVertical: 12,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.08)",
    justifyContent: "center",
    alignItems: "center",
  },
  backIcon: { fontSize: 22, color: "#FFF", fontWeight: "700" },
  title: { fontSize: 18, fontWeight: "800", color: "#FFF", letterSpacing: 0.5 },
  shareIcon: { fontSize: 20, color: "#FFF" },

  scroll: { paddingHorizontal: PAD },

  // Preview
  preview: {
    borderRadius: 24,
    padding: 24,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 100,
    marginBottom: 8,
  },
  pHex: {
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 1.5,
    fontFamily: "monospace",
  },
  pRgb: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 4,
    fontFamily: "monospace",
  },
  copyChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14 },
  copyTxt: { fontSize: 12, fontWeight: "700", letterSpacing: 0.3 },

  // Labels
  label: {
    fontSize: 11,
    fontWeight: "700",
    color: "rgba(255,255,255,0.35)",
    letterSpacing: 2,
    marginTop: 20,
    marginBottom: 10,
  },

  // Gradient
  gradientBox: {
    width: AREA_W,
    height: AREA_H,
    borderRadius: 16,
    overflow: "hidden",
    position: "relative",
  },
  cursor: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 3,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 5,
  },
  cursorInner: { width: 16, height: 16, borderRadius: 8 },

  // Magnifier
  magnifier: {
    position: "absolute",
    left: 0,
    top: 0,
    width: MAG_SIZE,
    height: MAG_SIZE,
    borderRadius: MAG_SIZE / 2,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.4)",
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 12,
  },
  magColor: { ...StyleSheet.absoluteFillObject },
  magEmoji: { fontSize: 22, zIndex: 2 },
  magHex: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    fontFamily: "monospace",
    zIndex: 2,
    marginTop: 2,
  },

  // Hue slider
  hueBar: {
    width: AREA_W,
    height: HUE_H,
    borderRadius: HUE_H / 2,
    overflow: "hidden",
    position: "relative",
  },
  hueCursor: {
    position: "absolute",
    left: 0,
    top: -2,
    width: 20,
    height: HUE_H + 4,
    borderRadius: 10,
    borderWidth: 3,
    borderColor: "#FFF",
    backgroundColor: "transparent",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 6,
    zIndex: 5,
  },

  // Shade strip
  shadeRow: { flexDirection: "row", justifyContent: "space-between" },
  shade: { width: SHADE_W, height: SHADE_W, borderRadius: SHADE_W * 0.3 },
  shadeSel: {
    borderWidth: 2.5,
    borderColor: "#FFF",
    shadowColor: "#FFF",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 6,
  },

  // Info row
  infoRow: {
    flexDirection: "row",
    marginTop: 24,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 16,
    padding: 16,
    justifyContent: "space-between",
  },
  infoItem: { alignItems: "center" },
  infoLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.35)",
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  infoVal: {
    fontSize: 16,
    fontWeight: "800",
    color: "#FFF",
    fontFamily: "monospace",
  },
});

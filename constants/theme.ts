import { Platform } from "react-native";

// ─── Color Palette ──────────────────────────────────────────────
const accent = "#8B5CF6"; // Neon purple
const accentLight = "#A78BFA";
const secondary = "#06B6D4"; // Cyan
const success = "#10B981";
const warning = "#F59E0B";
const danger = "#EF4444";

export const Colors = {
  light: {
    text: "#ECEDEE",
    textSecondary: "#9BA1A6",
    background: "#0A0A0F",
    surface: "#1A1A2E",
    surfaceLight: "#252542",
    border: "#2A2A4A",
    tint: accent,
    accent,
    accentLight,
    secondary,
    success,
    warning,
    danger,
    icon: "#9BA1A6",
    tabIconDefault: "#6B7280",
    tabIconSelected: accent,
    cardGlow: "rgba(139, 92, 246, 0.15)",
  },
  dark: {
    text: "#ECEDEE",
    textSecondary: "#9BA1A6",
    background: "#0A0A0F",
    surface: "#1A1A2E",
    surfaceLight: "#252542",
    border: "#2A2A4A",
    tint: accent,
    accent,
    accentLight,
    secondary,
    success,
    warning,
    danger,
    icon: "#9BA1A6",
    tabIconDefault: "#6B7280",
    tabIconSelected: accent,
    cardGlow: "rgba(139, 92, 246, 0.15)",
  },
};

// ─── Spacing ────────────────────────────────────────────────────
export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

// ─── Border Radius ──────────────────────────────────────────────
export const BorderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

// ─── Fonts ──────────────────────────────────────────────────────
export const Fonts = Platform.select({
  ios: {
    sans: "system-ui",
    serif: "ui-serif",
    rounded: "ui-rounded",
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded:
      "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});

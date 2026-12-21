/**
 * Design tokens. Every colour, spacing and radius in the app comes from
 * here, so light/dark mode and future restyles are a one-file change.
 */
import type { TaskPriority } from "@contract";

const palette = {
  indigo500: "#6366F1",
  indigo600: "#4F46E5",
  indigo400: "#818CF8",
  red500: "#EF4444",
  red400: "#F87171",
  amber500: "#F59E0B",
  amber400: "#FBBF24",
  emerald500: "#10B981",
  emerald400: "#34D399",
  slate400: "#94A3B8",
  slate500: "#64748B",
};

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  /** Accent for text, icons, borders and links. */
  primary: string;
  /** Fill for primary buttons; primaryText sits on it (white, WCAG AA in both modes). */
  primaryFill: string;
  primaryText: string;
  primaryMuted: string;
  danger: string;
  dangerMuted: string;
  warning: string;
  warningMuted: string;
  success: string;
  successMuted: string;
  priority: Record<TaskPriority, string>;
}

export const lightColors: ThemeColors = {
  background: "#F6F7F9",
  surface: "#FFFFFF",
  surfaceMuted: "#EEF0F4",
  border: "#E2E5EB",
  text: "#0F172A",
  textMuted: "#475569",
  textSubtle: "#94A3B8",
  primary: palette.indigo600,
  primaryFill: palette.indigo600,
  primaryText: "#FFFFFF",
  primaryMuted: "#EEF2FF",
  danger: "#DC2626",
  dangerMuted: "#FEF2F2",
  warning: "#B45309",
  warningMuted: "#FFFBEB",
  success: "#047857",
  successMuted: "#ECFDF5",
  priority: { high: palette.red500, medium: palette.amber500, low: palette.slate400 },
};

export const darkColors: ThemeColors = {
  background: "#0B0D12",
  surface: "#151821",
  surfaceMuted: "#1E2230",
  border: "#2A2F3D",
  text: "#F1F5F9",
  textMuted: "#A5AFC0",
  textSubtle: "#64748B",
  primary: palette.indigo400,
  primaryFill: palette.indigo600,
  primaryText: "#FFFFFF",
  primaryMuted: "#1E1B4B",
  danger: palette.red400,
  dangerMuted: "#2A1215",
  warning: palette.amber400,
  warningMuted: "#2A2010",
  success: palette.emerald400,
  successMuted: "#0F2A22",
  priority: { high: palette.red400, medium: palette.amber400, low: palette.slate500 },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const typography = {
  title: { fontSize: 28, fontWeight: "700" as const, letterSpacing: -0.4 },
  heading: { fontSize: 20, fontWeight: "600" as const },
  body: { fontSize: 16, fontWeight: "400" as const },
  bodyStrong: { fontSize: 16, fontWeight: "600" as const },
  caption: { fontSize: 13, fontWeight: "500" as const },
  small: { fontSize: 12, fontWeight: "500" as const },
};

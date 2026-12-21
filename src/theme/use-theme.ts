import { useColorScheme } from "react-native";
import { darkColors, lightColors, radius, spacing, type ThemeColors, typography } from "./tokens";

export interface Theme {
  dark: boolean;
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
}

export function useTheme(): Theme {
  const dark = useColorScheme() === "dark";
  return { dark, colors: dark ? darkColors : lightColors, spacing, radius, typography };
}

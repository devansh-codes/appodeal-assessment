import { Ionicons } from "@expo/vector-icons";
import { Pressable } from "react-native";
import { useTheme } from "@/theme/use-theme";

interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
  round?: boolean;
  color?: string;
  testID?: string;
}

export function Checkbox({ checked, onToggle, label, round = false, color, testID }: CheckboxProps) {
  const { colors } = useTheme();
  const tint = color ?? colors.primary;
  return (
    <Pressable
      testID={testID}
      onPress={onToggle}
      hitSlop={12}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      style={({ pressed }) => ({
        width: 26,
        height: 26,
        borderRadius: round ? 13 : 7,
        borderWidth: 2,
        borderColor: checked ? tint : colors.textSubtle,
        backgroundColor: checked ? tint : "transparent",
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {checked ? <Ionicons name="checkmark" size={16} color={colors.surface} /> : null}
    </Pressable>
  );
}

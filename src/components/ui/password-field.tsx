import { forwardRef, useState } from "react";
import { useTheme } from "@/theme/use-theme";
import { IconButton } from "./icon-button";
import { TextField, type TextInputRef } from "./text-field";

type Props = Omit<React.ComponentProps<typeof TextField>, "secureTextEntry" | "accessory">;

/** A text field with a show/hide toggle inside it, as users expect on mobile. */
export const PasswordField = forwardRef<TextInputRef, Props>(function PasswordField(props, ref) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      ref={ref}
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      accessory={
        <IconButton
          icon={visible ? "eye-off-outline" : "eye-outline"}
          label={visible ? "Hide password" : "Show password"}
          color={colors.textMuted}
          onPress={() => setVisible((v) => !v)}
          testID={props.testID ? `${props.testID}-visibility` : undefined}
        />
      }
    />
  );
});

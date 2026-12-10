import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

type ButtonVariant = "accent" | "ink" | "outline";

type ButtonProps = {
  label: string;
  onPress: PressableProps["onPress"];
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  onPress,
  variant = "accent",
  disabled = false,
  loading = false,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;
  const backgroundColor =
    variant === "accent"
      ? theme.accent
      : variant === "ink"
        ? theme.text
        : theme.backgroundElement;
  const textColor =
    variant === "accent"
      ? theme.accentText
      : variant === "ink"
        ? theme.backgroundElement
        : theme.text;
  const borderColor = variant === "outline" ? theme.border : backgroundColor;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, borderColor },
        (pressed || isDisabled) && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <ThemedText type="smallBold" style={{ color: textColor }}>
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Space.four,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
  },
  pressed: {
    opacity: 0.65,
  },
});

import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/** A label on the left and its value on the right, for lists of terms. */
export function DetailRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
      <ThemedText type="smallBold" style={styles.value}>{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  value: { textAlign: "right", flexShrink: 1 },
});

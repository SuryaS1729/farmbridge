import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { DealSummary } from "@/lib/deals";

export function DealStagePill({ summary }: { summary: DealSummary }) {
  const theme = useTheme();
  const cancelled = summary.label === "CANCELLED";
  const backgroundColor = cancelled
    ? theme.dangerSoft
    : summary.highlighted
      ? theme.accent
      : theme.accentSoft;
  return (
    <View style={[styles.pill, { backgroundColor }]}>
      <ThemedText
        type="label"
        style={cancelled ? { color: theme.danger } : undefined}
        themeColor={cancelled ? undefined : summary.highlighted ? "accentText" : "text"}
      >
        {summary.label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    borderRadius: Radius.round,
    paddingHorizontal: Space.three,
    paddingVertical: Space.one,
  },
});

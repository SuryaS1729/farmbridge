import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { DealSummary } from "@/lib/deals";

export function DealStagePill({ summary }: { summary: DealSummary }) {
  const theme = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: summary.highlighted ? theme.accent : theme.accentSoft }]}>
      <ThemedText type="label" themeColor={summary.highlighted ? "accentText" : "text"}>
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

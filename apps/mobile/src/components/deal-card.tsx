import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { dealTotal, describeDeal, type DealSummary, type FarmerDeal } from "@/lib/deals";
import { formatPricePerKg, formatQuantity } from "@/lib/farmbridge-api";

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

/** A deal in brief. Tapping anywhere on it opens the deal's status screen. */
export function DealCard({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const summary = describeDeal(deal);
  const total = dealTotal(deal);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the status of this deal"
      onPress={() => router.push({ pathname: "/deal/[dealId]", params: { dealId: deal.dealId } })}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={styles.card}>
        <View style={styles.heading}>
          <ThemedText type="label" themeColor="textSecondary">YOUR DEAL</ThemedText>
          <DealStagePill summary={summary} />
        </View>
        <View style={styles.body}>
          <View style={styles.text}>
            <ThemedText type="figure">{summary.headline}</ThemedText>
            {deal.dealOfferedPricePerKg && deal.dealQuantityQuintals && deal.dealQuantityKg ? (
              <ThemedText type="smallBold">
                {formatQuantity(deal.dealQuantityQuintals, deal.dealQuantityKg)} at ₹
                {formatPricePerKg(deal.dealOfferedPricePerKg)}/kg
              </ThemedText>
            ) : null}
            {total ? (
              <ThemedText type="smallBold">
                {total.label}: {total.value}
              </ThemedText>
            ) : null}
            <ThemedText themeColor="textSecondary">{summary.message}</ThemedText>
          </View>
          <Icon name="chevronRight" color={theme.textSecondary} />
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.three },
  pressed: { opacity: 0.7 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Space.two },
  body: { flexDirection: "row", alignItems: "center", gap: Space.two },
  text: { flex: 1, gap: Space.one },
  pill: {
    alignSelf: "flex-start",
    borderRadius: Radius.round,
    paddingHorizontal: Space.three,
    paddingVertical: Space.one,
  },
});

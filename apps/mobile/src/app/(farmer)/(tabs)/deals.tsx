import { useIsScreenFocused as useIsFocused } from "@/hooks/use-screen-focused";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OrderStatusCard } from "@/components/order-status-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { formatTimestampDate, isDeal, type FarmerDeal } from "@/lib/deals";
import {
  formatDateForIndia,
  formatPricePerKg,
  formatRupeeAmount,
} from "@/lib/farmbridge-api";
import { compareOrderStatuses, dealOrderStatus } from "@/lib/order-status";
import { loadState, POLL_INTERVAL_MS, queryKeys, quotesQuery } from "@/lib/queries";

function DealHistoryRow({ deal, showBorder }: { deal: FarmerDeal; showBorder: boolean }) {
  const theme = useTheme();
  const cancelled = deal.dealStatus === "cancelled";
  const lastPayment = deal.payments[0];
  const dateLabel = cancelled
    ? null
    : lastPayment
      ? formatDateForIndia(lastPayment.paidOn)
      : deal.collectedOn
        ? formatDateForIndia(deal.collectedOn)
        : deal.acceptedAt
          ? formatTimestampDate(deal.acceptedAt)
          : null;
  const kg = deal.acceptedWeightKg ?? deal.collectedWeightKg ?? deal.dealQuantityKg ?? deal.quantityKg;
  const pricePerKg = deal.dealOfferedPricePerKg ?? deal.offeredPricePerKg;
  const line = `${formatPricePerKg(kg)} kg × ₹${formatPricePerKg(pricePerKg)}/kg`;
  const statusText = cancelled
    ? "Deal cancelled"
    : deal.paymentStatus === "paid"
      ? "Paid in full"
      : "Completed";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${cancelled ? "Cancelled deal" : "Completed deal"}. ${line}.${!cancelled ? ` Paid ${formatRupeeAmount(deal.paidAmount)}.` : ""}`}
      accessibilityHint="Opens the details of this deal"
      onPress={() => router.push({ pathname: "/deal/[dealId]", params: { dealId: deal.dealId } })}
      style={({ pressed }) => [
        styles.historyRow,
        showBorder && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.historyMain}>
        <View style={styles.historyTop}>
          <ThemedText type="smallBold">{line}</ThemedText>
          <ThemedText
            type="smallBold"
            style={{ color: cancelled ? theme.danger : theme.accent }}
          >
            {cancelled ? "Cancelled" : formatRupeeAmount(deal.paidAmount)}
          </ThemedText>
        </View>
        <View style={styles.historyBottom}>
          <ThemedText type="small" themeColor="textSecondary">
            {statusText}
            {dateLabel ? ` · ${dateLabel}` : ""}
          </ThemedText>
        </View>
      </View>
      <Icon name="chevronRight" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

export default function DealsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isFocused = useIsFocused();
  // Only for a refresh the farmer asked for (pull or button), not background refetches.
  const [refreshing, setRefreshing] = useState(false);

  // Deals arrive with the quotes they came from, so this shares Home's and My quotes' data.
  const quotesResult = useQuery({
    ...quotesQuery,
    refetchInterval: isFocused ? POLL_INTERVAL_MS : false,
  });
  useRefreshOnFocus(queryKeys.quotes);
  const { loading, error } = loadState(quotesResult, "Could not load your deals.");
  const deals = (quotesResult.data?.offers ?? []).filter(isDeal);

  const liveDealStatuses = deals
    .filter((deal) => deal.dealStatus === "open")
    .map(dealOrderStatus)
    .sort(compareOrderStatuses);
  const historyDeals = deals.filter((deal) => deal.dealStatus !== "open");

  async function refresh() {
    setRefreshing(true);
    try {
      await quotesResult.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Space.four, paddingBottom: insets.bottom + Space.seven },
        ]}
      >
        <View style={styles.intro}>
          <ThemedText type="title">My deals</ThemedText>
          <ThemedText themeColor="textSecondary">
            Quotes the buying team accepted. Tap one to see where it is.
          </ThemedText>
        </View>

        {loading ? (
          <ActivityIndicator color={theme.accent} />
        ) : error && !quotesResult.data ? (
          <Card style={styles.stateCard}>
            <ThemedText themeColor="textSecondary">{error}</ThemedText>
            <Button label="Try again" onPress={() => void refresh()} loading={refreshing} />
          </Card>
        ) : deals.length === 0 ? (
          <Card style={styles.stateCard}>
            <ThemedText type="figure">No deals yet</ThemedText>
            <ThemedText themeColor="textSecondary">
              When the buying team accepts your quote, you can follow the pickup here.
            </ThemedText>
            <Button label="View my quotes" variant="outline" onPress={() => router.push("/my-quotes")} />
          </Card>
        ) : (
          <>
            {liveDealStatuses.length > 0 ? (
              <View style={styles.section}>
                <ThemedText type="label" themeColor="textSecondary">
                  {liveDealStatuses.length === 1 ? "LIVE DEAL" : "LIVE DEALS"}
                </ThemedText>
                {liveDealStatuses.map((status) => (
                  <OrderStatusCard key={status.key} status={status} />
                ))}
              </View>
            ) : null}

            {historyDeals.length > 0 ? (
              <View style={styles.section}>
                <ThemedText type="label" themeColor="textSecondary">
                  DEAL HISTORY
                </ThemedText>
                <Card style={styles.historyCard}>
                  {historyDeals.map((deal, index) => (
                    <DealHistoryRow
                      key={deal.dealId}
                      deal={deal}
                      showBorder={index < historyDeals.length - 1}
                    />
                  ))}
                </Card>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, gap: Space.section, paddingHorizontal: Space.page },
  intro: { gap: Space.two },
  section: { gap: Space.three },
  stateCard: { gap: Space.three },
  historyCard: { padding: 0, overflow: "hidden" },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.three,
    paddingHorizontal: Space.five,
    paddingVertical: Space.four,
  },
  historyMain: { flex: 1, gap: Space.one },
  historyTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  historyBottom: {
    flexDirection: "row",
    alignItems: "center",
  },
  pressed: { opacity: 0.7 },
});

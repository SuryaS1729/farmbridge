import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DealStagePill } from "@/components/deal-card";
import { DealBankAccount } from "@/components/deal-bank-account";
import { DealPayments } from "@/components/deal-payments";
import { DealPickupAddress } from "@/components/deal-pickup-address";
import { DealTimeline } from "@/components/deal-timeline";
import { DetailRow } from "@/components/detail-row";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FORM_KEYBOARD_BOTTOM_OFFSET, FormKeyboardToolbar } from "@/components/ui/form-keyboard-toolbar";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { dealSteps, dealTotal, describeDeal, isDeal, type FarmerDeal } from "@/lib/deals";
import { formatDateForIndia, formatPricePerKg, formatQuantity } from "@/lib/farmbridge-api";
import { loadState, queryKeys, quotesQuery } from "@/lib/queries";

function DealStatus({ deal }: { deal: FarmerDeal }) {
  const summary = describeDeal(deal);
  const total = dealTotal(deal);
  const needsAddress = !deal.pickupLocation && deal.dealStatus === "open" && !deal.collectedOn;

  const progress = (
    <Card key="progress">
      <DealTimeline steps={dealSteps(deal)} />
    </Card>
  );
  const address = (
    <Card key="address">
      <DealPickupAddress deal={deal} />
    </Card>
  );

  return (
    <>
      <View style={styles.intro}>
        <DealStagePill summary={summary} />
        <ThemedText type="title">{summary.headline}</ThemedText>
        <ThemedText themeColor="textSecondary">{summary.message}</ThemedText>
      </View>

      {/* Keyed, so the address card keeps its "updated" note when it moves below the steps. */}
      {needsAddress ? [address, progress] : [progress, address]}

      <DealPayments deal={deal} />

      {deal.dealStatus === "cancelled" ? null : <DealBankAccount deal={deal} />}

      <Card style={styles.terms}>
        {total ? (
          <View>
            <ThemedText type="label" themeColor="textSecondary">{total.label}</ThemedText>
            <ThemedText type="price">{total.value}</ThemedText>
          </View>
        ) : null}
        <ThemedText type="label" themeColor="textSecondary">AGREED TERMS</ThemedText>
        <View>
          {deal.dealOfferedPricePerKg ? (
            <DetailRow label="Price" value={`₹${formatPricePerKg(deal.dealOfferedPricePerKg)} / kg`} />
          ) : null}
          {deal.dealQuantityQuintals && deal.dealQuantityKg ? (
            <DetailRow label="Quantity" value={formatQuantity(deal.dealQuantityQuintals, deal.dealQuantityKg)} />
          ) : null}
          {deal.collectedWeightQuintals && deal.collectedWeightKg ? (
            <DetailRow
              label="Collected weight"
              value={formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)}
            />
          ) : null}
          {deal.dealMoisturePercent ? (
            <DetailRow label="Moisture" value={`${formatPricePerKg(deal.dealMoisturePercent)}%`} />
          ) : null}
          {deal.dealBeanCountPer100g ? (
            <DetailRow label="Bean count" value={`${formatPricePerKg(deal.dealBeanCountPer100g)} per 100 g`} />
          ) : null}
          {deal.dealReadyOn ? <DetailRow label="Ready from" value={formatDateForIndia(deal.dealReadyOn)} /> : null}
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {deal.dealStatus === "cancelled"
            ? "These were the terms before the deal was cancelled."
            : deal.payableAmount
              ? "The total is the accepted weight times the agreed price."
              : deal.collectedOn
                ? "The estimate uses the weight from the scale. The final total uses the weight accepted after the buying team checks it."
                : "The agreed price won't change, even if the daily price does. The total depends on the weight at pickup."}
        </ThemedText>
      </Card>
    </>
  );
}

export default function DealScreen() {
  const { dealId } = useLocalSearchParams<{ dealId: string }>();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  // Only for a refresh the farmer asked for, not background refetches.
  const [refreshing, setRefreshing] = useState(false);

  const quotesResult = useQuery(quotesQuery);
  useRefreshOnFocus(queryKeys.quotes, queryKeys.addresses, queryKeys.bankAccounts);
  const { loading, error } = loadState(quotesResult, "Could not load this deal.");
  const deal = (quotesResult.data?.offers ?? []).filter(isDeal).find((item) => item.dealId === dealId);

  async function refresh() {
    setRefreshing(true);
    await quotesResult.refetch();
    setRefreshing(false);
  }

  return (
    <ThemedView style={styles.screen}>
      <KeyboardAwareScrollView
        bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.accent} />
        }
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Space.four, paddingBottom: insets.bottom + Space.seven },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          // Opened from Home, Deals or My quotes; with nothing behind it (a link), go to Deals.
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/deals"))}
          style={styles.backButton}
        >
          <ThemedText type="smallBold">← Back</ThemedText>
        </Pressable>

        {deal ? (
          // Keyed so a half-finished address change never carries over to another deal.
          <DealStatus key={deal.dealId} deal={deal} />
        ) : loading ? (
          <ActivityIndicator color={theme.accent} />
        ) : (
          <Card style={styles.terms}>
            <ThemedText themeColor="textSecondary">{error ?? "We could not find this deal."}</ThemedText>
            <Button label="Try again" variant="outline" onPress={() => void refresh()} loading={refreshing} />
          </Card>
        )}
      </KeyboardAwareScrollView>
      <FormKeyboardToolbar />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, gap: Space.section, paddingHorizontal: Space.page },
  backButton: { alignSelf: "flex-start", paddingVertical: Space.two, paddingRight: Space.four },
  intro: { gap: Space.two },
  terms: { gap: Space.three },
});

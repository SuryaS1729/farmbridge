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
import { dealSteps, dealTotal, describeDeal, formatTimestampDate, isDeal, type FarmerDeal } from "@/lib/deals";
import { formatDateForIndia, formatPricePerKg, formatQuantity } from "@/lib/farmbridge-api";
import { loadState, queryKeys, quotesQuery } from "@/lib/queries";

function DealStatus({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const summary = describeDeal(deal);
  const total = dealTotal(deal);
  const isOpen = deal.dealStatus === "open";
  const needsAddress = !deal.pickupLocation && isOpen && !deal.collectedOn;

  const logisticsCard = (
    <Card key="logistics" style={styles.sectionCard}>
      <DealPickupAddress deal={deal} />
      {deal.dealStatus !== "cancelled" ? (
        <>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <DealBankAccount deal={deal} />
        </>
      ) : null}
    </Card>
  );

  return (
    <>
      {/* 1. Hero summary: status + money up front */}
      <Card style={styles.heroCard}>
        <DealStagePill summary={summary} />
        {total ? (
          <View style={styles.heroAmount}>
            <ThemedText type="price">{total.value}</ThemedText>
            <ThemedText type="label" themeColor="textSecondary">
              {total.label}
            </ThemedText>
          </View>
        ) : null}
        <View style={styles.heroCopy}>
          <ThemedText type="subtitle">{summary.headline}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {summary.message}
          </ThemedText>
        </View>
      </Card>

      {/* 2. If action is needed on pickup address, surface logistics immediately */}
      {needsAddress ? logisticsCard : null}

      {/* 3. Payment breakdown & transfer receipts (once inspected) */}
      <DealPayments deal={deal} />

      {/* 4. Progress timeline (only while the deal is active) */}
      {isOpen ? (
        <Card style={styles.sectionCard}>
          <ThemedText type="label" themeColor="textSecondary">PROGRESS</ThemedText>
          <DealTimeline steps={dealSteps(deal)} />
        </Card>
      ) : null}

      {/* 5. Pickup & payout account (combined compact card) */}
      {!needsAddress ? logisticsCard : null}

      {/* 6. Compact deal record */}
      <Card style={styles.sectionCard}>
        <ThemedText type="label" themeColor="textSecondary">DEAL DETAILS</ThemedText>
        <View>
          {deal.dealOfferedPricePerKg ? (
            <DetailRow label="Agreed price" value={`₹${formatPricePerKg(deal.dealOfferedPricePerKg)} / kg`} />
          ) : null}
          {deal.dealQuantityQuintals && deal.dealQuantityKg ? (
            <DetailRow label="Quoted weight" value={formatQuantity(deal.dealQuantityQuintals, deal.dealQuantityKg)} />
          ) : null}
          {deal.collectedWeightQuintals && deal.collectedWeightKg ? (
            <DetailRow
              label="Collected weight"
              value={formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)}
            />
          ) : null}
          {deal.acceptedWeightQuintals && deal.acceptedWeightKg ? (
            <DetailRow
              label="Accepted weight"
              value={formatQuantity(deal.acceptedWeightQuintals, deal.acceptedWeightKg)}
            />
          ) : null}
          {deal.dealMoisturePercent ? (
            <DetailRow label="Moisture" value={`${formatPricePerKg(deal.dealMoisturePercent)}%`} />
          ) : null}
          {deal.dealBeanCountPer100g ? (
            <DetailRow label="Bean count" value={`${formatPricePerKg(deal.dealBeanCountPer100g)} / 100 g`} />
          ) : null}
          {deal.dealReadyOn ? <DetailRow label="Ready from" value={formatDateForIndia(deal.dealReadyOn)} /> : null}
          {deal.acceptedAt ? <DetailRow label="Accepted on" value={formatTimestampDate(deal.acceptedAt)} /> : null}
        </View>
      </Card>
    </>
  );
}

export default function DealScreen() {
  const { dealId } = useLocalSearchParams<{ dealId: string }>();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  // Only for a refresh the farmer asked for (pull or button), not background refetches.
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
          hitSlop={10}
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
          <Card style={styles.sectionCard}>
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
  content: { flexGrow: 1, gap: Space.four, paddingHorizontal: Space.page },
  backButton: { alignSelf: "flex-start", paddingVertical: Space.two, paddingRight: Space.four },
  heroCard: { gap: Space.three },
  heroAmount: { gap: Space.half },
  heroCopy: { gap: Space.one },
  sectionCard: { gap: Space.three },
  divider: { height: StyleSheet.hairlineWidth },
});

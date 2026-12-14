import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DealStagePill } from "@/components/deal-card";
import { DealBankAccount } from "@/components/deal-bank-account";
import { DealDriver } from "@/components/deal-driver";
import { DealPayments } from "@/components/deal-payments";
import { DealPickupAddress } from "@/components/deal-pickup-address";
import { DealTimeline } from "@/components/deal-timeline";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { dealSteps, dealTotal, describeDeal, formatTimestampDate, isDeal, type FarmerDeal } from "@/lib/deals";
import { formatDateForIndia, formatPricePerKg } from "@/lib/farmbridge-api";
import { loadState, queryKeys, quotesQuery } from "@/lib/queries";

function SpecCell({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[
        styles.specCell,
        { backgroundColor: theme.backgroundSubtle, borderColor: theme.border },
      ]}
    >
      <ThemedText style={styles.specLabel} themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={styles.specValue}>{value}</ThemedText>
    </View>
  );
}

function CompactRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[
        styles.compactRow,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
      ]}
    >
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={styles.compactValue}>{value}</ThemedText>
    </View>
  );
}

function formatCompactWeight(quintals: string, kg: string) {
  return `${quintals} qtl (${formatPricePerKg(kg)} kg)`;
}

function DealStatus({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const summary = describeDeal(deal);
  const total = dealTotal(deal);
  const isOpen = deal.dealStatus === "open";
  const isCancelled = deal.dealStatus === "cancelled";
  const needsAddress = !deal.pickupLocation && isOpen && !deal.collectedOn;
  const needsBankAccount =
    isOpen && Number(deal.paidAmount) <= 0 && (!deal.bankAccount || deal.bankAccount.removed);
  const elevateLogistics = needsAddress || needsBankAccount;

  const activeWeightKg =
    deal.acceptedWeightKg ?? deal.collectedWeightKg ?? deal.dealQuantityKg ?? deal.quantityKg;
  const activeWeightQuintals =
    deal.acceptedWeightQuintals ??
    deal.collectedWeightQuintals ??
    deal.dealQuantityQuintals ??
    deal.quantityQuintals;
  const pricePerKg = deal.dealOfferedPricePerKg ?? deal.offeredPricePerKg;
  const weightBasis = deal.acceptedWeightKg
    ? "Accepted"
    : deal.collectedWeightKg
      ? "Collected"
      : "Quoted";
  const mathLine = `${formatPricePerKg(activeWeightKg)} kg × ₹${formatPricePerKg(pricePerKg)}/kg`;

  const weightRows: { label: string; value: string }[] = [];
  if (deal.dealQuantityQuintals && deal.dealQuantityKg) {
    weightRows.push({
      label: "Quoted weight",
      value: formatCompactWeight(deal.dealQuantityQuintals, deal.dealQuantityKg),
    });
  }
  if (deal.collectedWeightQuintals && deal.collectedWeightKg) {
    weightRows.push({
      label: "Collected weight",
      value: formatCompactWeight(deal.collectedWeightQuintals, deal.collectedWeightKg),
    });
  }
  if (deal.acceptedWeightQuintals && deal.acceptedWeightKg) {
    weightRows.push({
      label: "Accepted weight",
      value: formatCompactWeight(deal.acceptedWeightQuintals, deal.acceptedWeightKg),
    });
  }
  if (deal.dealReadyOn) {
    weightRows.push({ label: "Ready from", value: formatDateForIndia(deal.dealReadyOn) });
  }
  if (deal.acceptedAt) {
    weightRows.push({ label: "Accepted on", value: formatTimestampDate(deal.acceptedAt) });
  }

  const logisticsSection = (
    <View key="logistics" style={styles.section}>
      <ThemedText style={styles.sectionHeading} themeColor="textSecondary">
        {elevateLogistics ? "ACTION NEEDED" : "PICKUP & PAYOUT"}
      </ThemedText>
      <Card style={styles.sectionCard}>
        {isOpen && !deal.collectedOn && deal.dispatch ? (
          <>
            <DealDriver deal={deal} />
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
          </>
        ) : null}
        <DealPickupAddress deal={deal} />
        {!isCancelled ? (
          <>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <DealBankAccount deal={deal} />
          </>
        ) : null}
      </Card>
    </View>
  );

  return (
    <>
      {/* 1. Hero summary: stage, total, batch math, and current message */}
      <Card
        style={[
          styles.heroCard,
          !isCancelled && { backgroundColor: theme.accentCard, borderColor: "transparent" },
        ]}
      >
        <View style={styles.heroTop}>
          <DealStagePill summary={summary} />
        </View>

        {total ? (
          <View style={styles.heroAmount}>
            <ThemedText style={styles.heroAmountLabel} themeColor="textSecondary">
              {total.label}
            </ThemedText>
            <ThemedText type="price" style={styles.tabular}>
              {total.value}
            </ThemedText>
            <ThemedText style={styles.heroMath} themeColor="textSecondary">
              {mathLine}
            </ThemedText>
          </View>
        ) : null}

        <View style={[styles.heroStatus, { borderTopColor: theme.border }]}>
          <ThemedText type="smallBold">{summary.headline}</ThemedText>
          {summary.message ? (
            <ThemedText type="small" themeColor="textSecondary">
              {summary.message}
            </ThemedText>
          ) : null}
        </View>
      </Card>

      {/* 2. Surface pickup/payout immediately if farmer action is required */}
      {elevateLogistics ? logisticsSection : null}

      {/* 3. Payment breakdown & transfer receipts (once inspected) */}
      <DealPayments deal={deal} />

      {/* 4. Progress timeline while the deal is active */}
      {isOpen ? (
        <View style={styles.section}>
          <ThemedText style={styles.sectionHeading} themeColor="textSecondary">
            PROGRESS
          </ThemedText>
          <Card style={styles.sectionCard}>
            <DealTimeline steps={dealSteps(deal)} />
          </Card>
        </View>
      ) : null}

      {/* 5. Pickup & payout account */}
      {!elevateLogistics ? logisticsSection : null}

      {/* 6. Cocoa batch specs & weight record */}
      <View style={styles.section}>
        <ThemedText style={styles.sectionHeading} themeColor="textSecondary">
          COCOA &amp; TERMS
        </ThemedText>
        <Card style={styles.sectionCard}>
          <View style={styles.specGrid}>
            <SpecCell label="AGREED PRICE" value={`₹${formatPricePerKg(pricePerKg)}/kg`} />
            <SpecCell
              label={`${weightBasis.toUpperCase()} WEIGHT`}
              value={`${activeWeightQuintals} qtl`}
            />
            {deal.dealMoisturePercent ? (
              <SpecCell label="MOISTURE" value={`${formatPricePerKg(deal.dealMoisturePercent)}%`} />
            ) : null}
            {deal.dealBeanCountPer100g ? (
              <SpecCell
                label="BEAN COUNT"
                value={`${formatPricePerKg(deal.dealBeanCountPer100g)}/100g`}
              />
            ) : null}
          </View>

          {weightRows.length > 0 ? (
            <View>
              {weightRows.map((row, index) => (
                <CompactRow
                  key={row.label}
                  label={row.label}
                  value={row.value}
                  last={index === weightRows.length - 1}
                />
              ))}
            </View>
          ) : null}
        </Card>
      </View>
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
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={10}
              // Opened from Home, Deals or My quotes; with nothing behind it (a link), go to Deals.
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/deals"))}
              style={({ pressed }) => [styles.iconButton, styles.backButton, pressed && styles.pressed]}
            >
              <Icon name="arrowBack" size={22} color={theme.text} />
            </Pressable>
            <ThemedText type="subtitle">Deal details</ThemedText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh deal"
            hitSlop={10}
            onPress={() => void refresh()}
            disabled={refreshing}
            style={({ pressed }) => [styles.iconButton, styles.refreshButton, pressed && styles.pressed]}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={theme.accent} />
            ) : (
              <Icon name="refresh" size={20} color={theme.textSecondary} />
            )}
          </Pressable>
        </View>

        {deal ? (
          // Keyed so a half-finished address change never carries over to another deal.
          <DealStatus key={deal.dealId} deal={deal} />
        ) : loading || quotesResult.isFetching ? (
          <View style={styles.state}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : (
          <Card style={styles.sectionCard}>
            <ThemedText themeColor="textSecondary">{error ?? "We could not find this deal."}</ThemedText>
            <Button label="Try again" variant="outline" onPress={() => void refresh()} loading={refreshing} />
          </Card>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, gap: Space.five, paddingHorizontal: Space.page },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.three,
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  backButton: { marginLeft: -Space.two },
  refreshButton: { marginRight: -Space.two },
  pressed: { opacity: 0.7 },
  heroCard: { gap: Space.four },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  heroDate: {
    fontFamily: Fonts?.mono,
    fontSize: 11,
    lineHeight: 15,
  },
  heroAmount: { gap: 2 },
  heroAmountLabel: {
    fontFamily: Fonts?.mono,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.8,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  heroMath: {
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ["tabular-nums"],
  },
  heroStatus: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Space.three,
    gap: Space.half,
  },
  tabular: { fontVariant: ["tabular-nums"] },
  section: { gap: Space.two },
  sectionHeading: {
    fontFamily: Fonts?.mono,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    fontWeight: "600",
    textTransform: "uppercase",
    paddingHorizontal: Space.one,
  },
  sectionCard: { gap: Space.three },
  divider: { height: StyleSheet.hairlineWidth },
  specGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Space.two,
  },
  specCell: {
    width: "48%",
    flexGrow: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Space.three,
    paddingVertical: Space.two + 2,
    gap: 2,
  },
  specLabel: {
    fontFamily: Fonts?.mono,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.6,
    fontWeight: "600",
  },
  specValue: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  compactRow: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.three,
    paddingVertical: Space.one,
  },
  compactValue: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    textAlign: "right",
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
  },
  state: {
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
  },
});

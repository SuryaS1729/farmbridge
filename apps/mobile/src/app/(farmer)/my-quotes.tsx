import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DetailRow } from "@/components/detail-row";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Radius, Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { formatTimestampDate, isDeal } from "@/lib/deals";
import {
  formatDateForIndia,
  formatPricePerKg,
  formatQuantity,
  isOpenQuote,
  type FarmerOffer,
} from "@/lib/farmbridge-api";
import { loadState, queryKeys, quotesQuery } from "@/lib/queries";

function statusLabel(status: FarmerOffer["status"]) {
  switch (status) {
    case "pending": return "Pending review";
    case "invalid_needs_revision": return "Needs price revision";
    case "accepted": return "Accepted";
    case "rejected": return "Rejected";
    case "withdrawn": return "Withdrawn";
    case "expired": return "Expired";
  }
}

export default function MyQuotesScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  // Only for a refresh the farmer asked for (pull or button), not background refetches.
  const [refreshing, setRefreshing] = useState(false);

  // Opening the screen shows cached quotes instantly and refreshes them in the background.
  const quotesResult = useQuery(quotesQuery);
  useRefreshOnFocus(queryKeys.quotes);
  const quotes = quotesResult.data?.offers ?? [];
  const { loading, error } = loadState(quotesResult);

  async function refresh() {
    setRefreshing(true);
    await quotesResult.refetch();
    setRefreshing(false);
  }

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.accent} />
        }
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + Space.four,
            paddingBottom: insets.bottom + Space.seven,
          },
        ]}
      >
        <View style={styles.topline}>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <ThemedText type="smallBold">← Back</ThemedText>
          </Pressable>
          <ThemedText type="label" themeColor="textSecondary">FARMER ACCOUNT</ThemedText>
        </View>

        <View style={styles.intro}>
          <ThemedText type="title">My cocoa quotes</ThemedText>
          <ThemedText themeColor="textSecondary">
            Follow each quote from review through to its decision.
          </ThemedText>
        </View>

        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator color={theme.accent} />
            <ThemedText themeColor="textSecondary">Loading your quotes…</ThemedText>
          </View>
        ) : error && !quotesResult.data ? (
          <Card style={styles.stateCard}>
            <ThemedText type="subtitle">Could not load quotes</ThemedText>
            <ThemedText themeColor="textSecondary">{error}</ThemedText>
            <Button label="Try again" onPress={() => void refresh()} loading={refreshing} />
          </Card>
        ) : quotes.length === 0 ? (
          <Card style={styles.stateCard}>
            <ThemedText type="subtitle">No quotes yet</ThemedText>
            <ThemedText themeColor="textSecondary">
              When you submit a cocoa quote, you can follow its status here.
            </ThemedText>
            <Button label="Make a cocoa offer" onPress={() => router.push("./quote")} />
          </Card>
        ) : (
          <>
            <View style={styles.listHeading}>
              <ThemedText type="label" themeColor="textSecondary">LATEST QUOTES</ThemedText>
              <Pressable accessibilityRole="button" onPress={() => void refresh()} disabled={refreshing}>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  {refreshing ? "Refreshing…" : "Refresh"}
                </ThemedText>
              </Pressable>
            </View>
            {quotes.map((quote) => {
              const statusColor = quote.status === "accepted"
                ? theme.accentText
                : quote.status === "rejected"
                  ? theme.danger
                  : theme.textSecondary;
              const statusBackground = quote.status === "accepted"
                ? theme.accent
                : quote.status === "rejected"
                  ? theme.dangerSoft
                  : theme.backgroundSelected;

              return (
                <Card key={quote.id} style={styles.quoteCard}>
                  <View style={styles.cardHeading}>
                    <View style={[styles.statusPill, { backgroundColor: statusBackground }]}>
                      <ThemedText type="label" style={{ color: statusColor }}>
                        {statusLabel(quote.status)}
                      </ThemedText>
                    </View>
                    <ThemedText type="small" themeColor="textSecondary">
                      Submitted {formatTimestampDate(quote.submittedAt)}
                    </ThemedText>
                  </View>

                  <View style={styles.details}>
                    <DetailRow label="Offer price" value={`₹${formatPricePerKg(quote.offeredPricePerKg)} / kg`} />
                    <DetailRow label="Quantity" value={formatQuantity(quote.quantityQuintals, quote.quantityKg)} />
                    <DetailRow label="Moisture" value={`${formatPricePerKg(quote.moisturePercent)}%`} />
                    <DetailRow label="Bean count" value={`${formatPricePerKg(quote.beanCountPer100g)} per 100 g`} />
                    <DetailRow label="Ready for pickup" value={formatDateForIndia(quote.readyOn)} />
                    {quote.offerPickupLocation ? (
                      <DetailRow label="Pickup address" value={quote.offerPickupLocation} />
                    ) : null}
                  </View>

                  {quote.status === "pending" ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      The buying team is reviewing your quote. You can change it until they decide. It expires at the end of today.
                    </ThemedText>
                  ) : null}
                  {quote.status === "invalid_needs_revision" ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      Today&apos;s price went up above your offer. Raise your offer price so the buying team can accept it. It expires at the end of today.
                    </ThemedText>
                  ) : null}
                  {isOpenQuote(quote) ? (
                    <Button
                      label={quote.status === "invalid_needs_revision" ? "Revise my price  →" : "Change my quote"}
                      variant={quote.status === "invalid_needs_revision" ? undefined : "outline"}
                      onPress={() => router.push(`./quote?offerId=${quote.id}`)}
                    />
                  ) : null}
                  {quote.status === "rejected" && quote.rejectionReason ? (
                    <View style={[styles.reason, { borderColor: theme.border }]}>
                      <ThemedText type="label" themeColor="textSecondary">REASON FROM THE BUYING TEAM</ThemedText>
                      <ThemedText>{quote.rejectionReason}</ThemedText>
                    </View>
                  ) : null}

                  {isDeal(quote) ? (
                    <Button
                      label="View deal  →"
                      onPress={() => router.push({ pathname: "/deal/[dealId]", params: { dealId: quote.dealId } })}
                    />
                  ) : null}
                </Card>
              );
            })}
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: Space.section,
    paddingHorizontal: Space.page,
  },
  topline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: { paddingVertical: Space.two, paddingRight: Space.four },
  intro: { gap: Space.two },
  listHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  quoteCard: { gap: Space.three },
  cardHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  statusPill: {
    alignSelf: "flex-start",
    borderRadius: Radius.round,
    paddingHorizontal: Space.three,
    paddingVertical: Space.one,
  },
  details: { gap: Space.two },
  reason: { gap: Space.two, borderLeftWidth: 3, paddingLeft: Space.three },
  state: { flex: 1, minHeight: 180, alignItems: "center", justifyContent: "center", gap: Space.three },
  stateCard: { gap: Space.three },
});

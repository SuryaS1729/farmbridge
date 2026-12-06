import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OrderStatusCard } from "@/components/order-status-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { isDeal } from "@/lib/deals";
import { dealOrderStatus } from "@/lib/order-status";
import { loadState, queryKeys, quotesQuery } from "@/lib/queries";

export default function DealsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  // Only for a refresh the farmer asked for, not background refetches.
  const [refreshing, setRefreshing] = useState(false);

  // Deals arrive with the quotes they came from, so this shares Home's and My quotes' data.
  const quotesResult = useQuery(quotesQuery);
  useRefreshOnFocus(queryKeys.quotes);
  const { loading, error } = loadState(quotesResult, "Could not load your deals.");
  const deals = (quotesResult.data?.offers ?? []).filter(isDeal);
  const cancelled = deals.filter((deal) => deal.dealStatus === "cancelled");
  const collected = deals.filter((deal) => deal.dealStatus !== "cancelled" && deal.collectedOn);
  const inProgress = deals.filter((deal) => deal.dealStatus !== "cancelled" && !deal.collectedOn);
  const sections = [
    { title: "IN PROGRESS", deals: inProgress },
    { title: "COLLECTED", deals: collected },
    { title: "CANCELLED", deals: cancelled },
  ].filter((section) => section.deals.length > 0);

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
        ) : sections.length === 0 ? (
          <Card style={styles.stateCard}>
            <ThemedText type="figure">No deals yet</ThemedText>
            <ThemedText themeColor="textSecondary">
              When the buying team accepts your quote, you can follow the pickup here.
            </ThemedText>
            <Button label="View my quotes" variant="outline" onPress={() => router.push("/my-quotes")} />
          </Card>
        ) : (
          sections.map((section) => (
            <View key={section.title} style={styles.section}>
              <ThemedText type="label" themeColor="textSecondary">{section.title}</ThemedText>
              {section.deals.map((deal) => (
                <OrderStatusCard key={deal.dealId} status={dealOrderStatus(deal)} />
              ))}
            </View>
          ))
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
});

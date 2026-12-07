import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LivePriceCard, type PriceUnit } from "@/components/live-price-card";
import { OrderCarousel, OrderStatusCard } from "@/components/order-status-card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { findOpenQuote } from "@/lib/farmbridge-api";
import { findOrderStatuses } from "@/lib/order-status";
import { profileQuery, queryKeys, quotesQuery, todayPriceQuery } from "@/lib/queries";

export default function FarmerHomeScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const [priceUnit, setPriceUnit] = useState<PriceUnit>("kg");

  // Returning to the app refetches via the global focusManager; returning to this
  // tab from another screen refetches here. Both only fire once the price is 30s old.
  const priceQuery = useQuery(todayPriceQuery);
  // Quotes too: an open quote replaces "Make a cocoa offer", since only one is allowed at a time.
  const quotesResult = useQuery(quotesQuery);
  useRefreshOnFocus(queryKeys.todayPrice, queryKeys.quotes);
  const price = priceQuery.data?.price ?? null;
  const openQuote = findOpenQuote(quotesResult.data?.offers);
  // The open quote and active deals, each with its stage; the most urgent comes first.
  const orders = findOrderStatuses(quotesResult.data?.offers);

  // Already cached by the onboarding check in _layout, so this costs no extra request.
  const profile = useQuery(profileQuery);
  const firstName = profile.data?.profile?.aadhaarName?.trim().split(/\s+/)[0];
  const loadingPrice = priceQuery.isPending;
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([priceQuery.refetch(), quotesResult.refetch(), profile.refetch()]);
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
            onRefresh={() => void onRefresh()}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + Space.four,
            paddingBottom: insets.bottom + Space.seven,
          },
        ]}
      >
        <View style={styles.brandBar}>
          <ThemedText type="smallBold" style={styles.wordmark}>
            FARMBRIDGE
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            hitSlop={8}
            onPress={() => router.push("../profile")}
            style={({ pressed }) => [
              styles.profileButton,
              { backgroundColor: theme.accent },
              pressed && styles.pressed,
            ]}
          >
            <Icon name="person" size={22} color={theme.accentText} />
          </Pressable>
        </View>

        <View style={styles.intro}>
          <ThemedText type="title">
            {firstName ? `Welcome, ${firstName}` : "Welcome"}
          </ThemedText>
        </View>

        <LivePriceCard query={priceQuery} unit={priceUnit} onUnitChange={setPriceUnit}>
          {/* No price yet: nothing to offer against, so leave the card bare rather than show a dead button. */}
          {openQuote || (!loadingPrice && !price) ? null : (
            <Button
              label="Make a cocoa offer  →"
              // Opens the form in the unit the farmer is viewing the price in.
              onPress={() => router.push(`../quote?unit=${priceUnit}`)}
              disabled={!price}
            />
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("../my-quotes")}
            hitSlop={8}
            style={({ pressed }) => [styles.quotesLink, pressed && styles.pressed]}
          >
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              View my quotes
            </ThemedText>
            <Icon name="chevronRight" size={18} color={theme.accent} />
          </Pressable>
        </LivePriceCard>

        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: "/price-history", params: { unit: priceUnit } })}
          hitSlop={8}
          style={({ pressed }) => [styles.historyLink, pressed && styles.pressed]}
        >
          <ThemedText type="smallBold" style={[styles.historyLinkText, { color: theme.accent }]}>
            Price history
          </ThemedText>
        </Pressable>

        {orders.length === 1 ? (
          <OrderStatusCard status={orders[0]} actionDisabled={!price || loadingPrice} />
        ) : orders.length > 1 ? (
          <OrderCarousel orders={orders} actionDisabled={!price || loadingPrice} />
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    gap: Space.section,
    paddingHorizontal: Space.page,
  },
  brandBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  profileButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  pressed: {
    opacity: 0.7,
  },
  wordmark: {
    letterSpacing: 2,
  },
  intro: {
    gap: Space.two,
  },
  historyLink: {
    alignSelf: "flex-start",
    // Sits close under the price card it belongs to, against the page's section gap.
    marginTop: -Space.three,
  },
  historyLinkText: {
    textDecorationLine: "underline",
  },
  quotesLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Space.one,
    paddingVertical: Space.one,
  },
});

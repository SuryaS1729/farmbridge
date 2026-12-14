import { useQuery } from "@tanstack/react-query";
import { Circle, LinearGradient, Line as SkiaLine, vec } from "@shopify/react-native-skia";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useAnimatedReaction, useDerivedValue, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Area, CartesianChart, Line, useChartPressState } from "victory-native";
import { scheduleOnRN } from "react-native-worklets";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { Icon } from "@/components/ui/icon";
import { useTheme } from "@/hooks/use-theme";
import { formatDateForIndia, type PriceHistoryRange } from "@/lib/farmbridge-api";
import { loadState, priceHistoryQuery, queryKeys } from "@/lib/queries";

const RANGE_OPTIONS = [
  { value: "week", label: "Week", accessibilityLabel: "Show the last week" },
  { value: "month", label: "Month", accessibilityLabel: "Show the last month" },
  { value: "year", label: "Year", accessibilityLabel: "Show the last year" },
] as const;

const RANGE_WORD: Record<PriceHistoryRange, string> = {
  week: "this week",
  month: "this month",
  year: "this year",
};

const CHART_HEIGHT = 220;
const DAY_MS = 86_400_000;

type Point = { day: number; price: number; date: string };

const kgFormatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quintalFormatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 });

function formatPrice(value: number, unit: "kg" | "quintal") {
  return `₹${(unit === "kg" ? kgFormatter : quintalFormatter).format(value)}`;
}

export default function PriceHistoryScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const params = useLocalSearchParams<{ unit?: string }>();
  const [unit, setUnit] = useState<"kg" | "quintal">(params.unit === "quintal" ? "quintal" : "kg");
  const [range, setRange] = useState<PriceHistoryRange>("month");
  const [refreshing, setRefreshing] = useState(false);

  const query = useQuery(priceHistoryQuery(range));
  useRefreshOnFocus(queryKeys.priceHistory(range));
  const { loading, error } = loadState(query, "Could not load the price history.");

  async function refresh() {
    setRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  // One point per published day, spaced by date so gaps (days with no price) show as gaps in time.
  const data = useMemo<Point[]>(
    () =>
      (query.data?.points ?? []).map((point) => ({
        day: Date.parse(`${point.businessDate}T00:00:00Z`) / DAY_MS,
        price: Number(point.basePricePerKg) * (unit === "quintal" ? 100 : 1),
        date: point.businessDate,
      })),
    [query.data, unit],
  );

  const { state, isActive } = useChartPressState({ x: 0, y: { price: 0 } });
  // The point under the farmer's finger, mirrored to React so the readout can show it.
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);
  useEffect(() => {
    setPressedIndex(null);
  }, [range]);
  useAnimatedReaction(
    () => (state.isActive.value ? state.matchedIndex.value : -1),
    (index, previous) => {
      if (index !== previous) scheduleOnRN(setPressedIndex, index >= 0 ? index : null);
    },
  );

  // The guide line runs the full height of the plot, so keep its bounds where worklets can read them.
  const plotTop = useSharedValue(0);
  const plotBottom = useSharedValue(CHART_HEIGHT);
  const guideTop = useDerivedValue(() => vec(state.x.position.value, plotTop.value));
  const guideBottom = useDerivedValue(() => vec(state.x.position.value, plotBottom.value));

  const first = data[0];
  const last = data[data.length - 1];
  const shown = (isActive && pressedIndex !== null ? data[pressedIndex] : null) ?? last;
  const { high, low, change } = useMemo(() => {
    if (data.length === 0) return { high: null, low: null, change: null };
    let max = data[0].price;
    let min = data[0].price;
    for (let i = 1; i < data.length; i++) {
      if (data[i].price > max) max = data[i].price;
      if (data[i].price < min) min = data[i].price;
    }
    const start = data[0];
    const end = data[data.length - 1];
    const delta =
      data.length > 1 && start.price > 0
        ? { amount: end.price - start.price, percent: ((end.price - start.price) / start.price) * 100 }
        : null;
    return { high: max, low: min, change: delta };
  }, [data]);
  const flatThreshold = unit === "kg" ? 0.005 : 0.5;
  const isFlat = !change || Math.abs(change.amount) < flatThreshold;
  const changeColor = isFlat
    ? theme.textSecondary
    : change.amount > 0
      ? theme.accent
      : theme.danger;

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
        // Dragging across the chart should move the guide, not scroll the page.
        scrollEnabled={!isActive}
      >
        <View style={styles.topline}>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(farmer)/(tabs)"))}
            style={styles.backButton}
          >
            <Icon name="arrowBack" size={22} color={theme.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Switch price unit, currently per ${unit}`}
            hitSlop={10}
            onPress={() => setUnit((current) => (current === "kg" ? "quintal" : "kg"))}
          >
            <ThemedText type="label" style={{ color: theme.accent }}>
              PER {unit.toUpperCase()} ⇄
            </ThemedText>
          </Pressable>
        </View>

        <ThemedText type="title">Cocoa price history</ThemedText>

        <SegmentedToggle
          accessibilityLabel="Price history range"
          options={RANGE_OPTIONS}
          value={range}
          onChange={setRange}
        />

        <Card style={styles.chartCard}>
          {loading ? (
            <View style={styles.state}>
              <ActivityIndicator color={theme.accent} />
            </View>
          ) : error && !query.data ? (
            <View style={styles.stateBox}>
              <ThemedText themeColor="textSecondary">{error}</ThemedText>
              <Button
                label="Try again"
                variant="outline"
                onPress={() => void query.refetch()}
                loading={query.isFetching}
              />
            </View>
          ) : data.length === 1 ? (
            <View style={styles.stateBox}>
              <ThemedText type="label" themeColor="textSecondary">
                {formatDateForIndia(data[0].date)}
              </ThemedText>
              <ThemedText type="price">
                {formatPrice(data[0].price, unit)}
                <ThemedText type="figure" themeColor="textSecondary">
                  /{unit}
                </ThemedText>
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Only one price has been published {RANGE_WORD[range]} so far. A chart appears once two days are published.
              </ThemedText>
            </View>
          ) : data.length < 2 ? (
            <View style={styles.state}>
              <ThemedText themeColor="textSecondary" style={styles.center}>
                Not enough prices yet to show a chart for {RANGE_WORD[range]}.
              </ThemedText>
            </View>
          ) : (
            <>
              <View style={styles.readout}>
                <ThemedText type="label" themeColor="textSecondary">
                  {isActive && shown ? formatDateForIndia(shown.date) : "LATEST PRICE"}
                </ThemedText>
                <ThemedText type="price">
                  {shown ? formatPrice(shown.price, unit) : ""}
                  <ThemedText type="figure" themeColor="textSecondary">
                    /{unit}
                  </ThemedText>
                </ThemedText>
                {change && !isActive ? (
                  <ThemedText type="smallBold" style={{ color: changeColor }}>
                    {isFlat
                      ? `No change ${RANGE_WORD[range]}`
                      : `${change.amount > 0 ? "▲" : "▼"} ${formatPrice(Math.abs(change.amount), unit)} (${Math.abs(change.percent).toFixed(1)}%) ${RANGE_WORD[range]}`}
                  </ThemedText>
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    {isActive ? "Slide to see other days" : " "}
                  </ThemedText>
                )}
              </View>

              <View style={styles.chart}>
                <CartesianChart
                  data={data}
                  xKey="day"
                  yKeys={["price"]}
                  chartPressState={state}
                  domainPadding={{ top: 16, bottom: 16 }}
                  onChartBoundsChange={(bounds) => {
                    plotTop.value = bounds.top;
                    plotBottom.value = bounds.bottom;
                  }}
                >
                  {({ points, chartBounds }) => (
                    <>
                      <Area
                        points={points.price}
                        y0={chartBounds.bottom}
                        curveType="monotoneX"
                        animate={{ type: "timing", duration: 300 }}
                      >
                        <LinearGradient
                          start={vec(0, chartBounds.top)}
                          end={vec(0, chartBounds.bottom)}
                          colors={[`${theme.accent}40`, `${theme.accent}00`]}
                        />
                      </Area>
                      <Line
                        points={points.price}
                        color={theme.accent}
                        strokeWidth={2.5}
                        curveType="monotoneX"
                        animate={{ type: "timing", duration: 300 }}
                      />
                      {isActive ? (
                        <>
                          <SkiaLine
                            p1={guideTop}
                            p2={guideBottom}
                            color={theme.textSecondary}
                            strokeWidth={1}
                          />
                          <Circle
                            cx={state.x.position}
                            cy={state.y.price.position}
                            r={6}
                            color={theme.accent}
                          />
                          <Circle
                            cx={state.x.position}
                            cy={state.y.price.position}
                            r={2.5}
                            color={theme.backgroundElement}
                          />
                        </>
                      ) : null}
                    </>
                  )}
                </CartesianChart>
              </View>

              <View style={styles.dates}>
                <ThemedText type="small" themeColor="textSecondary">
                  {first ? formatDateForIndia(first.date) : ""}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {last ? formatDateForIndia(last.date) : ""}
                </ThemedText>
              </View>
            </>
          )}
        </Card>

        {data.length >= 2 && high !== null && low !== null ? (
          <View style={styles.stats}>
            <Card style={styles.stat}>
              <ThemedText type="label" themeColor="textSecondary">HIGHEST</ThemedText>
              <ThemedText type="figure">{formatPrice(high, unit)}</ThemedText>
            </Card>
            <Card style={styles.stat}>
              <ThemedText type="label" themeColor="textSecondary">LOWEST</ThemedText>
              <ThemedText type="figure">{formatPrice(low, unit)}</ThemedText>
            </Card>
          </View>
        ) : null}

        <ThemedText type="small" themeColor="textSecondary">
          Press and hold the chart, then slide your finger to see the price on any day.
          Days with no published price are skipped.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    gap: Space.five,
    paddingHorizontal: Space.page,
  },
  topline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginLeft: -Space.two },
  chartCard: {
    gap: Space.four,
    padding: Space.four,
  },
  readout: {
    gap: Space.one,
  },
  chart: {
    height: CHART_HEIGHT,
  },
  dates: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  state: {
    height: CHART_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  stateBox: {
    gap: Space.three,
    paddingVertical: Space.five,
  },
  center: {
    textAlign: "center",
  },
  stats: {
    flexDirection: "row",
    gap: Space.three,
  },
  stat: {
    flex: 1,
    gap: Space.one,
  },
});

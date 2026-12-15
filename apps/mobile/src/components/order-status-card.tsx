import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

import { OrderStatusArt } from "@/components/order-status-art";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  ORDER_STEPS,
  type OrderAction,
  type OrderPickupHandoff,
  type OrderStatus,
} from "@/lib/order-status";

/** Four short bars with their names under them: done in moss, now in leaf green, later in grey. */
function OrderProgress({ step }: { step: number }) {
  const theme = useTheme();
  return (
    <View style={styles.progress}>
      {ORDER_STEPS.map((name, index) => {
        const n = index + 1;
        const done = n < step;
        const current = n === step;
        return (
          <View key={name} style={styles.progressStep}>
            <View
              style={[
                styles.bar,
                { backgroundColor: done ? theme.accent : current ? theme.progress : theme.border },
              ]}
            />
            <ThemedText
              type="label"
              themeColor={current ? "text" : "textSecondary"}
              style={[styles.stepLabel, current && styles.currentLabel]}
              numberOfLines={1}
              // Five names share a narrow card; shrink a little rather than cut a word off.
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {name}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

/** Compact pickup code & driver strip shown directly on the Home order card once a driver is dispatched. */
function PickupHandoffStrip({ handoff }: { handoff: OrderPickupHandoff }) {
  const theme = useTheme();

  if (handoff.verified) {
    return (
      <View
        style={[
          styles.handoffBox,
          { backgroundColor: theme.accentCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.handoffVerifiedRow}>
          <Icon name="check" size={16} color={theme.accent} />
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Pickup code verified with {handoff.driverName}
          </ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          Waiting for the buying team to confirm your collected weight.
        </ThemedText>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.handoffBox,
        { backgroundColor: theme.accentCard, borderColor: theme.border },
      ]}
    >
      {handoff.code ? (
        <View style={styles.handoffCodeRow}>
          <View style={styles.handoffCodeMeta}>
            <ThemedText type="label" themeColor="textSecondary">
              PICKUP CODE
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Share with {handoff.driverName} after weighing
            </ThemedText>
          </View>
          <View
            style={[
              styles.codeBadge,
              { backgroundColor: theme.background, borderColor: theme.border },
            ]}
          >
            <ThemedText
              accessibilityLabel={`Pickup code ${handoff.code.split("").join(" ")}`}
              style={[styles.codeDigits, { color: theme.text }]}
            >
              {handoff.code.split("").join(" ")}
            </ThemedText>
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.handoffDriverRow,
          handoff.code && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border, paddingTop: Space.two },
        ]}
      >
        <View style={styles.handoffDriverInfo}>
          <Icon name="truck" size={16} color={theme.accent} />
          <ThemedText type="smallBold" numberOfLines={1} style={styles.handoffDriverName}>
            {handoff.driverName}
            {handoff.vehicleNumber ? ` · ${handoff.vehicleNumber}` : ""}
          </ThemedText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call driver ${handoff.driverName}`}
          hitSlop={8}
          onPress={(event) => {
            event.stopPropagation();
            void Linking.openURL(`tel:${handoff.driverPhoneNumber}`);
          }}
          style={({ pressed }) => [
            styles.callChip,
            { backgroundColor: theme.background, borderColor: theme.accent },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="phone" size={14} color={theme.accent} />
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Call
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

function runAction(action: OrderAction) {
  if (action.kind === "edit_quote") router.push(`../quote?offerId=${action.offerId}`);
  else if (action.kind === "new_quote") router.push("../quote");
  else router.push({ pathname: "/deal/[dealId]", params: { dealId: action.dealId } });
}

/**
 * The order's stage at a glance on Home: a looping picture, what is happening now,
 * where it sits in the four steps, and the one thing to do next (if any).
 * A deal's card opens its status screen when tapped.
 */
export function OrderStatusCard({
  status,
  actionDisabled = false,
  animate = true,
  width,
}: {
  status: OrderStatus;
  /** Editing a quote needs today's price, so Home disables it until the price loads. */
  actionDisabled?: boolean;
  /** False for off-screen carousel cards so they don't burn CPU running loops unseen. */
  animate?: boolean;
  /** Fixed width when cards sit side by side; full width otherwise. */
  width?: number;
}) {
  const theme = useTheme();
  const cancelled = status.stage === "cancelled";
  const expired = status.stage === "expired";
  const paid = status.stage === "paid";
  const stepLabel = cancelled
    ? "CANCELLED"
    : expired
      ? "EXPIRED"
      : status.step > ORDER_STEPS.length
        ? "DONE"
        : `STEP ${status.step} OF ${ORDER_STEPS.length}`;

  const card = (
    <Card style={[styles.card, width !== undefined && (status.dealId ? styles.fill : { width })]}>
      {paid ? (
        <View style={styles.body}>
          <OrderStatusArt stage={status.stage} active={animate} />
          <View style={styles.text}>
            <ThemedText type="label" style={{ color: theme.accent }}>
              FULLY PAID
            </ThemedText>
            <ThemedText type="subtitle">
              {status.total ? status.total.value : status.headline}
            </ThemedText>
            {status.terms ? (
              <ThemedText type="small" themeColor="textSecondary">
                {status.terms}
              </ThemedText>
            ) : null}
            {status.message ? (
              <View
                style={[
                  styles.datePill,
                  { backgroundColor: theme.backgroundSubtle, borderColor: theme.border },
                ]}
              >
                <ThemedText type="small" themeColor="textSecondary">
                  {status.message}
                </ThemedText>
              </View>
            ) : null}
          </View>
          {status.dealId ? <Icon name="chevronRight" color={theme.textSecondary} /> : null}
        </View>
      ) : (
        <>
          <View style={styles.body}>
            <OrderStatusArt stage={status.stage} active={animate} />
            <View style={styles.text}>
              <ThemedText type="figure">{status.headline}</ThemedText>
              {status.terms ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {status.terms}
                </ThemedText>
              ) : null}
              {status.total ? (
                <ThemedText type="smallBold">
                  {status.total.label}: {status.total.value}
                </ThemedText>
              ) : null}
              {status.datePill ? (
                <View
                  style={[
                    styles.datePill,
                    { backgroundColor: theme.backgroundSubtle, borderColor: theme.border },
                  ]}
                >
                  <ThemedText type="small" themeColor="textSecondary">
                    {status.datePill}
                  </ThemedText>
                </View>
              ) : null}
            </View>
            {status.dealId ? <Icon name="chevronRight" color={theme.textSecondary} /> : null}
          </View>

          {status.step > 0 ? <OrderProgress step={status.step} /> : null}

          {status.pickupHandoff ? <PickupHandoffStrip handoff={status.pickupHandoff} /> : null}

          {status.message ? <ThemedText themeColor="textSecondary">{status.message}</ThemedText> : null}

          {status.action ? (
            <Button
              label={status.action.label}
              variant={status.action.primary ? undefined : "outline"}
              onPress={() => runAction(status.action!)}
              disabled={(status.action.kind === "edit_quote" || status.action.kind === "new_quote") && actionDisabled}
            />
          ) : null}
        </>
      )}
    </Card>
  );

  if (!status.dealId) return card;
  const dealId = status.dealId;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${status.headline}. ${stepLabel.toLowerCase()}. ${status.message}`}
      accessibilityHint="Opens the status of this deal"
      onPress={() => router.push({ pathname: "/deal/[dealId]", params: { dealId } })}
      style={({ pressed }) => [width !== undefined && { width }, pressed && styles.pressed]}
    >
      {card}
    </Pressable>
  );
}

const CARD_GAP = Space.three;
// How much of the next card shows at the right edge.
const PEEK = Space.seven;

/** One dot per card; the current one stretches and turns moss green as the row scrolls. */
function PageDot({ index, scrollX, interval }: { index: number; scrollX: SharedValue<number>; interval: number }) {
  const theme = useTheme();
  const style = useAnimatedStyle(() => {
    // 1 when this card is in place, falling to 0 a card away either side.
    const active = interpolate(scrollX.value / interval, [index - 1, index, index + 1], [0, 1, 0], "clamp");
    return {
      width: 6 + active * 12,
      backgroundColor: interpolateColor(active, [0, 1], [theme.border, theme.accent]),
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

/**
 * Several orders side by side: a row that snaps card by card, the next card peeking in
 * from the right, and page dots underneath that follow the swipe.
 */
export function OrderCarousel({ orders, actionDisabled }: { orders: OrderStatus[]; actionDisabled: boolean }) {
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = screenWidth - Space.page * 2 - PEEK;
  const interval = cardWidth + CARD_GAP;
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.value = event.contentOffset.x;
  });

  function updateActiveIndex(offsetX: number) {
    const next = Math.max(0, Math.min(orders.length - 1, Math.round(offsetX / interval)));
    setActiveIndex(next);
  }

  return (
    <View style={styles.carousel}>
      <Animated.ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={interval}
        decelerationRate="fast"
        onScroll={onScroll}
        onMomentumScrollEnd={(e) => updateActiveIndex(e.nativeEvent.contentOffset.x)}
        onScrollEndDrag={(e) => updateActiveIndex(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={16}
        style={styles.carouselRow}
        contentContainerStyle={styles.carouselContent}
      >
        {orders.map((order, index) => (
          <OrderStatusCard
            key={order.key}
            status={order}
            actionDisabled={actionDisabled}
            animate={index === activeIndex}
            width={cardWidth}
          />
        ))}
      </Animated.ScrollView>
      <View
        style={styles.dots}
        accessible
        accessibilityLabel={`${orders.length} orders. Swipe the cards to see each one.`}
      >
        {orders.map((order, index) => (
          <PageDot key={order.key} index={index} scrollX={scrollX} interval={interval} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.four, padding: Space.five },
  // Side by side, a deal's card fills its row's height so all cards line up.
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  body: { flexDirection: "row", alignItems: "center", gap: Space.four },
  text: { flex: 1, gap: Space.one },
  datePill: {
    alignSelf: "flex-start",
    paddingHorizontal: Space.two,
    paddingVertical: 2,
    borderRadius: Radius.round,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: Space.half,
  },
  progress: { flexDirection: "row", gap: Space.one + Space.half },
  progressStep: { flex: 1, gap: Space.one + Space.half },
  bar: { height: 4, borderRadius: Radius.round },
  stepLabel: { letterSpacing: 0.4 },
  currentLabel: { fontWeight: "700" },
  handoffBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    padding: Space.three,
    gap: Space.two + 2,
  },
  handoffCodeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.three,
  },
  handoffCodeMeta: { flex: 1, gap: 2 },
  codeBadge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Space.three,
    paddingVertical: Space.one + 2,
  },
  codeDigits: {
    fontFamily: Fonts?.mono,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "700",
    letterSpacing: 1.5,
    fontVariant: ["tabular-nums"],
  },
  handoffDriverRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  handoffDriverInfo: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one + 2,
  },
  handoffDriverName: { flexShrink: 1 },
  callChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one,
    borderWidth: 1,
    borderRadius: Radius.round,
    paddingHorizontal: Space.two + 2,
    paddingVertical: Space.one,
  },
  handoffVerifiedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one + 2,
  },
  carousel: { gap: Space.three },
  // Runs edge to edge, so cards scroll in from the screen's side, not the page margin.
  carouselRow: { marginHorizontal: -Space.page },
  carouselContent: {
    gap: CARD_GAP,
    paddingLeft: Space.page,
    // Extra room after the last card, so it can snap into place like the others.
    paddingRight: Space.page + PEEK,
  },
  dots: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: Space.one + Space.half },
  dot: { height: 6, borderRadius: Radius.round },
});

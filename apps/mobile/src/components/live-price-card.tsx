import { useIsScreenFocused as useIsFocused } from "@/hooks/use-screen-focused";
import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { ThemedText } from "@/components/themed-text";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";
import type { TodayPriceResponse } from "@/lib/farmbridge-api";
import { OFFLINE_MESSAGE } from "@/lib/queries";

export type PriceUnit = "kg" | "quintal";

const PRICE_UNIT_OPTIONS = [
  { value: "kg", label: "kg", accessibilityLabel: "Show price per kilogram" },
  { value: "quintal", label: "quintal", accessibilityLabel: "Show price per quintal" },
] as const;

// Prices are checked every minute; past this the card stops claiming to be live.
const STALE_AFTER_MS = 3 * 60_000;
// How long "Updated" shows after the price changes on screen.
const UPDATED_BADGE_MS = 10_000;

type BadgeState = "live" | "updated" | "waiting" | "offline";

const BADGE_LABEL: Record<BadgeState, string> = {
  live: "LIVE",
  updated: "UPDATED",
  waiting: "WAITING",
  offline: "OFFLINE",
};

const priceFormatters = new Map<number, Intl.NumberFormat>();
function getPriceFormatter(decimals: number) {
  let formatter = priceFormatters.get(decimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    priceFormatters.set(decimals, formatter);
  }
  return formatter;
}

/** Re-renders on an interval only while this screen is focused and the app is active. */
function useNow(intervalMs: number, enabled: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    let active = AppState.currentState === "active";
    const tick = () => {
      if (active) setNow(Date.now());
    };
    const timer = setInterval(tick, intervalMs);
    const subscription = AppState.addEventListener("change", (status) => {
      active = status === "active";
      if (active) setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [intervalMs, enabled]);
  return now;
}

/** Counts from the last shown value to a new one, so a change is seen happening. */
function useRollingNumber(target: number, reduceMotion: boolean) {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);

  useEffect(() => {
    const from = shownRef.current;
    if (reduceMotion || from === target || !Number.isFinite(from)) {
      shownRef.current = target;
      setShown(target);
      return;
    }
    const start = Date.now();
    const duration = 700;
    let frame = 0;
    const step = () => {
      const t = Math.min((Date.now() - start) / duration, 1);
      const eased = 1 - (1 - t) ** 3;
      const value = from + (target - from) * eased;
      shownRef.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, reduceMotion]);

  return shown;
}

/**
 * Derives the live badge state and a brief update glow from the today-price query
 * whenever a newer price lands while the screen is open.
 */
function useLivePriceStatus(query: UseQueryResult<TodayPriceResponse>, active: boolean) {
  const reduceMotion = useReducedMotion();
  const now = useNow(5_000, active);
  const { data, isPending, isError, fetchStatus, dataUpdatedAt, isFetching } = query;
  const price = data?.price ?? null;

  const hasSettledOnce = useRef(!isPending);
  const lastPrice = useRef<string | null>(price?.basePricePerKg ?? null);
  const glow = useSharedValue(0);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    if (isPending) return;
    const current = price?.basePricePerKg ?? null;
    if (hasSettledOnce.current && current !== null && current !== lastPrice.current) {
      setUpdatedAt(Date.now());
      if (!reduceMotion) {
        glow.value = withSequence(
          withTiming(1, { duration: 250 }),
          withTiming(0, { duration: 1400 }),
        );
      }
    }
    hasSettledOnce.current = true;
    lastPrice.current = current;
  }, [isPending, price?.basePricePerKg, reduceMotion, glow]);

  const offlinePending = isPending && fetchStatus === "paused";
  const stale = dataUpdatedAt > 0 && now - dataUpdatedAt > STALE_AFTER_MS && !isFetching;
  const offline = offlinePending || fetchStatus === "paused" || isError || stale;
  const justUpdated = updatedAt !== null && now - updatedAt < UPDATED_BADGE_MS;
  const badge: BadgeState = offline
    ? "offline"
    : justUpdated
      ? "updated"
      : price || isPending
        ? "live"
        : "waiting";

  return { badge, offlinePending, glow };
}

/**
 * A small "● LIVE" mark, either bare for card headers or tinted as a nested chip.
 * Pulses while focused, active, online, and Reduce Motion is off.
 */
function LiveBadge({
  state,
  active,
  variant = "plain",
}: {
  state: BadgeState;
  active: boolean;
  variant?: "plain" | "chip";
}) {
  const theme = useTheme();
  const dark = useColorScheme() === "dark";
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  const shouldPulse = active && !reduceMotion && state !== "offline";
  const isChip = variant === "chip";

  useEffect(() => {
    if (!shouldPulse) {
      cancelAnimation(pulse);
      pulse.value = 0;
      return;
    }
    pulse.value = 0;
    pulse.value = withRepeat(
      withTiming(1, {
        duration: 1400,
        easing: Easing.out(Easing.quad),
      }),
      -1,
      false,
    );
    return () => cancelAnimation(pulse);
  }, [pulse, shouldPulse]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * (isChip ? 1.4 : 1.5) }],
  }));

  const label = BADGE_LABEL[state];
  const { dot, text, chipBg } =
    state === "live"
      ? {
          dot: dark ? "#FF4D6A" : "#DC143C",
          text: dark ? "#FF6B84" : "#B01030",
          chipBg: dark ? "#3A1820" : "#FDECEF",
        }
      : state === "updated"
        ? { dot: theme.progress, text: dark ? theme.progress : theme.accent, chipBg: theme.accentSoft }
        : state === "waiting"
          ? { dot: "#D99A1E", text: dark ? "#F2C14E" : "#8A5A00", chipBg: theme.warningSoft }
          : { dot: theme.textSecondary, text: theme.textSecondary, chipBg: theme.background };

  return (
    <View
      style={[styles.badge, isChip && [styles.badgeChip, { backgroundColor: chipBg }]]}
      accessibilityLabel={label.toLowerCase()}
    >
      <View style={[styles.dotBox, isChip && styles.dotBoxChip]}>
        <Animated.View
          style={[styles.ring, isChip && styles.dotChip, { backgroundColor: dot }, ringStyle]}
        />
        <View style={[styles.dot, isChip && styles.dotChip, { backgroundColor: dot }]} />
      </View>
      <ThemedText
        type="label"
        style={[styles.badgeText, isChip && styles.badgeTextChip, { color: text }]}
      >
        {label}
      </ThemedText>
    </View>
  );
}

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

function formatRollingRupees(value: number, decimals: number) {
  "worklet";
  const fixed = value.toFixed(decimals);
  const dotIndex = fixed.indexOf(".");
  const whole = dotIndex === -1 ? fixed : fixed.slice(0, dotIndex);
  const fraction = dotIndex === -1 ? "" : fixed.slice(dotIndex);
  // Indian digit grouping: last 3 digits, then groups of 2.
  let grouped = whole;
  if (whole.length > 3) {
    const tail = whole.slice(-3);
    let head = whole.slice(0, -3);
    let prefix = "";
    while (head.length > 2) {
      prefix = "," + head.slice(-2) + prefix;
      head = head.slice(0, -2);
    }
    grouped = head + prefix + "," + tail;
  }
  return `₹${grouped}${fraction}`;
}

/**
 * Compact live pill for today's price, pairing a pulsing LIVE badge with the
 * per-kg floor price. Rolls up on the UI thread when it first appears.
 */
export function LiveBasePricePill({
  query,
  basePricePerKg,
}: {
  query: UseQueryResult<TodayPriceResponse>;
  /** Formatted per-kg base price without the ₹ symbol, e.g. "250" or "250.5". */
  basePricePerKg: string;
}) {
  const theme = useTheme();
  const isFocused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const { badge, glow } = useLivePriceStatus(query, isFocused);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.45 }));

  const numericTarget = Number(basePricePerKg.replaceAll(",", ""));
  const decimals = basePricePerKg.split(".")[1]?.length ?? 0;
  const target = Number.isFinite(numericTarget) ? numericTarget : 0;
  const animatedPrice = useSharedValue(reduceMotion ? target : 0);

  useEffect(() => {
    if (reduceMotion) {
      animatedPrice.value = target;
      return;
    }
    animatedPrice.value = withTiming(target, {
      duration: 750,
      easing: Easing.out(Easing.cubic),
    });
  }, [animatedPrice, target, reduceMotion]);

  const priceAnimatedProps = useAnimatedProps(() => {
    const text = formatRollingRupees(animatedPrice.value, decimals);
    return { text, defaultValue: text };
  });

  return (
    <View
      accessible
      accessibilityLabel={`Today's price, ${basePricePerKg} rupees per kg, ${BADGE_LABEL[badge].toLowerCase()}`}
      style={[
        styles.basePill,
        {
          backgroundColor: theme.backgroundSubtle,
          borderColor: badge === "updated" ? theme.accent : theme.border,
        },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.glow, { backgroundColor: theme.accentSoft }, glowStyle]}
      />
      <LiveBadge state={badge} active={isFocused} variant="chip" />
      <View style={styles.basePillCopy}>
        <View style={styles.priceSlot}>
          {/* Reserves the final width so the pill does not shift while numbers count up. */}
          <ThemedText
            style={[styles.basePillPrice, styles.measureText]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            ₹{basePricePerKg}
          </ThemedText>
          <AnimatedTextInput
            editable={false}
            caretHidden
            pointerEvents="none"
            underlineColorAndroid="transparent"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.basePillPrice, styles.rollingPriceInput, { color: theme.text }]}
            animatedProps={priceAnimatedProps}
          />
        </View>
        <ThemedText style={[styles.basePillUnit, { color: theme.textSecondary }]}>
          /kg
        </ThemedText>
      </View>
    </View>
  );
}

type Props = {
  query: UseQueryResult<TodayPriceResponse>;
  unit: PriceUnit;
  onUnitChange: (unit: PriceUnit) => void;
  /** The card's actions, under the price. */
  children?: ReactNode;
};

/**
 * Today's cocoa price as the hero of Home, with an always-pulsing live badge.
 * The badge says "LIVE" only while the once-a-minute check is succeeding.
 */
export function LivePriceCard({ query, unit, onUnitChange, children }: Props) {
  const theme = useTheme();
  const isFocused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const { data, isPending, isError, isFetching, refetch } = query;
  const price = data?.price ?? null;

  const perKg = price ? Number(price.basePricePerKg) : NaN;
  const shownPerKg = useRollingNumber(perKg, reduceMotion);

  // A brief glow and "UPDATED" badge when the price publishes or changes while the farmer is looking.
  const { badge, offlinePending, glow } = useLivePriceStatus(query, isFocused);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.35 }));

  // As many decimals as the published price has (kg prices can have up to four).
  const source = unit === "kg" ? price?.basePricePerKg : price?.basePricePerQuintal;
  const decimals = source?.split(".")[1]?.replace(/0+$/, "").length ?? 0;
  const shownValue = unit === "kg" ? shownPerKg : shownPerKg * 100;
  const formatted = Number.isFinite(shownValue)
    ? getPriceFormatter(decimals).format(shownValue)
    : "";

  return (
    <Card style={styles.card}>
      <Animated.View
        pointerEvents="none"
        style={[styles.glow, { backgroundColor: theme.accentSoft }, glowStyle]}
      />

      <View style={styles.heading}>
        <ThemedText type="label" themeColor="textSecondary">
          TODAY&apos;S COCOA PRICE
        </ThemedText>
        <LiveBadge state={badge} active={isFocused} />
      </View>

      {offlinePending ? (
        <ThemedText themeColor="textSecondary">{OFFLINE_MESSAGE}</ThemedText>
      ) : isPending ? (
        <ActivityIndicator style={styles.loading} />
      ) : price ? (
        <View style={styles.priceBlock}>
          <ThemedText
            type="price"
            accessibilityLabel={`${formatted} rupees per ${unit}`}
          >
            ₹{formatted}
            <ThemedText type="figure" themeColor="textSecondary">
              /{unit}
            </ThemedText>
          </ThemedText>
          <View style={styles.unitToggle}>
            <SegmentedToggle
              accessibilityLabel="Daily price unit"
              options={PRICE_UNIT_OPTIONS}
              value={unit}
              onChange={onUnitChange}
            />
          </View>
        </View>
      ) : isError && !data ? (
        <ThemedText themeColor="textSecondary">Could not load today&apos;s price.</ThemedText>
      ) : (
        // The WAITING badge already says the rest; the card updates on its own when it's out.
        <ThemedText type="figure" themeColor="textSecondary">
          Not out yet
        </ThemedText>
      )}

      {isError ? (
        <Button
          label="Try again"
          variant="outline"
          onPress={() => void refetch()}
          loading={isFetching}
        />
      ) : null}

      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Space.four,
    padding: Space.five,
    overflow: "hidden",
  },
  glow: {
    ...StyleSheet.absoluteFill,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one + Space.half,
  },
  badgeChip: {
    gap: Space.one + 1,
    paddingHorizontal: Space.two,
    paddingVertical: Space.half + 1,
    borderRadius: Radius.round,
  },
  dotBox: {
    width: 8,
    height: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  dotBoxChip: {
    width: 7,
    height: 7,
  },
  ring: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotChip: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  badgeText: {
    fontWeight: "700",
  },
  badgeTextChip: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.8,
  },
  basePill: {
    alignSelf: "center",
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one + Space.half,
    borderWidth: 1,
    borderRadius: Radius.round,
    paddingVertical: Space.one,
    paddingLeft: Space.one,
    paddingRight: Space.two + Space.half,
    overflow: "hidden",
  },
  basePillCopy: {
    flexDirection: "row",
    alignItems: "center",
  },
  priceSlot: {
    justifyContent: "center",
  },
  measureText: {
    opacity: 0,
  },
  rollingPriceInput: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    padding: 0,
    margin: 0,
    textAlign: "right",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  basePillPrice: {
    fontFamily: Fonts?.mono,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  basePillUnit: {
    fontFamily: Fonts?.mono,
    fontSize: 11,
    lineHeight: 18,
    fontWeight: "500",
  },
  loading: {
    alignSelf: "flex-start",
    paddingVertical: Space.four,
  },
  priceBlock: {
    gap: Space.three,
  },
  unitToggle: {
    alignSelf: "flex-start",
  },
});

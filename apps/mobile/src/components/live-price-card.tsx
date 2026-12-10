import { useIsScreenFocused as useIsFocused } from "@/hooks/use-screen-focused";
import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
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
import { Space } from "@/constants/theme";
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
 * A small "● LIVE" mark for the card's top-right corner, with no pill behind it.
 * Pulses while focused, active, online, and Reduce Motion is off.
 */
function LiveBadge({ state, active }: { state: BadgeState; active: boolean }) {
  const theme = useTheme();
  const dark = useColorScheme() === "dark";
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  const shouldPulse = active && !reduceMotion && state !== "offline";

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
    transform: [{ scale: 1 + pulse.value * 1.5 }],
  }));

  const label = BADGE_LABEL[state];
  const live = state === "live" || state === "updated";
  const { dot, text } = live
    ? { dot: theme.progress, text: dark ? theme.progress : theme.accent }
    : state === "waiting"
      ? { dot: "#D99A1E", text: dark ? "#F2C14E" : "#8A5A00" }
      : { dot: theme.textSecondary, text: theme.textSecondary };

  return (
    <View style={styles.badge} accessibilityLabel={label.toLowerCase()}>
      <View style={styles.dotBox}>
        <Animated.View style={[styles.ring, { backgroundColor: dot }, ringStyle]} />
        <View style={[styles.dot, { backgroundColor: dot }]} />
      </View>
      <ThemedText type="label" style={[styles.badgeText, { color: text }]}>
        {label}
      </ThemedText>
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
  const now = useNow(5_000, isFocused);
  const { data, isPending, isError, fetchStatus, dataUpdatedAt, isFetching, refetch } = query;
  const price = data?.price ?? null;

  const perKg = price ? Number(price.basePricePerKg) : NaN;
  const shownPerKg = useRollingNumber(perKg, reduceMotion);

  // A brief glow and "UPDATED" badge when the price publishes or changes while the farmer is looking.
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
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.35 }));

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
  dotBox: {
    width: 8,
    height: 8,
    alignItems: "center",
    justifyContent: "center",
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
  badgeText: {
    fontWeight: "700",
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

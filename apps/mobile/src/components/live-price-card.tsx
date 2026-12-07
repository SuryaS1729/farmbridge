import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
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

/** Re-renders on an interval while the app is active so the live / offline state keeps up with the clock. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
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
  }, [intervalMs]);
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
 * A small "● LIVE" mark for the card's top-right corner, with no pill behind it. The dot always pulses, in every state, so the price always
 * reads as live; only the colour and word change. It is small and slow, so it runs
 * even with the phone's reduce-motion setting.
 */
function LiveBadge({ state }: { state: BadgeState }) {
  const theme = useTheme();
  const dark = useColorScheme() === "dark";
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, {
        duration: 1400,
        easing: Easing.out(Easing.quad),
        reduceMotion: ReduceMotion.Never,
      }),
      -1,
      false,
      undefined,
      ReduceMotion.Never,
    );
  }, [pulse]);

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
  const reduceMotion = useReducedMotion();
  const now = useNow(5_000);
  const { data, isPending, isError, fetchStatus, dataUpdatedAt, isFetching, refetch } = query;
  const price = data?.price ?? null;

  const perKg = price ? Number(price.basePricePerKg) : NaN;
  const shownPerKg = useRollingNumber(perKg, reduceMotion);

  // A brief glow and "UPDATED" badge when the price changes while the farmer is looking.
  const lastPrice = useRef<string | null>(null);
  const glow = useSharedValue(0);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  useEffect(() => {
    const current = price?.basePricePerKg ?? null;
    if (lastPrice.current !== null && current !== null && current !== lastPrice.current) {
      setUpdatedAt(Date.now());
      if (!reduceMotion) {
        glow.value = withSequence(
          withTiming(1, { duration: 250 }),
          withTiming(0, { duration: 1400 }),
        );
      }
    }
    lastPrice.current = current;
  }, [price?.basePricePerKg, reduceMotion, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.35 }));

  const offline =
    !isPending && (fetchStatus === "paused" || isError || now - dataUpdatedAt > STALE_AFTER_MS);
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
    ? new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(shownValue)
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
        <LiveBadge state={badge} />
      </View>

      {isPending ? (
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

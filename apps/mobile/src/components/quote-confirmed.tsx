import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { playSuccessHaptic } from "@/lib/haptics";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const BADGE = 112;
// Slightly longer than the tick's real length (~55), so it starts fully hidden.
const CHECK_LENGTH = 60;

type Row = { label: string; value: string };

/**
 * The moment after a quote goes in: a green badge pops in, a ring ripples out and the tick
 * draws itself (with a success buzz as it lands), then the summary and actions rise into
 * place. With reduce motion turned on everything simply appears, and the buzz plays at once.
 */
export function QuoteConfirmed({
  title,
  message,
  rows,
  children,
}: {
  title: string;
  message: string;
  rows: Row[];
  children: ReactNode;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();

  const badgeScale = useSharedValue(reduceMotion ? 1 : 0);
  const ripple = useSharedValue(reduceMotion ? 1 : 0);
  const check = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      playSuccessHaptic();
      return;
    }
    badgeScale.value = withSpring(1, { damping: 11, stiffness: 160, mass: 0.8 });
    ripple.value = withDelay(180, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }));
    check.value = withDelay(
      260,
      withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }, (finished) => {
        // Runs on the UI thread, so the buzz lands exactly as the tick completes.
        if (finished) playSuccessHaptic();
      }),
    );
  }, [reduceMotion, badgeScale, ripple, check]);

  const badgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: badgeScale.value }] }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0 : 0.35 * (1 - ripple.value),
    transform: [{ scale: 1 + ripple.value * 0.9 }],
  }));
  const checkProps = useAnimatedProps(() => ({
    strokeDashoffset: CHECK_LENGTH * (1 - check.value),
  }));

  const enter = (delay: number) => (reduceMotion ? undefined : FadeInDown.delay(delay).duration(380));

  return (
    <View style={styles.root}>
      <View style={styles.badgeArea}>
        <Animated.View style={[styles.ripple, { backgroundColor: theme.progress }, rippleStyle]} />
        <Animated.View style={[styles.badge, { backgroundColor: theme.accent }, badgeStyle]}>
          <Svg width={BADGE * 0.6} height={BADGE * 0.6} viewBox="0 0 96 96">
            <AnimatedPath
              d="M28 50 L42 64 L70 34"
              stroke={theme.accentText}
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              strokeDasharray={CHECK_LENGTH}
              animatedProps={checkProps}
            />
          </Svg>
        </Animated.View>
      </View>

      <Animated.View entering={enter(450)} style={styles.text}>
        <ThemedText type="title" style={styles.center}>
          {title}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          {message}
        </ThemedText>
      </Animated.View>

      {rows.length > 0 ? (
        <Animated.View
          entering={enter(600)}
          style={[styles.summary, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
        >
          {rows.map((row) => (
            <View key={row.label} style={styles.row}>
              <ThemedText type="small" themeColor="textSecondary">
                {row.label}
              </ThemedText>
              <ThemedText type="smallBold" style={styles.value}>
                {row.value}
              </ThemedText>
            </View>
          ))}
        </Animated.View>
      ) : null}

      <Animated.View entering={enter(750)} style={styles.actions}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "center", gap: Space.six, paddingVertical: Space.eight },
  badgeArea: { alignSelf: "center", width: BADGE, height: BADGE, alignItems: "center", justifyContent: "center" },
  ripple: { position: "absolute", width: BADGE, height: BADGE, borderRadius: BADGE / 2 },
  badge: { width: BADGE, height: BADGE, borderRadius: BADGE / 2, alignItems: "center", justifyContent: "center" },
  text: { gap: Space.two, alignItems: "center" },
  center: { textAlign: "center" },
  summary: {
    gap: Space.two,
    padding: Space.four,
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: Space.three },
  value: { flexShrink: 1, textAlign: "right" },
  actions: { gap: Space.three },
});

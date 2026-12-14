import { useIsScreenFocused as useIsFocused } from "@/hooks/use-screen-focused";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { AppState, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Ellipse, Line, Path, Rect } from "react-native-svg";

import { Radius } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { OrderStage } from "@/lib/order-status";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Every drawing works on a 72 × 72 grid, the size of the tile. */
const SIZE = 72;
const TAU = Math.PI * 2;

/**
 * A clock running 0 → 1 over `duration`, forever while `active` is true.
 * Pauses at `rest` when unfocused, backgrounded, or Reduce Motion is enabled.
 */
function useLoop(duration: number, rest = 0.25, active = true) {
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(rest);
  useEffect(() => {
    if (reduceMotion || !active) {
      cancelAnimation(t);
      t.value = rest;
      return;
    }
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(t);
  }, [duration, rest, active, reduceMotion, t]);
  return t;
}

/** A layer placed on the 72-grid, so moving parts can be animated as plain views. */
function Layer({ x, y, w, h, style, children }: {
  x: number;
  y: number;
  w: number;
  h: number;
  style?: ComponentProps<typeof Animated.View>["style"];
  children: ReactNode;
}) {
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: x, top: y, width: w, height: h }, style]}>
      <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {children}
      </Svg>
    </Animated.View>
  );
}

/** line: moss strokes; fill: paper; pop: leaf green; ink: dark details (light in dark mode); tile: the tile behind. */
type Colors = { line: string; fill: string; pop: string; ink: string; tile: string; muted: string };

/** A sheet of paper with a magnifying glass tracing a slow figure of eight over it. */
function Reviewing({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(3200, 0.25, active);
  const lens = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.sin(t.value * TAU) * 9 },
      { translateY: Math.sin(t.value * TAU * 2) * 5 },
    ],
  }));
  return (
    <>
      <Layer x={0} y={0} w={SIZE} h={SIZE}>
        <Rect x={18} y={12} width={30} height={42} rx={4} fill={c.fill} stroke={c.line} strokeWidth={2} />
        {[22, 29, 36, 43].map((y, i) => (
          <Line
            key={y}
            x1={24}
            y1={y}
            x2={i === 3 ? 34 : 42}
            y2={y}
            stroke={c.line}
            strokeOpacity={0.45}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ))}
      </Layer>
      <Layer x={26} y={24} w={28} h={28} style={lens}>
        <Circle cx={11} cy={11} r={7.5} fill={c.fill} fillOpacity={0.55} stroke={c.ink} strokeWidth={2.5} />
        <Line x1={16.5} y1={16.5} x2={24} y2={24} stroke={c.ink} strokeWidth={3.5} strokeLinecap="round" />
      </Layer>
    </>
  );
}

/** A price tag with an arrow rising past it, again and again: the price needs to go up. */
function Revise({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(1600, 0.3, active);
  const arrow = useAnimatedStyle(() => ({
    opacity: t.value < 0.7 ? 1 : 1 - (t.value - 0.7) / 0.3,
    transform: [{ translateY: 6 - t.value * 12 }],
  }));
  return (
    <>
      <Layer x={0} y={0} w={SIZE} h={SIZE}>
        <Path
          d="M14 38 L36 16 H56 V36 L34 58 Z"
          fill={c.fill}
          stroke={c.line}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <Circle cx={48} cy={24} r={3} fill={c.line} />
        <Line x1={28} y1={40} x2={40} y2={28} stroke={c.line} strokeOpacity={0.45} strokeWidth={2.5} strokeLinecap="round" />
      </Layer>
      <Layer x={6} y={14} w={16} h={24} style={arrow}>
        <Path
          d="M8 22 V3 M2 9 L8 3 L14 9"
          stroke={c.pop}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Layer>
    </>
  );
}

const STAR = "M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z";

function Sparkle({ t, x, y, phase, color }: { t: SharedValue<number>; x: number; y: number; phase: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const s = Math.max(0, Math.sin((t.value + phase) * TAU));
    return { opacity: s, transform: [{ scale: 0.4 + s * 0.6 }, { rotate: `${s * 45}deg` }] };
  });
  return (
    <Layer x={x} y={y} w={12} h={12} style={style}>
      <Path d={STAR} fill={color} />
    </Layer>
  );
}

/** A green badge whose tick draws itself, while small stars twinkle around it. */
function Accepted({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(2600, 0.6, active);
  // The tick draws in, holds, then fades so it can draw again.
  const tick = useAnimatedProps(() => {
    const draw = Math.min(1, Math.max(0, (t.value - 0.05) / 0.25));
    return {
      strokeDashoffset: 30 * (1 - draw),
      strokeOpacity: t.value > 0.88 ? 1 - (t.value - 0.88) / 0.12 : 1,
    };
  });
  const badge = useAnimatedStyle(() => {
    // A small pop as the tick lands.
    const p = t.value > 0.28 && t.value < 0.42 ? Math.sin(((t.value - 0.28) / 0.14) * Math.PI) : 0;
    return { transform: [{ scale: 1 + p * 0.08 }] };
  });
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, badge]}>
        <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
          <Circle cx={36} cy={37} r={18} fill={c.line} />
          <AnimatedPath
            d="M27 37 L33 43 L45 31"
            stroke={c.fill}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            strokeDasharray="30 30"
            animatedProps={tick}
          />
        </Svg>
      </Animated.View>
      <Sparkle t={t} x={9} y={12} phase={0} color={c.pop} />
      <Sparkle t={t} x={52} y={9} phase={0.33} color={c.pop} />
      <Sparkle t={t} x={53} y={50} phase={0.66} color={c.pop} />
    </>
  );
}

/** A map pin hopping on the spot, its shadow shrinking as it rises. */
function Address({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(1300, 0.5, active);
  const pin = useAnimatedStyle(() => ({
    transform: [{ translateY: -10 * Math.sin(t.value * Math.PI) }],
  }));
  const shadow = useAnimatedStyle(() => {
    const h = Math.sin(t.value * Math.PI);
    return { opacity: 0.35 - h * 0.2, transform: [{ scaleX: 1 - h * 0.4 }] };
  });
  return (
    <>
      <Animated.View style={[styles.shadow, { backgroundColor: c.line }, shadow]} />
      <Layer x={20} y={18} w={32} h={38} style={pin}>
        <Path
          d="M16 2 C8.3 2 3 7.8 3 15 C3 24.5 16 36 16 36 C16 36 29 24.5 29 15 C29 7.8 23.7 2 16 2 Z"
          fill={c.line}
        />
        <Circle cx={16} cy={15} r={5} fill={c.fill} />
      </Layer>
    </>
  );
}

/** A calendar with one day marked and a ring pulsing out from it. */
function Scheduled({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(2000, 0.35, active);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.9 * (1 - t.value),
    transform: [{ scale: 1 + t.value * 1.6 }],
  }));
  const day = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.12 * Math.sin(t.value * TAU) }],
  }));
  return (
    <>
      <Layer x={0} y={0} w={SIZE} h={SIZE}>
        <Rect x={13} y={17} width={46} height={40} rx={5} fill={c.fill} stroke={c.line} strokeWidth={2} />
        <Path d="M13 22 A5 5 0 0 1 18 17 H54 A5 5 0 0 1 59 22 V28 H13 Z" fill={c.line} />
        <Line x1={24} y1={12} x2={24} y2={20} stroke={c.ink} strokeWidth={3} strokeLinecap="round" />
        <Line x1={48} y1={12} x2={48} y2={20} stroke={c.ink} strokeWidth={3} strokeLinecap="round" />
        {[25, 36, 47].flatMap((x) =>
          [38, 48].map((y) =>
            x === 47 && y === 48 ? null : (
              <Circle key={`${x}-${y}`} cx={x} cy={y} r={2.2} fill={c.line} fillOpacity={0.4} />
            ),
          ),
        )}
      </Layer>
      <Animated.View style={[styles.dayRing, { borderColor: c.pop }, ring]} />
      <Layer x={41} y={42} w={12} h={12} style={day}>
        <Circle cx={6} cy={6} r={5} fill={c.pop} />
      </Layer>
    </>
  );
}

/** A little truck carrying cocoa pods, wheels turning, road rushing past. */
function Pickup({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(900, 0.2, active);
  const road = useAnimatedProps(() => ({ strokeDashoffset: t.value * 12 }));
  const body = useAnimatedStyle(() => ({
    transform: [{ translateY: -1.5 * Math.abs(Math.sin(t.value * TAU)) }],
  }));
  const wheel = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 360}deg` }] }));
  const wind = useAnimatedStyle(() => ({
    opacity: 1 - t.value,
    transform: [{ translateX: -5 * t.value }],
  }));
  const wheelAt = (x: number) => (
    <Layer x={x - 6} y={44} w={12} h={12} style={wheel}>
      <Circle cx={6} cy={6} r={5.5} fill={c.ink} />
      <Circle cx={6} cy={6} r={2} fill={c.tile} />
      <Line x1={6} y1={1.5} x2={6} y2={3.5} stroke={c.tile} strokeWidth={1.5} strokeLinecap="round" />
    </Layer>
  );
  return (
    <>
      <Layer x={0} y={0} w={SIZE} h={SIZE}>
        <AnimatedPath
          d="M2 58 H70"
          stroke={c.line}
          strokeOpacity={0.5}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray="6 6"
          animatedProps={road}
        />
      </Layer>
      <Layer x={0} y={26} w={8} h={16} style={wind}>
        <Line x1={1} y1={4} x2={7} y2={4} stroke={c.line} strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" />
        <Line x1={3} y1={11} x2={7} y2={11} stroke={c.line} strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" />
      </Layer>
      <Layer x={0} y={0} w={SIZE} h={SIZE} style={body}>
        <Rect x={9} y={24} width={31} height={24} rx={3} fill={c.line} />
        <Ellipse cx={19} cy={36} rx={4} ry={6.5} fill={c.pop} />
        <Ellipse cx={30} cy={36} rx={4} ry={6.5} fill={c.pop} />
        <Path d="M41 31 H52 L61 40 V48 H41 Z" fill={c.line} />
        <Path d="M44 34 H51 L56 39.5 H44 Z" fill={c.fill} />
      </Layer>
      {wheelAt(19)}
      {wheelAt(51)}
    </>
  );
}

/** A full sack of cocoa swaying gently, with a tick badge: it's been picked up. */
function Collected({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(2800, 0, active);
  const sway = useAnimatedStyle(() => ({ transform: [{ rotate: `${Math.sin(t.value * TAU) * 4}deg` }] }));
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.1 * Math.sin(t.value * TAU * 2) }] }));
  return (
    <>
      <Layer x={0} y={0} w={SIZE} h={SIZE} style={sway}>
        <Path
          d="M25 30 C25 26 29 24 31 22 L28 15 H44 L41 22 C43 24 47 26 47 30 L50 50 C50 55 46 58 41 58 H31 C26 58 22 55 22 50 Z"
          fill={c.fill}
          stroke={c.line}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <Line x1={30} y1={22} x2={42} y2={22} stroke={c.line} strokeWidth={3} strokeLinecap="round" />
        <Ellipse cx={36} cy={42} rx={5} ry={7.5} fill={c.line} fillOpacity={0.35} />
        <Line x1={36} y1={36} x2={36} y2={48} stroke={c.line} strokeOpacity={0.5} strokeWidth={1.5} />
      </Layer>
      <Layer x={44} y={12} w={20} h={20} style={badge}>
        <Circle cx={10} cy={10} r={9} fill={c.pop} />
        <Path d="M6 10 L9 13 L14.5 7.5" stroke={c.fill} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Layer>
    </>
  );
}

/** The back of a wallet, with a paper note poking out of it. Drawn behind falling coins. */
function WalletBack({ c }: { c: Colors }) {
  return (
    <Layer x={0} y={0} w={SIZE} h={SIZE}>
      <Rect x={20} y={22} width={32} height={14} rx={2} fill={c.fill} stroke={c.line} strokeWidth={1.5} />
      <Line x1={25} y1={28} x2={37} y2={28} stroke={c.line} strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
    </Layer>
  );
}

/** The wallet's front and clasp, drawn over the coins so they drop inside it. */
function WalletFront({ c }: { c: Colors }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
      <Rect x={13} y={30} width={46} height={28} rx={6} fill={c.line} />
      <Rect x={44} y={38} width={15} height={12} rx={3} fill={c.fill} />
      <Circle cx={50} cy={44} r={2.2} fill={c.line} />
    </Svg>
  );
}

const COIN = 16;

function Coin({ c }: { c: Colors }) {
  return (
    <>
      <Circle cx={COIN / 2} cy={COIN / 2} r={7.5} fill={c.pop} />
      <Circle cx={COIN / 2} cy={COIN / 2} r={4.5} fill="none" stroke={c.fill} strokeOpacity={0.8} strokeWidth={1.5} />
    </>
  );
}

/** Coins dropping one after another into a wallet, which bumps as each lands: money is coming. */
function Payment({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(1500, 0.45, active);
  const coin = useAnimatedStyle(() => {
    // Falls with gravity for the first 60%, then is inside the wallet until the next drop.
    const fall = Math.min(1, t.value / 0.6);
    return {
      opacity: t.value < 0.6 ? 1 : 0,
      transform: [{ translateY: -26 + fall * fall * 34 }, { rotate: `${fall * 200}deg` }],
    };
  });
  const wallet = useAnimatedStyle(() => {
    const bump = t.value > 0.58 && t.value < 0.78 ? Math.sin(((t.value - 0.58) / 0.2) * Math.PI) : 0;
    return { transform: [{ translateY: bump * 1.5 }, { scaleX: 1 + bump * 0.04 }] };
  });
  return (
    <>
      <WalletBack c={c} />
      <Layer x={36 - COIN / 2} y={20} w={COIN} h={COIN} style={coin}>
        <Coin c={c} />
      </Layer>
      <Animated.View style={[StyleSheet.absoluteFill, wallet]}>
        <WalletFront c={c} />
      </Animated.View>
    </>
  );
}

/** A full wallet with a tick badge and twinkling stars: every rupee has been paid. */
function Paid({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(2600, 0.25, active);
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.1 * Math.sin(t.value * TAU * 2) }] }));
  return (
    <>
      <WalletBack c={c} />
      <Layer x={22} y={16} w={COIN} h={COIN}>
        <Coin c={c} />
      </Layer>
      <View style={StyleSheet.absoluteFill}>
        <WalletFront c={c} />
      </View>
      <Layer x={46} y={9} w={20} h={20} style={badge}>
        <Circle cx={10} cy={10} r={9} fill={c.pop} />
        <Path d="M6 10 L9 13 L14.5 7.5" stroke={c.fill} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Layer>
      <Sparkle t={t} x={6} y={14} phase={0} color={c.pop} />
      <Sparkle t={t} x={8} y={52} phase={0.5} color={c.pop} />
    </>
  );
}

/** A faded sack with a cross badge, breathing slowly: nothing more will happen to this deal. */
function Cancelled({ c, active }: { c: Colors; active: boolean }) {
  const t = useLoop(3600, 0, active);
  const badge = useAnimatedStyle(() => ({ opacity: 0.75 + 0.25 * Math.sin(t.value * TAU) }));
  return (
    <>
      <Layer x={0} y={0} w={SIZE} h={SIZE} style={{ opacity: 0.45 }}>
        <Path
          d="M25 30 C25 26 29 24 31 22 L28 15 H44 L41 22 C43 24 47 26 47 30 L50 50 C50 55 46 58 41 58 H31 C26 58 22 55 22 50 Z"
          fill={c.fill}
          stroke={c.line}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <Line x1={30} y1={22} x2={42} y2={22} stroke={c.line} strokeWidth={3} strokeLinecap="round" />
      </Layer>
      <Layer x={44} y={12} w={20} h={20} style={badge}>
        <Circle cx={10} cy={10} r={9} fill={c.muted} />
        <Path d="M7 7 L13 13 M13 7 L7 13" stroke={c.fill} strokeWidth={2.5} strokeLinecap="round" />
      </Layer>
    </>
  );
}

const ART: Record<OrderStage, (props: { c: Colors; active: boolean }) => ReactNode> = {
  reviewing: Reviewing,
  needs_revision: Revise,
  expired: Cancelled,
  accepted: Accepted,
  needs_address: Address,
  scheduled: Scheduled,
  pickup_today: Pickup,
  pickup_overdue: Pickup,
  collected: Collected,
  payment_due: Payment,
  part_paid: Payment,
  paid: Paid,
  cancelled: Cancelled,
};

/** A small looping picture of the order's stage, on a soft green tile. Decorative only. */
export function OrderStatusArt({ stage, active = true }: { stage: OrderStage; active?: boolean }) {
  const theme = useTheme();
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    if (!active || !isFocused) return;
    setAppActive(AppState.currentState === "active");
    const sub = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => sub.remove();
  }, [active, isFocused]);

  const Art = ART[stage];
  const c: Colors = {
    line: theme.accent,
    fill: theme.paper,
    pop: theme.progress,
    ink: theme.text,
    tile: theme.accentSoft,
    muted: theme.textSecondary,
  };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.tile, { backgroundColor: theme.accentSoft }]}
    >
      <Art c={c} active={active && isFocused && appActive} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: SIZE,
    height: SIZE,
    borderRadius: Radius.card,
    overflow: "hidden",
  },
  shadow: {
    position: "absolute",
    left: 25,
    top: 56,
    width: 22,
    height: 6,
    borderRadius: 3,
  },
  dayRing: {
    position: "absolute",
    left: 42,
    top: 43,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
});

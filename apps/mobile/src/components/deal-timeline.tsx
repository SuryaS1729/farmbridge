import { StyleSheet, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { DealStep } from "@/lib/deals";

const MARKER = 22;

const STATE_LABEL: Record<DealStep["state"], string> = {
  done: "done",
  current: "in progress",
  upcoming: "not yet",
};

/** The deal's steps from top to bottom: ticks for done, a dot for now, empty for later. */
export function DealTimeline({ steps }: { steps: DealStep[] }) {
  const theme = useTheme();

  return (
    <View>
      {steps.map((step, index) => {
        const done = step.state === "done";
        const upcoming = step.state === "upcoming";
        const last = index === steps.length - 1;
        return (
          <View
            key={step.title}
            accessible
            accessibilityLabel={[step.title, STATE_LABEL[step.state], step.detail].filter(Boolean).join(", ")}
            style={styles.step}
          >
            <View style={styles.rail}>
              <View
                style={[
                  styles.marker,
                  {
                    backgroundColor: done ? theme.accent : theme.backgroundElement,
                    borderColor: upcoming ? theme.border : theme.accent,
                  },
                ]}
              >
                {done ? (
                  <Icon name="check" size={14} color={theme.accentText} />
                ) : upcoming ? null : (
                  <View style={[styles.dot, { backgroundColor: theme.progress }]} />
                )}
              </View>
              {last ? null : (
                <View style={[styles.line, { backgroundColor: done ? theme.accent : theme.border }]} />
              )}
            </View>
            <View style={[styles.text, !last && styles.textGap]}>
              <ThemedText type="smallBold" themeColor={upcoming ? "textSecondary" : "text"}>
                {step.title}
              </ThemedText>
              {step.detail ? <ThemedText type="small" themeColor="textSecondary">{step.detail}</ThemedText> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", gap: Space.three },
  rail: { alignItems: "center" },
  marker: {
    width: MARKER,
    height: MARKER,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: Radius.round,
  },
  dot: { width: 10, height: 10, borderRadius: Radius.round },
  line: { flex: 1, width: 2 },
  // Lines the title up with the middle of the marker.
  text: { flex: 1, paddingTop: 1 },
  textGap: { paddingBottom: Space.four },
});

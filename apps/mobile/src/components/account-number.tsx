import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { revealBankAccount } from "@/lib/farmbridge-api";

const REVEAL_TIMEOUT_MS = 60_000;

/** 000123456789 → 0001 2345 6789, easier to check against a passbook. */
function groupDigits(value: string) {
  return value.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/**
 * "XXXX 1234" with an eye button that fetches and shows the full number. The number is
 * kept only in this component's state (never in the query cache), auto-hides after 60s
 * or when the app is backgrounded, and hides on a second tap.
 */
export function AccountNumber({ bankDetailId, last4 }: { bankDetailId: string; last4: string }) {
  const theme = useTheme();
  const [full, setFull] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: () => revealBankAccount(bankDetailId),
    onSuccess: ({ accountNumber }) => setFull(accountNumber),
  });

  useEffect(() => {
    if (!full) return;
    const timer = setTimeout(() => setFull(null), REVEAL_TIMEOUT_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") setFull(null);
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [full]);

  return (
    <View style={styles.row}>
      <ThemedText type="small" style={styles.value} selectable={full !== null}>
        {full ? groupDigits(full) : `XXXX ${last4}`}
      </ThemedText>
      {reveal.isPending ? (
        <ActivityIndicator size="small" color={theme.textSecondary} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={full ? "Hide account number" : "Show full account number"}
          hitSlop={10}
          onPress={() => {
            if (full) setFull(null);
            else reveal.mutate();
          }}
        >
          <Icon name={full ? "visibilityOff" : "visibility"} size={16} color={theme.textSecondary} />
        </Pressable>
      )}
      {reveal.isError && !full ? (
        <ThemedText type="small" themeColor="textSecondary">
          Couldn&apos;t load
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: Space.two },
  value: { flexShrink: 1 },
});

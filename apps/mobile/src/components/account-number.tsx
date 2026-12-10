import { useEffect, useRef, useState } from "react";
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
 * kept only in this component's state (never in TanStack Query or Mutation caches),
 * auto-hides after 60s or when the app is backgrounded, and hides on a second tap.
 */
export function AccountNumber({ bankDetailId, last4 }: { bankDetailId: string; last4: string }) {
  const theme = useTheme();
  const [full, setFull] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestIdRef = useRef(0);

  // Reset revealed state if this row is reused for another bank account or unmounts.
  useEffect(() => {
    requestIdRef.current += 1;
    setFull(null);
    setLoading(false);
    setFailed(false);
    return () => {
      requestIdRef.current += 1;
    };
  }, [bankDetailId]);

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

  async function toggleReveal() {
    if (full) {
      requestIdRef.current += 1;
      setFull(null);
      setFailed(false);
      return;
    }
    if (loading) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setFailed(false);
    try {
      const { accountNumber } = await revealBankAccount(bankDetailId);
      if (requestIdRef.current === requestId && AppState.currentState === "active") {
        setFull(accountNumber);
      }
    } catch {
      if (requestIdRef.current === requestId) {
        setFailed(true);
      }
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }

  return (
    <View style={styles.row}>
      <ThemedText type="small" style={styles.value} selectable={full !== null}>
        {full ? groupDigits(full) : `XXXX ${last4}`}
      </ThemedText>
      {loading ? (
        <ActivityIndicator size="small" color={theme.textSecondary} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={full ? "Hide account number" : "Show full account number"}
          hitSlop={10}
          onPress={() => void toggleReveal()}
        >
          <Icon name={full ? "visibilityOff" : "visibility"} size={16} color={theme.textSecondary} />
        </Pressable>
      )}
      {failed && !full ? (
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

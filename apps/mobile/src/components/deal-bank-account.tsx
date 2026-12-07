import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { BankAccountPicker } from "@/components/address-picker";
import { FieldError } from "@/components/form-errors";
import { Button } from "@/components/ui/button";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { FarmerDeal } from "@/lib/deals";
import { bankAccountLine, saveDealBankAccount } from "@/lib/farmbridge-api";
import { actionErrorMessage, bankAccountsQuery, queryKeys } from "@/lib/queries";

/**
 * Payout account section (rendered inside the Logistics & Payout card).
 * Compact inline "Change" action until the first payment is recorded.
 */
export function DealBankAccount({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const accountsResult = useQuery(bankAccountsQuery);
  const accounts = accountsResult.data?.accounts ?? [];
  const account = deal.bankAccount;
  const paidSomething = Number(deal.paidAmount) > 0;
  const editable = deal.dealStatus === "open" && !paidSomething;
  const needsSelection = !account || account.removed;

  const mutation = useMutation({
    mutationFn: (bankDetailId: string) => saveDealBankAccount(deal.dealId, bankDetailId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.quotes }),
  });

  function startChanging() {
    setError(null);
    setSaved(false);
    setChosenId(accounts.find((a) => a.id === account?.id)?.id ?? accounts.find((a) => a.isDefault)?.id ?? null);
    setChanging(true);
  }

  async function submit() {
    if (!chosenId) {
      setError("Choose the bank account we should pay you in.");
      return;
    }
    setError(null);
    try {
      await mutation.mutateAsync(chosenId);
      setChanging(false);
      setSaved(true);
    } catch (saveError) {
      setError(actionErrorMessage(saveError, "Could not change the bank account. Try again."));
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <ThemedText type="label" themeColor="textSecondary">PAYOUT ACCOUNT</ThemedText>
        {editable && !changing && !needsSelection ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            disabled={accountsResult.isLoading}
            onPress={startChanging}
          >
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Change
            </ThemedText>
          </Pressable>
        ) : null}
      </View>

      {account ? (
        <View style={styles.summary}>
          <ThemedText type="small">{bankAccountLine(account)}</ThemedText>
          {account.upiId ? (
            <ThemedText type="small" themeColor="textSecondary">UPI {account.upiId}</ThemedText>
          ) : null}
          {account.removed ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              This account was removed.{editable ? " Choose another one for payout." : ""}
            </ThemedText>
          ) : null}
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">No bank account chosen yet.</ThemedText>
      )}

      {!editable ? null : changing ? (
        <>
          {accounts.length > 0 ? (
            <BankAccountPicker
              accounts={accounts}
              selectedId={chosenId}
              onSelect={(id) => {
                setChosenId(id);
                setError(null);
              }}
              disabled={mutation.isPending}
            />
          ) : (
            <ThemedText type="small" themeColor="textSecondary">No saved bank accounts yet.</ThemedText>
          )}
          <Button
            label="Add a new account"
            variant="outline"
            disabled={mutation.isPending}
            onPress={() => router.push("/payment-methods")}
          />
          {error ? <FieldError message={error} /> : null}
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="outline"
              style={styles.flex}
              disabled={mutation.isPending}
              onPress={() => setChanging(false)}
            />
            <Button
              label="Use account"
              style={styles.flex}
              loading={mutation.isPending}
              onPress={() => void submit()}
            />
          </View>
        </>
      ) : needsSelection ? (
        <Button
          label="Choose bank account"
          variant="accent"
          loading={accountsResult.isLoading}
          onPress={startChanging}
        />
      ) : null}

      {saved ? (
        <ThemedText type="small" style={{ color: theme.accent }}>
          Payout account updated.
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.two },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Space.two },
  summary: { gap: Space.half },
  actions: { flexDirection: "row", gap: Space.three, marginTop: Space.one },
  flex: { flex: 1 },
});

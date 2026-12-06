import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { BankAccountPicker } from "@/components/address-picker";
import { FieldError } from "@/components/form-errors";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import type { FarmerDeal } from "@/lib/deals";
import { bankAccountLine, saveDealBankAccount } from "@/lib/farmbridge-api";
import { actionErrorMessage, bankAccountsQuery, queryKeys } from "@/lib/queries";

/**
 * Which saved account the buying team pays this deal into. The farmer can switch to another
 * saved account until the first payment is recorded; after that it is fixed.
 */
export function DealBankAccount({ deal }: { deal: FarmerDeal }) {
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

  const mutation = useMutation({
    mutationFn: (bankDetailId: string) => saveDealBankAccount(deal.dealId, bankDetailId),
    // The deal's account summary comes with the quotes list, so refetch it.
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
    <Card style={styles.wrap}>
      <ThemedText type="label" themeColor="textSecondary">PAID INTO</ThemedText>
      {account ? (
        <View style={styles.summary}>
          <ThemedText>{bankAccountLine(account)}</ThemedText>
          {account.upiId ? (
            <ThemedText type="small" themeColor="textSecondary">UPI {account.upiId}</ThemedText>
          ) : null}
          {account.removed ? (
            <ThemedText type="small" themeColor="textSecondary">
              You removed this account from Payment methods.
              {editable ? " Choose another one so we can pay you." : ""}
            </ThemedText>
          ) : null}
        </View>
      ) : (
        <ThemedText themeColor="textSecondary">No bank account chosen yet.</ThemedText>
      )}

      {!editable ? (
        paidSomething && deal.dealStatus === "open" ? (
          <ThemedText type="small" themeColor="textSecondary">
            A payment has already gone to this account, so the rest is paid here too.
          </ThemedText>
        ) : null
      ) : changing ? (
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
            label="Add a new account in Payment methods"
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
              label="Use this account"
              style={styles.flex}
              loading={mutation.isPending}
              onPress={() => void submit()}
            />
          </View>
        </>
      ) : (
        <Button
          label={account && !account.removed ? "Change bank account" : "Choose bank account"}
          variant={account && !account.removed ? "outline" : "accent"}
          // Wait for the saved accounts, so the current one can be pre-selected.
          loading={accountsResult.isLoading}
          onPress={startChanging}
        />
      )}
      {saved ? (
        <ThemedText type="small" themeColor="textSecondary">
          Bank account updated. The buying team will pay you there.
        </ThemedText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.three },
  summary: { gap: Space.half },
  actions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

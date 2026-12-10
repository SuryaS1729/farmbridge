import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";

import { AccountNumber } from "@/components/account-number";
import { BankAccountPicker, NEW_BANK_ACCOUNT } from "@/components/address-picker";
import {
  BankAccountFields,
  emptyBankAccount,
  toBankAccountInput,
  useIfscBranch,
  validateBankAccount,
  type BankAccountField,
  type BankAccountValues,
} from "@/components/bank-account-fields";
import { FieldError, hasErrors, useScrollToField, type FieldErrors } from "@/components/form-errors";
import { AppBottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FORM_KEYBOARD_BOTTOM_OFFSET } from "@/components/ui/form-keyboard-toolbar";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { FarmerDeal } from "@/lib/deals";
import {
  bankAccountLine,
  createBankAccount,
  MAX_BANK_ACCOUNTS,
  saveDealBankAccount,
} from "@/lib/farmbridge-api";
import { actionErrorMessage, bankAccountsQuery, loadState, queryKeys } from "@/lib/queries";

const BANK_SHEET_DETENTS = ["68%", "92%"] as const;

/**
 * Payout account section (rendered inside the Logistics & Payout card).
 * Opens a bottom sheet to switch or add a payout bank account until the first payment is recorded.
 */
export function DealBankAccount({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const { fieldRef, scrollToFirst } = useScrollToField(scrollRef);

  const [changing, setChanging] = useState(false);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [newBank, setNewBank] = useState<BankAccountValues>(() => emptyBankAccount(true));
  const [bankErrors, setBankErrors] = useState<FieldErrors<BankAccountField>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const accountsResult = useQuery(bankAccountsQuery);
  const accounts = accountsResult.data?.accounts ?? [];
  const { error: accountsError } = loadState(accountsResult, "Could not load your saved bank accounts.");
  const account = deal.bankAccount;
  const paidSomething = Number(deal.paidAmount) > 0;
  const editable = deal.dealStatus === "open" && !paidSomething;
  const needsSelection = !account || account.removed;
  const canAddNew = accounts.length < MAX_BANK_ACCOUNTS;
  const usingNewBank = chosenId === NEW_BANK_ACCOUNT;

  // Look up the branch only while typing an IFSC for a new account in the open sheet.
  const branch = useIfscBranch(changing && usingNewBank ? newBank.ifsc : "");

  const createMutation = useMutation({
    mutationFn: createBankAccount,
    onSuccess: ({ account: created }) => {
      queryClient.setQueryData(bankAccountsQuery.queryKey, (current) =>
        current ? { ...current, accounts: [...current.accounts, created] } : { accounts: [created] },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.bankAccounts });
    },
  });

  const assignMutation = useMutation({
    mutationFn: (bankDetailId: string) => saveDealBankAccount(deal.dealId, bankDetailId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.quotes }),
  });

  const saving = createMutation.isPending || assignMutation.isPending;

  function startChanging() {
    setError(null);
    setSaved(false);
    setBankErrors({});
    setNewBank(emptyBankAccount(accounts.length === 0));
    const current =
      accounts.find((a) => a.id === account?.id) ??
      accounts.find((a) => a.isDefault) ??
      accounts[0];
    const initialId = current?.id ?? (canAddNew ? NEW_BANK_ACCOUNT : null);
    setChosenId(initialId);
    setSheetIndex(initialId === NEW_BANK_ACCOUNT ? 2 : 1);
    setChanging(true);
  }

  function handleSelectAccount(id: string) {
    setChosenId(id);
    setError(null);
    setBankErrors({});
    if (id === NEW_BANK_ACCOUNT) {
      setSheetIndex(2);
    }
  }

  function closeSheet() {
    if (saving) return;
    setNewBank(emptyBankAccount(accounts.length === 0));
    setChanging(false);
  }

  async function submit() {
    setError(null);
    if (usingNewBank) {
      const problems = validateBankAccount(newBank);
      setBankErrors(problems);
      if (hasErrors(problems)) {
        scrollToFirst(problems);
        return;
      }
    } else if (!chosenId) {
      setError("Choose the bank account we should pay you in.");
      return;
    }

    let createdAccount = false;
    try {
      let bankDetailId: string;
      if (usingNewBank) {
        const { account: created } = await createMutation.mutateAsync(
          toBankAccountInput(newBank, branch),
        );
        createdAccount = true;
        setChosenId(created.id);
        bankDetailId = created.id;
      } else {
        bankDetailId = chosenId!;
      }
      await assignMutation.mutateAsync(bankDetailId);
      setNewBank(emptyBankAccount(false));
      setChanging(false);
      setSaved(true);
    } catch (saveError) {
      const msg = actionErrorMessage(saveError, "Could not change the bank account. Try again.");
      setError(
        createdAccount
          ? `Your new bank account was saved, but this deal could not be updated: ${msg}`
          : msg,
      );
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <ThemedText type="label" themeColor="textSecondary">PAYOUT ACCOUNT</ThemedText>
        {editable && !needsSelection ? (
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
          <ThemedText type="smallBold">{account.label}</ThemedText>
          <AccountNumber bankDetailId={account.id} last4={account.accountNumberLast4} />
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

      {editable && needsSelection ? (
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

      {editable ? (
        <AppBottomSheet
          open={changing}
          onClose={closeSheet}
          dismissible={!saving}
          title={needsSelection ? "Choose payout account" : "Change payout account"}
          subtitle="We pay you here once your cocoa is collected and checked."
          detents={BANK_SHEET_DETENTS}
          openIndex={sheetIndex}
          onOpenIndexChange={setSheetIndex}
          keyboardToolbar={changing}
          footer={
            <View style={styles.actions}>
              <Button
                label="Cancel"
                variant="outline"
                style={styles.flex}
                disabled={saving}
                onPress={closeSheet}
              />
              <Button
                label={usingNewBank ? "Save & use" : "Use account"}
                style={styles.flex}
                loading={saving}
                disabled={Boolean(accountsError && !accountsResult.data)}
                onPress={() => void submit()}
              />
            </View>
          }
        >
          <KeyboardAwareScrollView
            ref={scrollRef}
            style={styles.scroll}
            bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sheetBody}
          >
            {accountsError && !accountsResult.data ? (
              <View style={styles.wrap}>
                <ThemedText type="small" themeColor="textSecondary">
                  {accountsError}
                </ThemedText>
                <Button
                  label="Retry"
                  variant="outline"
                  loading={accountsResult.isFetching}
                  onPress={() => void accountsResult.refetch()}
                />
              </View>
            ) : accounts.length > 0 ? (
              <BankAccountPicker
                accounts={accounts}
                selectedId={chosenId}
                onSelect={handleSelectAccount}
                allowNew={canAddNew}
                disabled={saving}
              />
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                Add the bank account we should pay you in. We&apos;ll save it for next time.
              </ThemedText>
            )}
            {!(accountsError && !accountsResult.data) && usingNewBank ? (
              <BankAccountFields
                value={newBank}
                onChange={(value, changed) => {
                  setNewBank(value);
                  setBankErrors((current) => ({ ...current, [changed]: undefined }));
                }}
                errors={bankErrors}
                ifscHint={branch.hint}
                disabled={saving}
                fieldRef={fieldRef}
              />
            ) : null}
            {!canAddNew ? (
              <Button
                label="Manage saved accounts"
                variant="outline"
                disabled={saving}
                onPress={() => {
                  setChanging(false);
                  router.push("/payment-methods");
                }}
              />
            ) : null}
            {error ? <FieldError message={error} /> : null}
          </KeyboardAwareScrollView>
        </AppBottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.two },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Space.two },
  summary: { gap: Space.half },
  scroll: { flex: 1 },
  sheetBody: {
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
    gap: Space.four,
  },
  actions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

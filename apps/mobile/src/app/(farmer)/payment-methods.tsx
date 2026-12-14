import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AccountNumber } from "@/components/account-number";
import {
  BankAccountFields,
  bankAccountToValues,
  emptyBankAccount,
  toBankAccountInput,
  useIfscBranch,
  validateBankAccount,
  type BankAccountField,
  type BankAccountValues,
} from "@/components/bank-account-fields";
import { FormError, hasErrors, useScrollToField, type FieldErrors } from "@/components/form-errors";
import { AppBottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FORM_KEYBOARD_BOTTOM_OFFSET } from "@/components/ui/form-keyboard-toolbar";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import {
  createBankAccount,
  MAX_BANK_ACCOUNTS,
  removeBankAccount,
  setDefaultBankAccount,
  updateBankAccount,
  type BankAccount,
} from "@/lib/farmbridge-api";
import { actionErrorMessage, bankAccountsQuery, loadState, queryKeys } from "@/lib/queries";

const BANK_SHEET_DETENTS = ["88%"] as const;

/** Which account is loaded in the form sheet: a new one or an existing one. */
type Editing = { id: "new" | string; value: BankAccountValues; saved: BankAccount | null };

export default function PaymentMethodsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const sheetScrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const { fieldRef, scrollToFirst } = useScrollToField(sheetScrollRef);

  // Kept populated after the sheet closes so its title and fields don't blank out mid-animation.
  const [editing, setEditing] = useState<Editing | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Separate page-level errors (default/remove) from save errors shown inside the sheet.
  const [listError, setListError] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<BankAccountField>>({});

  // Shared with Profile and the quote form: a change here shows up everywhere.
  const accountsResult = useQuery(bankAccountsQuery);
  useRefreshOnFocus(queryKeys.bankAccounts);
  const accounts = accountsResult.data?.accounts ?? [];
  const { loading, error: loadError } = loadState(accountsResult);

  // The bank and branch for the IFSC being typed in the open form sheet.
  const branch = useIfscBranch(sheetOpen ? (editing?.value.ifsc ?? "") : "", editing?.saved);

  // One mutation for every action (add, edit, make default, remove): they all change the
  // same list, and only one runs at a time. `id` drives which row or sheet button shows "Saving…".
  const accountMutation = useMutation({
    mutationFn: ({ action }: { id: string; kind: "save" | "default" | "remove"; action: () => Promise<unknown> }) => action(),
    // Pending until the list has refetched, so the busy state never clears onto an old list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.bankAccounts }),
  });
  const busy = accountMutation.isPending ? { id: accountMutation.variables.id, kind: accountMutation.variables.kind } : null;
  const busyId = busy?.id ?? null;
  const savingSheet = sheetOpen && editing !== null && busy?.id === editing.id && busy.kind === "save";

  async function run(
    id: string,
    kind: "save" | "default" | "remove",
    action: () => Promise<unknown>,
    onError: (message: string | null) => void,
  ) {
    onError(null);
    try {
      await accountMutation.mutateAsync({ id, kind, action });
      return true;
    } catch (err) {
      onError(actionErrorMessage(err, "Something went wrong. Try again."));
      return false;
    }
  }

  function clearSensitiveFields() {
    setEditing((current) =>
      current
        ? {
            ...current,
            value: {
              ...current.value,
              accountNumber: "",
              confirmAccountNumber: "",
            },
          }
        : null,
    );
  }

  // Never keep plaintext account numbers sitting in state once the sheet is closed
  // or when the app is backgrounded.
  useEffect(() => {
    if (sheetOpen || !editing) return;
    const timer = setTimeout(() => setEditing(null), 350);
    return () => clearTimeout(timer);
  }, [sheetOpen, editing]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        clearSensitiveFields();
      }
    });
    return () => sub.remove();
  }, []);

  function openSheet(next: Editing) {
    setListError(null);
    setSheetError(null);
    setFieldErrors({});
    setEditing(next);
    setSheetOpen(true);
  }

  function closeSheet() {
    if (savingSheet) return;
    clearSensitiveFields();
    setSheetOpen(false);
  }

  async function saveEditing() {
    if (!editing) return;
    const problems = validateBankAccount(editing.value);
    setFieldErrors(problems);
    if (hasErrors(problems)) {
      scrollToFirst(problems);
      return;
    }
    const input = toBankAccountInput(editing.value, branch);
    const ok = await run(
      editing.id,
      "save",
      () => (editing.id === "new" ? createBankAccount(input) : updateBankAccount(editing.id, input)),
      setSheetError,
    );
    if (ok) {
      clearSensitiveFields();
      setSheetOpen(false);
    }
  }

  // Kept after the dialog closes, so the title doesn't change while it animates away.
  const [removeTarget, setRemoveTarget] = useState<BankAccount | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const isNew = editing?.id === "new";

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Space.four, paddingBottom: insets.bottom + Space.seven },
        ]}
      >
        <View style={styles.topline}>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
            style={styles.backButton}
          >
            <Icon name="arrowBack" size={22} color={theme.text} />
          </Pressable>
          <ThemedText type="label" themeColor="textSecondary">
            {accounts.length} / {MAX_BANK_ACCOUNTS}
          </ThemedText>
        </View>

        <View style={styles.intro}>
          <ThemedText type="title">Payment methods</ThemedText>
          <ThemedText themeColor="textSecondary">
            Choose one of these when you send a quote. We pay you there once your cocoa is collected and checked.
          </ThemedText>
        </View>

        {loading ? (
          <ActivityIndicator />
        ) : loadError && !accountsResult.data ? (
          <Card style={styles.formBox}>
            <ThemedText themeColor="textSecondary">{loadError}</ThemedText>
            <Button label="Try again" variant="outline" onPress={() => void accountsResult.refetch()} />
          </Card>
        ) : (
          <View style={styles.section}>
            <ThemedText type="label" themeColor="textSecondary">
              SAVED BANK ACCOUNTS
            </ThemedText>

            {accounts.length === 0 ? (
              <Card>
                <ThemedText themeColor="textSecondary">
                  No bank accounts yet. Add one here, or add it on your next quote and we&apos;ll save it.
                </ThemedText>
              </Card>
            ) : (
              <Card style={styles.list}>
                {accounts.map((account, index) => (
                  <Fragment key={account.id}>
                    {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
                    <View style={[styles.accountRow, styles.rowPadding]}>
                      <View style={styles.rowIcon}>
                        <Icon name="rupee" size={22} color={theme.text} />
                      </View>
                      <View style={styles.rowBody}>
                        <View style={styles.rowTitle}>
                          <ThemedText type="smallBold" style={styles.rowLabel}>{account.label}</ThemedText>
                          {account.isDefault ? (
                            <ThemedText type="label" themeColor="textSecondary">
                              DEFAULT
                            </ThemedText>
                          ) : null}
                        </View>
                        <ThemedText type="small" themeColor="textSecondary">
                          {account.accountHolderName}
                        </ThemedText>
                        <AccountNumber bankDetailId={account.id} last4={account.accountNumberLast4} />
                        <ThemedText type="small" themeColor="textSecondary">
                          {[account.bankName, account.ifsc].filter(Boolean).join(" · ")}
                        </ThemedText>
                        {account.upiId ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            UPI {account.upiId}
                          </ThemedText>
                        ) : null}
                        <View style={styles.actions}>
                          <TextAction
                            label="EDIT"
                            disabled={busyId !== null}
                            onPress={() =>
                              openSheet({ id: account.id, value: bankAccountToValues(account), saved: account })
                            }
                          />
                          {!account.isDefault ? (
                            <TextAction
                              label={busy?.id === account.id && busy.kind === "default" ? "SAVING…" : "MAKE DEFAULT"}
                              disabled={busyId !== null}
                              onPress={() =>
                                void run(account.id, "default", () => setDefaultBankAccount(account.id), setListError)
                              }
                            />
                          ) : null}
                          <TextAction
                            label={busy?.id === account.id && busy.kind === "remove" ? "REMOVING…" : "REMOVE"}
                            destructive
                            disabled={busyId !== null}
                            onPress={() => {
                              setRemoveTarget(account);
                              setConfirmingRemove(true);
                            }}
                          />
                        </View>
                      </View>
                    </View>
                  </Fragment>
                ))}
              </Card>
            )}

            {accounts.length < MAX_BANK_ACCOUNTS ? (
              <Button
                label="+ Add bank account"
                variant="outline"
                disabled={busyId !== null}
                onPress={() =>
                  openSheet({ id: "new", value: emptyBankAccount(accounts.length === 0), saved: null })
                }
              />
            ) : null}

            <FormError message={listError} />
          </View>
        )}
      </ScrollView>

      <AppBottomSheet
        open={sheetOpen}
        onClose={closeSheet}
        dismissible={!savingSheet}
        title={isNew ? "Add bank account" : "Edit bank account"}
        subtitle="Check your account number and IFSC against your passbook."
        detents={BANK_SHEET_DETENTS}
        keyboardToolbar
        footer={
          <View style={styles.formActions}>
            <Button
              label="Cancel"
              variant="outline"
              style={styles.flex}
              disabled={savingSheet}
              onPress={closeSheet}
            />
            <Button
              label="Save account"
              style={styles.flex}
              loading={savingSheet}
              onPress={() => void saveEditing()}
            />
          </View>
        }
      >
        {editing ? (
          <KeyboardAwareScrollView
            ref={sheetScrollRef}
            style={styles.screen}
            bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sheetBody}
          >
            <BankAccountFields
              value={editing.value}
              onChange={(value, changed) => {
                setEditing({ ...editing, value });
                setFieldErrors((current) => ({ ...current, [changed]: undefined }));
              }}
              errors={fieldErrors}
              ifscHint={branch.hint}
              savedLast4={editing.saved?.accountNumberLast4}
              disabled={savingSheet}
              fieldRef={fieldRef}
            />
            <FormError message={sheetError} />
          </KeyboardAwareScrollView>
        ) : null}
      </AppBottomSheet>

      <ConfirmDialog
        visible={confirmingRemove}
        title={`Remove "${removeTarget?.label ?? ""}"?`}
        message="Deals already paid into it keep a record of where the money went."
        cancelLabel="Cancel"
        confirmLabel="Remove"
        destructive
        onClose={() => setConfirmingRemove(false)}
        onConfirm={() => {
          if (removeTarget) {
            void run(removeTarget.id, "remove", () => removeBankAccount(removeTarget.id), setListError);
          }
        }}
      />
    </ThemedView>
  );
}

function TextAction({
  label,
  onPress,
  disabled,
  destructive = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={[styles.textAction, disabled && styles.disabled]}
    >
      <ThemedText type="smallBold" style={{ color: destructive ? theme.danger : theme.accent }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, gap: Space.six, paddingHorizontal: Space.page },
  topline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginLeft: -Space.two },
  intro: { gap: Space.two },
  section: { gap: Space.three },
  list: { padding: 0 },
  divider: { height: StyleSheet.hairlineWidth },
  rowPadding: { padding: Space.four },
  accountRow: { flexDirection: "row", gap: Space.three },
  rowIcon: { paddingTop: 1 },
  rowBody: { flex: 1, gap: Space.half },
  rowTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Space.two },
  rowLabel: { flexShrink: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: Space.four, marginTop: Space.two },
  textAction: { minHeight: 44, justifyContent: "center" },
  disabled: { opacity: 0.4 },
  formBox: { gap: Space.four },
  sheetBody: {
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
    gap: Space.four,
  },
  formActions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

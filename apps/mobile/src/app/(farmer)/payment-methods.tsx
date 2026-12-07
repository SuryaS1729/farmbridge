import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FORM_KEYBOARD_BOTTOM_OFFSET, FormKeyboardToolbar } from "@/components/ui/form-keyboard-toolbar";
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

/** Which account form is open: a new one, an existing one, or none. */
type Editing = { id: "new" | string; value: BankAccountValues; saved: BankAccount | null } | null;

export default function PaymentMethodsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const { fieldRef, scrollToFirst } = useScrollToField(scrollRef);
  const [editing, setEditing] = useState<Editing>(null);
  // A failed save, default or removal; field problems are shown under each field instead.
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<BankAccountField>>({});

  // Shared with Profile and the quote form: a change here shows up everywhere.
  const accountsResult = useQuery(bankAccountsQuery);
  useRefreshOnFocus(queryKeys.bankAccounts);
  const accounts = accountsResult.data?.accounts ?? [];
  const { loading, error: loadError } = loadState(accountsResult);

  // The bank and branch for the IFSC being typed in the open form.
  const branch = useIfscBranch(editing?.value.ifsc ?? "", editing?.saved);

  // One mutation for every action (add, edit, make default, remove): they all change the
  // same list, and only one runs at a time. `id` drives which row shows "Saving…".
  const accountMutation = useMutation({
    mutationFn: ({ action }: { id: string; action: () => Promise<unknown> }) => action(),
    // Pending until the list has refetched, so the busy state never clears onto an old list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.bankAccounts }),
  });
  const busyId = accountMutation.isPending ? accountMutation.variables.id : null;
  const locked = busyId !== null || editing !== null;

  async function run(id: string, action: () => Promise<unknown>) {
    setError(null);
    try {
      await accountMutation.mutateAsync({ id, action });
      return true;
    } catch (err) {
      setError(actionErrorMessage(err, "Something went wrong. Try again."));
      return false;
    }
  }

  function startEditing(next: Editing) {
    setError(null);
    setFieldErrors({});
    setEditing(next);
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
    const ok = await run(editing.id, () =>
      editing.id === "new" ? createBankAccount(input) : updateBankAccount(editing.id, input),
    );
    if (ok) setEditing(null);
  }

  // Kept after the dialog closes, so the title doesn't change while it animates away.
  const [removeTarget, setRemoveTarget] = useState<BankAccount | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const accountForm = editing ? (
    <View style={styles.formBox}>
      <BankAccountFields
        value={editing.value}
        onChange={(value, changed) => {
          setEditing({ ...editing, value });
          setFieldErrors((current) => ({ ...current, [changed]: undefined }));
        }}
        errors={fieldErrors}
        ifscHint={branch.hint}
        savedLast4={editing.saved?.accountNumberLast4}
        disabled={busyId !== null}
        fieldRef={fieldRef}
      />
      <FormError message={error} />
      <View style={styles.formActions}>
        <Button
          label="Cancel"
          variant="outline"
          style={styles.flex}
          disabled={busyId !== null}
          onPress={() => startEditing(null)}
        />
        <Button
          label="Save account"
          style={styles.flex}
          loading={busyId === editing.id}
          onPress={() => void saveEditing()}
        />
      </View>
    </View>
  ) : null;

  return (
    <ThemedView style={styles.screen}>
      {/* Scrolls the focused field above the keyboard and the toolbar on top of it. */}
      <KeyboardAwareScrollView
        ref={scrollRef}
        style={styles.screen}
        bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Space.four, paddingBottom: insets.bottom + Space.seven },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topline}>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.back()} style={styles.backButton}>
            <ThemedText type="smallBold">← Profile</ThemedText>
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

            {accounts.length === 0 && editing?.id !== "new" ? (
              <Card>
                <ThemedText themeColor="textSecondary">
                  No bank accounts yet. Add one here, or add it on your next quote and we&apos;ll save it.
                </ThemedText>
              </Card>
            ) : null}

            {accounts.length > 0 ? (
              <Card style={styles.list}>
                {accounts.map((account, index) => (
                  <Fragment key={account.id}>
                    {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
                    {editing?.id === account.id ? (
                      <View style={styles.rowPadding}>{accountForm}</View>
                    ) : (
                      <View style={[styles.accountRow, styles.rowPadding]}>
                        <View style={styles.rowIcon}>
                          <Icon name="rupee" size={22} color={theme.text} />
                        </View>
                        <View style={styles.rowBody}>
                          <View style={styles.rowTitle}>
                            <ThemedText type="smallBold">{account.label}</ThemedText>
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
                              disabled={locked}
                              onPress={() =>
                                startEditing({ id: account.id, value: bankAccountToValues(account), saved: account })
                              }
                            />
                            {!account.isDefault ? (
                              <TextAction
                                label={busyId === account.id ? "SAVING…" : "MAKE DEFAULT"}
                                disabled={locked}
                                onPress={() => void run(account.id, () => setDefaultBankAccount(account.id))}
                              />
                            ) : null}
                            <TextAction
                              label="REMOVE"
                              disabled={locked}
                              onPress={() => {
                                setRemoveTarget(account);
                                setConfirmingRemove(true);
                              }}
                            />
                          </View>
                        </View>
                      </View>
                    )}
                  </Fragment>
                ))}
              </Card>
            ) : null}

            {editing?.id === "new" ? (
              <Card>{accountForm}</Card>
            ) : accounts.length < MAX_BANK_ACCOUNTS ? (
              <Button
                label="+ Add bank account"
                variant="outline"
                disabled={locked}
                onPress={() =>
                  startEditing({ id: "new", value: emptyBankAccount(accounts.length === 0), saved: null })
                }
              />
            ) : null}

            {/* While a form is open its own errors show above its buttons. */}
            {editing ? null : <FormError message={error} />}
          </View>
        )}
      </KeyboardAwareScrollView>
      <FormKeyboardToolbar />
      <ConfirmDialog
        visible={confirmingRemove}
        title={`Remove "${removeTarget?.label ?? ""}"?`}
        message="Deals already paid into it keep a record of where the money went."
        cancelLabel="Cancel"
        confirmLabel="Remove"
        destructive
        onClose={() => setConfirmingRemove(false)}
        onConfirm={() => {
          if (removeTarget) void run(removeTarget.id, () => removeBankAccount(removeTarget.id));
        }}
      />
    </ThemedView>
  );
}

function TextAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={[styles.textAction, disabled && styles.disabled]}
    >
      <ThemedText type="smallBold" style={{ color: theme.accent }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, gap: Space.six, paddingHorizontal: Space.page },
  topline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backButton: { paddingVertical: Space.two, paddingRight: Space.four },
  intro: { gap: Space.two },
  section: { gap: Space.three },
  list: { padding: 0 },
  divider: { height: StyleSheet.hairlineWidth },
  rowPadding: { padding: Space.four },
  accountRow: { flexDirection: "row", gap: Space.three },
  rowIcon: { paddingTop: 1 },
  rowBody: { flex: 1, gap: Space.half },
  rowTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Space.two },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: Space.four, marginTop: Space.two },
  textAction: { paddingVertical: Space.half },
  disabled: { opacity: 0.4 },
  formBox: { gap: Space.four },
  formActions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

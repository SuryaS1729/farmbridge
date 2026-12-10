import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View, type HostInstance } from "react-native";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";

import { AccountNumber } from "@/components/account-number";
import {
  AddressFields,
  validateAddress,
  type AddressFieldErrors,
} from "@/components/address-fields";
import {
  AddressPicker,
  BankAccountPicker,
  NEW_ADDRESS,
  NEW_BANK_ACCOUNT,
} from "@/components/address-picker";
import {
  BankAccountFields,
  emptyBankAccount,
  useIfscBranch,
  validateBankAccount,
  type BankAccountField,
  type BankAccountValues,
} from "@/components/bank-account-fields";
import { FieldError, hasErrors, useScrollToField, type FieldErrors } from "@/components/form-errors";
import { ThemedText } from "@/components/themed-text";
import { AppBottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FORM_KEYBOARD_BOTTOM_OFFSET } from "@/components/ui/form-keyboard-toolbar";
import { Icon } from "@/components/ui/icon";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  MAX_BANK_ACCOUNTS,
  type AddressInput,
  type BankAccount,
  type FarmerAddress,
} from "@/lib/farmbridge-api";

const ADDRESS_SHEET_DETENTS = ["62%", "92%"] as const;
const BANK_SHEET_DETENTS = ["68%", "92%"] as const;

/**
 * Pickup address selector for Quote Step 2.
 * Returning farmers see their selected address card and open a focused bottom sheet to switch
 * or add a new one; first-time farmers with no saved addresses get the inline form directly.
 */
export function QuoteAddressSection({
  addresses,
  selectedId,
  newAddress,
  pickupError,
  addressErrors,
  onSelectSaved,
  onCommitNew,
  onChangeInlineNew,
  inlineNewRef,
}: {
  addresses: FarmerAddress[];
  selectedId: string | null;
  newAddress: AddressInput;
  pickupError?: string;
  addressErrors: AddressFieldErrors;
  onSelectSaved: (id: string) => void;
  onCommitNew: (address: AddressInput) => void;
  onChangeInlineNew: (value: AddressInput, changed: keyof AddressInput) => void;
  inlineNewRef: (node: HostInstance | null) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [draftId, setDraftId] = useState<string | null>(selectedId);
  const [draftNew, setDraftNew] = useState<AddressInput>(newAddress);
  const [draftErrors, setDraftErrors] = useState<AddressFieldErrors>({});
  const [draftError, setDraftError] = useState<string | null>(null);

  // First-time farmer: keep the address form inline so there is no extra tap.
  if (addresses.length === 0) {
    return (
      <>
        <ThemedText type="small" themeColor="textSecondary">
          Add the address the driver should come to. We&apos;ll save it for next time.
        </ThemedText>
        <FieldError message={pickupError} />
        <View ref={inlineNewRef}>
          <AddressFields
            value={newAddress}
            onChange={onChangeInlineNew}
            errors={addressErrors}
          />
        </View>
      </>
    );
  }

  const usingNew = selectedId === NEW_ADDRESS;
  const selected = addresses.find((a) => a.id === selectedId) ?? null;

  function openSheet() {
    setDraftId(selectedId ?? addresses[0]?.id ?? NEW_ADDRESS);
    setDraftNew(usingNew ? newAddress : { label: "", address: "" });
    setDraftErrors({});
    setDraftError(null);
    setSheetIndex(selectedId === NEW_ADDRESS ? 2 : 1);
    setOpen(true);
  }

  function handleSelect(id: string) {
    setDraftId(id);
    setDraftError(null);
    setDraftErrors({});
    if (id === NEW_ADDRESS) setSheetIndex(2);
  }

  function confirmSheet() {
    if (draftId === NEW_ADDRESS) {
      const problems = validateAddress(draftNew);
      setDraftErrors(problems);
      if (hasErrors(problems)) return;
      onCommitNew(draftNew);
      setOpen(false);
      return;
    }
    if (!draftId) {
      setDraftError("Choose where the driver should collect your cocoa.");
      return;
    }
    onSelectSaved(draftId);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change pickup address"
        onPress={openSheet}
        style={({ pressed }) => [
          styles.summaryCard,
          {
            borderColor: pickupError ? theme.danger : theme.border,
            backgroundColor: theme.backgroundSubtle,
          },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.summaryIcon}>
          <Icon name="home" size={20} color={theme.text} />
        </View>
        <View style={styles.summaryBody}>
          <View style={styles.summaryHeader}>
            <View style={styles.summaryTitleRow}>
              <ThemedText type="smallBold" numberOfLines={1} style={styles.shrink}>
                {usingNew ? newAddress.label.trim() || "New address" : selected?.label ?? "Choose address"}
              </ThemedText>
              {usingNew ? (
                <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
                  <ThemedText type="label">NEW</ThemedText>
                </View>
              ) : selected?.isDefault ? (
                <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
                  <ThemedText type="label">DEFAULT</ThemedText>
                </View>
              ) : null}
            </View>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Change
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {usingNew
              ? newAddress.address.trim()
              : selected?.address ?? "Tap to pick where the driver should collect your cocoa."}
          </ThemedText>
          {usingNew ? (
            <ThemedText type="small" style={{ color: theme.accent }}>
              Will be saved for future quotes.
            </ThemedText>
          ) : null}
        </View>
      </Pressable>

      <FieldError message={pickupError} />

      <AppBottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Pickup address"
        subtitle="Choose a saved address or add a new one for this quote."
        detents={ADDRESS_SHEET_DETENTS}
        openIndex={sheetIndex}
        onOpenIndexChange={setSheetIndex}
        keyboardToolbar={open}
        footer={
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="outline"
              style={styles.flex}
              onPress={() => setOpen(false)}
            />
            <Button
              label="Use address"
              style={styles.flex}
              onPress={confirmSheet}
            />
          </View>
        }
      >
        <KeyboardAwareScrollView
          style={styles.scroll}
          bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetBody}
        >
          <AddressPicker
            addresses={addresses}
            selectedId={draftId}
            onSelect={handleSelect}
            allowNew
          />
          {draftId === NEW_ADDRESS ? (
            <AddressFields
              value={draftNew}
              onChange={(value, changed) => {
                setDraftNew(value);
                setDraftErrors((current) => ({ ...current, [changed]: undefined }));
              }}
              errors={draftErrors}
            />
          ) : null}
          {draftError ? <FieldError message={draftError} /> : null}
        </KeyboardAwareScrollView>
      </AppBottomSheet>
    </>
  );
}

/**
 * Payout bank account selector for Quote Step 3.
 * Returning farmers see their selected account card and open a focused bottom sheet to switch
 * or add a new account; first-time farmers with no saved accounts get the inline form directly.
 */
export function QuoteBankAccountSection({
  accounts,
  selectedId,
  newBank,
  ifscHint,
  bankError,
  bankFieldErrors,
  onSelectSaved,
  onCommitNew,
  onChangeInlineNew,
  inlineFieldRef,
}: {
  accounts: BankAccount[];
  selectedId: string | null;
  newBank: BankAccountValues;
  ifscHint: string;
  bankError?: string;
  bankFieldErrors: FieldErrors<BankAccountField>;
  onSelectSaved: (id: string) => void;
  onCommitNew: (bank: BankAccountValues) => void;
  onChangeInlineNew: (value: BankAccountValues, changed: BankAccountField) => void;
  inlineFieldRef: (key: BankAccountField) => (node: HostInstance | null) => void;
}) {
  const theme = useTheme();
  const sheetScrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const { fieldRef, scrollToFirst } = useScrollToField(sheetScrollRef);

  const [open, setOpen] = useState(false);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [draftId, setDraftId] = useState<string | null>(selectedId);
  const [draftNew, setDraftNew] = useState<BankAccountValues>(newBank);
  const [draftErrors, setDraftErrors] = useState<FieldErrors<BankAccountField>>({});
  const [draftError, setDraftError] = useState<string | null>(null);

  const draftUsingNew = draftId === NEW_BANK_ACCOUNT;
  const draftBranch = useIfscBranch(open && draftUsingNew ? draftNew.ifsc : "");

  // First-time farmer: keep the bank account form inline so there is no extra tap.
  if (accounts.length === 0) {
    return (
      <>
        <ThemedText type="small" themeColor="textSecondary">
          Add the bank account we should send your money to once your cocoa is collected and
          checked. We&apos;ll save it for next time.
        </ThemedText>
        <FieldError message={bankError} />
        <BankAccountFields
          value={newBank}
          onChange={onChangeInlineNew}
          errors={bankFieldErrors}
          ifscHint={ifscHint}
          fieldRef={inlineFieldRef}
        />
      </>
    );
  }

  const usingNew = selectedId === NEW_BANK_ACCOUNT;
  const selected = accounts.find((account) => account.id === selectedId) ?? null;
  const canAddNew = accounts.length < MAX_BANK_ACCOUNTS;

  function openSheet() {
    setDraftId(selectedId ?? accounts[0]?.id ?? (canAddNew ? NEW_BANK_ACCOUNT : null));
    setDraftNew(usingNew ? newBank : emptyBankAccount(false));
    setDraftErrors({});
    setDraftError(null);
    setSheetIndex(selectedId === NEW_BANK_ACCOUNT ? 2 : 1);
    setOpen(true);
  }

  function handleSelect(id: string) {
    setDraftId(id);
    setDraftError(null);
    setDraftErrors({});
    if (id === NEW_BANK_ACCOUNT) setSheetIndex(2);
  }

  function confirmSheet() {
    if (draftId === NEW_BANK_ACCOUNT) {
      const problems = validateBankAccount(draftNew);
      setDraftErrors(problems);
      if (hasErrors(problems)) {
        scrollToFirst(problems);
        return;
      }
      onCommitNew(draftNew);
      setOpen(false);
      return;
    }
    if (!draftId) {
      setDraftError("Choose the bank account we should pay you in.");
      return;
    }
    onSelectSaved(draftId);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change payout bank account"
        onPress={openSheet}
        style={({ pressed }) => [
          styles.summaryCard,
          {
            borderColor: bankError ? theme.danger : theme.border,
            backgroundColor: theme.backgroundSubtle,
          },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.summaryIcon}>
          <Icon name="rupee" size={20} color={theme.text} />
        </View>
        <View style={styles.summaryBody}>
          <View style={styles.summaryHeader}>
            <View style={styles.summaryTitleRow}>
              <ThemedText type="smallBold" numberOfLines={1} style={styles.shrink}>
                {usingNew ? newBank.label.trim() || "New account" : selected?.label ?? "Choose account"}
              </ThemedText>
              {usingNew ? (
                <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
                  <ThemedText type="label">NEW</ThemedText>
                </View>
              ) : selected?.isDefault ? (
                <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
                  <ThemedText type="label">DEFAULT</ThemedText>
                </View>
              ) : null}
            </View>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Change
            </ThemedText>
          </View>

          {usingNew ? (
            <View style={styles.bankDetails}>
              <ThemedText type="small" themeColor="textSecondary">
                {newBank.accountHolderName.trim()}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                XXXX {newBank.accountNumber.slice(-4)} · {newBank.ifsc}
              </ThemedText>
              {newBank.upiId.trim() ? (
                <ThemedText type="small" themeColor="textSecondary">
                  UPI {newBank.upiId.trim()}
                </ThemedText>
              ) : null}
              <ThemedText type="small" style={{ color: theme.accent }}>
                Will be saved for future quotes.
              </ThemedText>
            </View>
          ) : selected ? (
            <View style={styles.bankDetails}>
              <ThemedText type="small" themeColor="textSecondary">
                {selected.accountHolderName}
              </ThemedText>
              <AccountNumber bankDetailId={selected.id} last4={selected.accountNumberLast4} />
              <ThemedText type="small" themeColor="textSecondary">
                {[selected.bankName, selected.ifsc].filter(Boolean).join(" · ")}
              </ThemedText>
              {selected.upiId ? (
                <ThemedText type="small" themeColor="textSecondary">
                  UPI {selected.upiId}
                </ThemedText>
              ) : null}
            </View>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              Tap to choose the bank account we should pay you in.
            </ThemedText>
          )}
        </View>
      </Pressable>

      <FieldError message={bankError} />

      <AppBottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Payout bank account"
        subtitle="Choose where we should pay you once your cocoa is collected."
        detents={BANK_SHEET_DETENTS}
        openIndex={sheetIndex}
        onOpenIndexChange={setSheetIndex}
        keyboardToolbar={open}
        footer={
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="outline"
              style={styles.flex}
              onPress={() => setOpen(false)}
            />
            <Button
              label="Use account"
              style={styles.flex}
              onPress={confirmSheet}
            />
          </View>
        }
      >
        <KeyboardAwareScrollView
          ref={sheetScrollRef}
          style={styles.scroll}
          bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetBody}
        >
          <BankAccountPicker
            accounts={accounts}
            selectedId={draftId}
            onSelect={handleSelect}
            allowNew={canAddNew}
          />
          {!canAddNew ? (
            <View style={styles.limitBox}>
              <ThemedText type="small" themeColor="textSecondary">
                You have {MAX_BANK_ACCOUNTS} saved accounts. Remove one to add another.
              </ThemedText>
              <Button
                label="Manage saved accounts"
                variant="outline"
                onPress={() => {
                  setOpen(false);
                  router.push("/payment-methods");
                }}
              />
            </View>
          ) : null}
          {draftUsingNew ? (
            <BankAccountFields
              value={draftNew}
              onChange={(value, changed) => {
                setDraftNew(value);
                setDraftErrors((current) => ({ ...current, [changed]: undefined }));
              }}
              errors={draftErrors}
              ifscHint={draftBranch.hint}
              fieldRef={fieldRef}
            />
          ) : null}
          {draftError ? <FieldError message={draftError} /> : null}
        </KeyboardAwareScrollView>
      </AppBottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Space.three,
    padding: Space.four,
    borderWidth: 1,
    borderRadius: Radius.control,
  },
  summaryIcon: {
    paddingTop: 2,
  },
  summaryBody: {
    flex: 1,
    gap: Space.one,
  },
  summaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  summaryTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Space.two,
  },
  shrink: {
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: Space.two,
    paddingVertical: 2,
    borderRadius: Radius.chip,
  },
  bankDetails: {
    gap: Space.half,
  },
  pressed: {
    opacity: 0.8,
  },
  scroll: {
    flex: 1,
  },
  sheetBody: {
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
    gap: Space.four,
  },
  actions: {
    flexDirection: "row",
    gap: Space.three,
  },
  flex: {
    flex: 1,
  },
  limitBox: {
    gap: Space.two,
  },
});

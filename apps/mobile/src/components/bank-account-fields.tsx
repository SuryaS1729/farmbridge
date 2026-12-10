import { queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, View, type HostInstance } from "react-native";

import type { FieldErrors } from "@/components/form-errors";
import { InputField } from "@/components/ui/input-field";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { lookupIfsc, type BankAccount, type BankAccountInput } from "@/lib/farmbridge-api";

// IFSC is 4 letters, a zero, then 6 letters or digits. UPI IDs look like name@bank.
// Both match the API's checks.
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.]{1,63}$/;

export type BankAccountValues = {
  label: string;
  accountHolderName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  upiId: string;
};
export type BankAccountField = keyof BankAccountValues;

/** A blank form. The first account gets a name, so most farmers never have to think of one. */
export function emptyBankAccount(isFirst: boolean): BankAccountValues {
  return {
    label: isFirst ? "My bank account" : "",
    accountHolderName: "",
    accountNumber: "",
    confirmAccountNumber: "",
    ifsc: "",
    upiId: "",
  };
}

/**
 * A saved account as form values, to edit it. The full number is never sent to the phone,
 * so it starts empty and is typed again.
 */
export function bankAccountToValues(account: BankAccount): BankAccountValues {
  return {
    label: account.label,
    accountHolderName: account.accountHolderName,
    accountNumber: "",
    confirmAccountNumber: "",
    ifsc: account.ifsc,
    upiId: account.upiId ?? "",
  };
}

export function validateBankAccount(values: BankAccountValues): FieldErrors<BankAccountField> {
  return {
    label: !values.label.trim()
      ? "Give this account a short name, like SBI savings."
      : values.label.trim().length > 40
        ? "Keep the name to 40 characters or fewer."
        : undefined,
    accountHolderName:
      values.accountHolderName.trim().length < 2
        ? "Enter the name exactly as it appears on the bank account."
        : values.accountHolderName.trim().length > 100
          ? "Keep the name to 100 characters or fewer."
          : undefined,
    accountNumber: !/^\d{9,18}$/.test(values.accountNumber) ? "Account numbers have 9 to 18 digits." : undefined,
    confirmAccountNumber:
      values.confirmAccountNumber !== values.accountNumber ? "The two account numbers don't match." : undefined,
    ifsc: !IFSC_PATTERN.test(values.ifsc) ? "Enter the 11-character IFSC, like SBIN0001234." : undefined,
    upiId:
      values.upiId.trim() && !UPI_PATTERN.test(values.upiId.trim())
        ? "Enter a UPI ID like 9876543210@ybl, or leave it empty."
        : undefined,
  };
}

/** The bank and branch for an IFSC. Shared by the form, the save and the account picker. */
export function ifscQuery(ifsc: string, enabled = true) {
  return queryOptions({
    queryKey: ["ifsc", ifsc],
    queryFn: ({ signal }) => lookupIfsc(ifsc, signal),
    enabled: enabled && IFSC_PATTERN.test(ifsc),
    staleTime: Infinity,
    retry: 1,
  });
}

/**
 * The bank and branch for a complete IFSC, from the public directory, plus a hint for the
 * IFSC field. When editing, the saved bank and branch are kept while the IFSC is unchanged.
 * A failed lookup never blocks saving: the directory can miss new branches.
 */
export function useIfscBranch(ifsc: string, saved?: Pick<BankAccount, "ifsc" | "bankName" | "branchName"> | null) {
  const complete = IFSC_PATTERN.test(ifsc);
  const alreadyKnown = Boolean(saved && saved.ifsc === ifsc && saved.bankName && saved.branchName);
  const branch = useQuery(ifscQuery(ifsc, !alreadyKnown));
  const keepSaved = saved?.ifsc === ifsc && !branch.data;
  const bankName = branch.data?.bank ?? (keepSaved ? saved.bankName : null);
  const branchName = branch.data?.branch ?? (keepSaved ? saved.branchName : null);

  let hint = "11 characters, printed on your passbook or cheque.";
  if (complete) {
    if (!alreadyKnown && branch.isFetching) hint = "Finding your branch…";
    else if (bankName && branchName) hint = `${bankName}, ${branchName}`;
    else if (branch.data === null) hint = "We couldn't find this IFSC. Check it on your passbook.";
    else if (branch.isError) hint = "Couldn't look up this IFSC right now — you can still save.";
  }
  return { bankName, branchName, hint };
}

/**
 * What the API takes, trimmed, with the bank and branch found so far. If the lookup
 * hasn't come back yet, the API looks the IFSC up itself before saving.
 */
export function toBankAccountInput(
  values: BankAccountValues,
  branch: { bankName: string | null; branchName: string | null },
): BankAccountInput {
  return {
    label: values.label.trim(),
    accountHolderName: values.accountHolderName.trim(),
    accountNumber: values.accountNumber,
    ifsc: values.ifsc,
    bankName: branch.bankName ? branch.bankName.trim().slice(0, 100) : null,
    branchName: branch.branchName ? branch.branchName.trim().slice(0, 100) : null,
    upiId: values.upiId.trim() || null,
  };
}

/**
 * The bank account fields: name for it, holder, number twice, IFSC (with the branch
 * found from it as the hint) and an optional UPI ID. Used on Payment methods and on a quote.
 */
export function BankAccountFields({
  value,
  onChange,
  errors,
  ifscHint,
  savedLast4,
  disabled = false,
  fieldRef,
}: {
  value: BankAccountValues;
  onChange: (value: BankAccountValues, changed: BankAccountField) => void;
  errors: FieldErrors<BankAccountField>;
  ifscHint: string;
  /** When editing: the last four digits of the saved number, for the hint. */
  savedLast4?: string;
  disabled?: boolean;
  /** Scroll targets for the first error, keyed by field. */
  fieldRef?: (key: BankAccountField) => (node: HostInstance | null) => void;
}) {
  const theme = useTheme();
  const [hideAccountNumber, setHideAccountNumber] = useState(true);
  const set = (field: BankAccountField, text: string) => onChange({ ...value, [field]: text }, field);

  return (
    <View style={styles.fields}>
      <InputField
        label="NAME FOR THIS ACCOUNT"
        value={value.label}
        onChangeText={(text) => set("label", text)}
        placeholder="e.g. SBI savings"
        error={errors.label}
        fieldRef={fieldRef?.("label")}
        inputProps={{ maxLength: 40, editable: !disabled }}
      />
      <InputField
        label="ACCOUNT HOLDER NAME"
        value={value.accountHolderName}
        onChangeText={(text) => set("accountHolderName", text)}
        placeholder="As printed on your passbook"
        error={errors.accountHolderName}
        fieldRef={fieldRef?.("accountHolderName")}
        inputProps={{ autoCapitalize: "words", maxLength: 100, editable: !disabled }}
      />
      <InputField
        label="ACCOUNT NUMBER"
        accessory={
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setHideAccountNumber((current) => !current)}
          >
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {hideAccountNumber ? "Show" : "Hide"}
            </ThemedText>
          </Pressable>
        }
        value={value.accountNumber}
        onChangeText={(text) => set("accountNumber", text.replace(/\D/g, ""))}
        placeholder="000123456789"
        keyboardType="number-pad"
        hint={savedLast4 ? `Type the full number. The saved one ends in ${savedLast4}.` : undefined}
        error={errors.accountNumber}
        fieldRef={fieldRef?.("accountNumber")}
        inputProps={{
          maxLength: 18,
          secureTextEntry: hideAccountNumber,
          autoComplete: "off",
          textContentType: "none",
          importantForAutofill: "no",
          editable: !disabled,
        }}
      />
      {/* Shown in plain digits so it can be checked against the passbook. */}
      <InputField
        label="TYPE ACCOUNT NUMBER AGAIN"
        value={value.confirmAccountNumber}
        onChangeText={(text) => set("confirmAccountNumber", text.replace(/\D/g, ""))}
        placeholder="Same number again"
        keyboardType="number-pad"
        error={errors.confirmAccountNumber}
        fieldRef={fieldRef?.("confirmAccountNumber")}
        inputProps={{ maxLength: 18, editable: !disabled }}
      />
      <InputField
        label="IFSC"
        value={value.ifsc}
        onChangeText={(text) => set("ifsc", text.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
        placeholder="SBIN0001234"
        hint={ifscHint}
        error={errors.ifsc}
        fieldRef={fieldRef?.("ifsc")}
        inputProps={{ autoCapitalize: "characters", autoCorrect: false, maxLength: 11, editable: !disabled }}
      />
      <InputField
        label="UPI ID (OPTIONAL)"
        value={value.upiId}
        onChangeText={(text) => set("upiId", text)}
        placeholder="9876543210@ybl"
        keyboardType="email-address"
        hint="Find it in PhonePe, Google Pay or Paytm under your profile."
        error={errors.upiId}
        fieldRef={fieldRef?.("upiId")}
        returnKeyType="done"
        inputProps={{ autoCapitalize: "none", autoCorrect: false, editable: !disabled }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: Space.four },
});

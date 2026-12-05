import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type HostInstance } from "react-native";
import { router } from "expo-router";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DetailRow } from "@/components/detail-row";
import { FormError, hasErrors, useScrollToField, type FieldErrors } from "@/components/form-errors";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FORM_KEYBOARD_BOTTOM_OFFSET, FormKeyboardToolbar } from "@/components/ui/form-keyboard-toolbar";
import { InputField } from "@/components/ui/input-field";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import {
  lookupIfsc,
  saveBankDetails,
  type BankDetails,
} from "@/lib/farmbridge-api";
import { actionErrorMessage, bankDetailsQuery, loadState, queryKeys } from "@/lib/queries";

// IFSC is 4 letters, a zero, then 6 letters or digits. UPI IDs look like name@bank.
// Both match the API's checks.
const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.]{1,63}$/;

type FormValues = {
  accountHolderName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  upiId: string;
};
type FormField = keyof FormValues;

function validate(values: FormValues): FieldErrors<FormField> {
  return {
    accountHolderName:
      values.accountHolderName.trim().length < 2
        ? "Enter the name exactly as it appears on the bank account."
        : undefined,
    accountNumber: !/^\d{9,18}$/.test(values.accountNumber)
      ? "Account numbers have 9 to 18 digits."
      : undefined,
    confirmAccountNumber:
      values.confirmAccountNumber !== values.accountNumber
        ? "The two account numbers don't match."
        : undefined,
    ifsc: !IFSC_PATTERN.test(values.ifsc)
      ? "Enter the 11-character IFSC, like SBIN0001234."
      : undefined,
    upiId:
      values.upiId.trim() && !UPI_PATTERN.test(values.upiId.trim())
        ? "Enter a UPI ID like 9876543210@ybl, or leave it empty."
        : undefined,
  };
}

export default function PaymentMethodsScreen() {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const { fieldRef, scrollToFirst } = useScrollToField(scrollRef);

  const bankResult = useQuery(bankDetailsQuery);
  useRefreshOnFocus(queryKeys.bankDetails);
  const { loading, error: loadError } = loadState(bankResult);
  const saved = bankResult.data?.bankDetails ?? null;
  const [editing, setEditing] = useState(false);

  return (
    <ThemedView style={styles.screen}>
      {/* Scrolls the focused field above the keyboard and the toolbar on top of it. */}
      <KeyboardAwareScrollView
        ref={scrollRef}
        style={styles.screen}
        bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + Space.four,
            paddingBottom: insets.bottom + Space.seven,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topline}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <ThemedText type="smallBold">← Profile</ThemedText>
          </Pressable>
          <ThemedText type="label" themeColor="textSecondary">
            PAYOUTS
          </ThemedText>
        </View>

        <View style={styles.intro}>
          <ThemedText type="title">Payment methods</ThemedText>
          <ThemedText themeColor="textSecondary">
            {saved && !editing
              ? "We send your money here once your cocoa is collected and checked."
              : "Where should we send your money? We pay you here once your cocoa is collected and checked."}
          </ThemedText>
        </View>

        {loading ? (
          <ActivityIndicator />
        ) : loadError ? (
          <Card style={styles.form}>
            <ThemedText themeColor="textSecondary">{loadError}</ThemedText>
            <Button
              label="Try again"
              variant="outline"
              onPress={() => void bankResult.refetch()}
            />
          </Card>
        ) : saved && !editing ? (
          <SavedDetails saved={saved} onEdit={() => setEditing(true)} />
        ) : (
          <BankForm
            saved={saved}
            fieldRef={fieldRef}
            scrollToFirst={scrollToFirst}
            onDone={() => setEditing(false)}
          />
        )}
      </KeyboardAwareScrollView>
      <FormKeyboardToolbar />
    </ThemedView>
  );
}

function SavedDetails({ saved, onEdit }: { saved: BankDetails; onEdit: () => void }) {
  return (
    <>
      <Card style={styles.form}>
        <View style={styles.summaryHead}>
          <ThemedText type="label" themeColor="textSecondary">
            BANK ACCOUNT
          </ThemedText>
          <ThemedText type="subtitle">{saved.accountHolderName}</ThemedText>
        </View>
        <View>
          <DetailRow label="Account" value={`XXXX ${saved.accountNumberLast4}`} />
          {saved.bankName ? <DetailRow label="Bank" value={saved.bankName} /> : null}
          {saved.branchName ? <DetailRow label="Branch" value={saved.branchName} /> : null}
          <DetailRow label="IFSC" value={saved.ifsc} />
          <DetailRow label="UPI ID" value={saved.upiId ?? "Not added"} />
        </View>
      </Card>
      <ThemedText type="small" themeColor="textSecondary">
        Only the buying team can see your full account number, and only when they pay you.
      </ThemedText>
      <Button label="Edit details" variant="outline" onPress={onEdit} />
    </>
  );
}

function BankForm({
  saved,
  fieldRef,
  scrollToFirst,
  onDone,
}: {
  saved: BankDetails | null;
  fieldRef: (key: string) => (node: HostInstance | null) => void;
  scrollToFirst: (errors: Record<string, string | undefined>) => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  // The saved account number is never sent back to the phone, so it is always typed again.
  const [values, setValues] = useState<FormValues>({
    accountHolderName: saved?.accountHolderName ?? "",
    accountNumber: "",
    confirmAccountNumber: "",
    ifsc: saved?.ifsc ?? "",
    upiId: saved?.upiId ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors<FormField>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  function change(field: FormField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  // Fill in the bank and branch once a complete IFSC is typed. A failed lookup
  // never blocks saving: the directory can miss new branches.
  const ifscComplete = IFSC_PATTERN.test(values.ifsc);
  const branch = useQuery({
    queryKey: ["ifsc", values.ifsc],
    queryFn: () => lookupIfsc(values.ifsc),
    enabled: ifscComplete,
    staleTime: Infinity,
    retry: 1,
  });
  const keepSavedBranch = saved?.ifsc === values.ifsc && !branch.data;
  const bankName = branch.data?.bank ?? (keepSavedBranch ? saved.bankName : null);
  const branchName = branch.data?.branch ?? (keepSavedBranch ? saved.branchName : null);

  let ifscHint = "11 characters, printed on your passbook or cheque.";
  if (ifscComplete) {
    if (branch.isFetching) ifscHint = "Finding your branch…";
    else if (bankName && branchName) ifscHint = `${bankName}, ${branchName}`;
    else if (branch.data === null) ifscHint = "We couldn't find this IFSC. Check it on your passbook.";
  }

  const mutation = useMutation({
    mutationFn: saveBankDetails,
    onSuccess: (data) => queryClient.setQueryData(queryKeys.bankDetails, data),
  });

  async function save() {
    const problems = validate(values);
    setErrors(problems);
    setSaveError(null);
    if (hasErrors(problems)) {
      scrollToFirst(problems);
      return;
    }
    try {
      await mutation.mutateAsync({
        accountHolderName: values.accountHolderName.trim(),
        accountNumber: values.accountNumber,
        ifsc: values.ifsc,
        bankName,
        branchName,
        upiId: values.upiId.trim() || null,
      });
      onDone();
    } catch (err) {
      setSaveError(actionErrorMessage(err, "Your bank details could not be saved. Try again."));
    }
  }

  const busy = mutation.isPending;

  return (
    <>
      <Card style={styles.form}>
        <InputField
          label="ACCOUNT HOLDER NAME"
          value={values.accountHolderName}
          onChangeText={(text) => change("accountHolderName", text)}
          placeholder="As printed on your passbook"
          error={errors.accountHolderName}
          fieldRef={fieldRef("accountHolderName")}
          inputProps={{ autoCapitalize: "words", editable: !busy }}
        />
        <InputField
          label="ACCOUNT NUMBER"
          value={values.accountNumber}
          onChangeText={(text) => change("accountNumber", text.replace(/\D/g, ""))}
          placeholder="000123456789"
          keyboardType="number-pad"
          hint={saved ? `Type the full number. Your saved account ends in ${saved.accountNumberLast4}.` : undefined}
          error={errors.accountNumber}
          fieldRef={fieldRef("accountNumber")}
          inputProps={{ maxLength: 18, secureTextEntry: true, editable: !busy }}
        />
        {/* Shown in plain digits so it can be checked against the passbook. */}
        <InputField
          label="TYPE ACCOUNT NUMBER AGAIN"
          value={values.confirmAccountNumber}
          onChangeText={(text) => change("confirmAccountNumber", text.replace(/\D/g, ""))}
          placeholder="Same number again"
          keyboardType="number-pad"
          error={errors.confirmAccountNumber}
          fieldRef={fieldRef("confirmAccountNumber")}
          inputProps={{ maxLength: 18, editable: !busy }}
        />
        <InputField
          label="IFSC"
          value={values.ifsc}
          onChangeText={(text) => change("ifsc", text.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          placeholder="SBIN0001234"
          hint={ifscHint}
          error={errors.ifsc}
          fieldRef={fieldRef("ifsc")}
          inputProps={{ autoCapitalize: "characters", autoCorrect: false, maxLength: 11, editable: !busy }}
        />
        <InputField
          label="UPI ID (OPTIONAL)"
          value={values.upiId}
          onChangeText={(text) => change("upiId", text)}
          placeholder="9876543210@ybl"
          keyboardType="email-address"
          hint="Find it in PhonePe, Google Pay or Paytm under your profile."
          error={errors.upiId}
          fieldRef={fieldRef("upiId")}
          returnKeyType="done"
          inputProps={{ autoCapitalize: "none", autoCorrect: false, editable: !busy }}
        />
      </Card>

      <FormError message={saveError} />

      <View style={styles.actions}>
        {saved ? (
          <Button
            label="Cancel"
            variant="outline"
            style={styles.flex}
            disabled={busy}
            onPress={onDone}
          />
        ) : null}
        <Button
          label="Save details"
          style={styles.flex}
          loading={busy}
          onPress={() => void save()}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: Space.six,
    paddingHorizontal: Space.page,
  },
  topline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: { paddingVertical: Space.two, paddingRight: Space.four },
  intro: { gap: Space.two },
  form: { gap: Space.four },
  summaryHead: { gap: Space.one },
  actions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

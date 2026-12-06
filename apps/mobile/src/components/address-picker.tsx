import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AccountNumber } from "@/components/account-number";
import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { BankAccount, FarmerAddress } from "@/lib/farmbridge-api";

export const NEW_ADDRESS = "new";
export const NEW_BANK_ACCOUNT = "new";

type RadioCard = {
  id: string;
  title: string;
  detail: string;
  /** Small label / value lines under the title, instead of one line of detail. */
  facts?: { label: string; value: ReactNode }[];
  isDefault: boolean;
};

/**
 * A radio-style list of saved bank accounts. Pass `allowNew` to add an
 * "Add a new bank account" row whose id is NEW_BANK_ACCOUNT.
 */
export function BankAccountPicker({
  accounts,
  selectedId,
  onSelect,
  allowNew = false,
  disabled = false,
}: {
  accounts: BankAccount[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  allowNew?: boolean;
  disabled?: boolean;
}) {
  const rows: RadioCard[] = [
    ...accounts.map((account) => ({
      id: account.id,
      title: account.label,
      detail: "",
      // Enough to recognise the account at a glance: whose it is, which branch, and the UPI ID.
      facts: [
        { label: "Name", value: account.accountHolderName },
        { label: "Account", value: <AccountNumber bankDetailId={account.id} last4={account.accountNumberLast4} /> },
        { label: "IFSC", value: account.ifsc },
        ...(account.bankName ? [{ label: "Bank", value: account.bankName }] : []),
        ...(account.branchName ? [{ label: "Branch", value: account.branchName }] : []),
        ...(account.upiId ? [{ label: "UPI", value: account.upiId }] : []),
      ],
      isDefault: account.isDefault,
    })),
    ...(allowNew
      ? [{ id: NEW_BANK_ACCOUNT, title: "Add a new bank account", detail: "", isDefault: false }]
      : []),
  ];
  return (
    <RadioCards
      rows={rows}
      selectedId={selectedId}
      onSelect={onSelect}
      disabled={disabled}
    />
  );
}

/**
 * A radio-style list of saved addresses. Pass `allowNew` to add a
 * "Use a new address" row whose id is NEW_ADDRESS.
 */
export function AddressPicker({
  addresses,
  selectedId,
  onSelect,
  allowNew = false,
  disabled = false,
}: {
  addresses: FarmerAddress[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  allowNew?: boolean;
  disabled?: boolean;
}) {
  const rows: RadioCard[] = [
    ...addresses.map((address) => ({
      id: address.id,
      title: address.label,
      detail: address.address,
      isDefault: address.isDefault,
    })),
    ...(allowNew
      ? [{ id: NEW_ADDRESS, title: "Use a new address", detail: "We'll save it for your next quote.", isDefault: false }]
      : []),
  ];
  return <RadioCards rows={rows} selectedId={selectedId} onSelect={onSelect} disabled={disabled} />;
}

/** Bordered rows with a radio dot: the shared look of the address and bank account pickers. */
function RadioCards({
  rows,
  selectedId,
  onSelect,
  disabled,
}: {
  rows: RadioCard[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {rows.map((row) => {
        const selected = row.id === selectedId;
        return (
          <Pressable
            key={row.id}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(row.id)}
            style={[
              styles.row,
              {
                borderColor: selected ? theme.text : theme.border,
                backgroundColor: theme.backgroundElement,
              },
            ]}
          >
            <View
              style={[
                styles.radio,
                { borderColor: selected ? theme.text : theme.border },
              ]}
            >
              {selected ? <View style={[styles.radioDot, { backgroundColor: theme.text }]} /> : null}
            </View>
            <View style={styles.text}>
              <View style={styles.titleRow}>
                <ThemedText type="smallBold">{row.title}</ThemedText>
                {row.isDefault ? (
                  <ThemedText type="label" themeColor="textSecondary">
                    DEFAULT
                  </ThemedText>
                ) : null}
              </View>
              {row.detail ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {row.detail}
                </ThemedText>
              ) : null}
              {row.facts ? (
                <View style={styles.facts}>
                  {row.facts.map((fact) => (
                    <View key={fact.label} style={styles.fact}>
                      <ThemedText type="small" themeColor="textSecondary" style={styles.factLabel}>
                        {fact.label}
                      </ThemedText>
                      {typeof fact.value === "string" ? (
                        <ThemedText type="small" style={styles.factValue}>
                          {fact.value}
                        </ThemedText>
                      ) : (
                        <View style={styles.factValue}>{fact.value}</View>
                      )}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Space.two },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Space.three,
    padding: Space.three,
    borderWidth: 1,
    borderRadius: Radius.control,
  },
  radio: {
    width: 18,
    height: 18,
    marginTop: 2,
    borderWidth: 1.5,
    borderRadius: Radius.round,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 8, height: 8, borderRadius: Radius.round },
  text: { flex: 1, gap: Space.half },
  facts: { gap: Space.half, marginTop: Space.one },
  fact: { flexDirection: "row", gap: Space.two },
  factLabel: { width: 64 },
  factValue: { flex: 1 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
});

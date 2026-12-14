import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AddressFields,
  emptyAddress,
  trimAddress,
  validateAddress,
  type AddressFieldErrors,
} from "@/components/address-fields";
import { FormError, hasErrors } from "@/components/form-errors";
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
import { actionErrorMessage, addressesQuery, loadState, queryKeys } from "@/lib/queries";
import {
  createAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
  type AddressInput,
  type FarmerAddress,
} from "@/lib/farmbridge-api";

const MAX_ADDRESSES = 10;
const ADDRESS_SHEET_DETENTS = ["72%", "92%"] as const;

/** Which address is loaded in the form sheet: a new one, an existing one, or none yet. */
type Editing = { id: "new" | string; value: AddressInput };

export default function AddressesScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const queryClient = useQueryClient();

  // Kept populated after the sheet closes so its title and fields don't blank out mid-animation.
  const [editing, setEditing] = useState<Editing | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Separate page-level errors (default/delete) from save errors shown inside the sheet.
  const [listError, setListError] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AddressFieldErrors>({});

  // Shared with Profile, Quote and My Quotes: an edit here shows up everywhere.
  const addressResult = useQuery(addressesQuery);
  useRefreshOnFocus(queryKeys.addresses);
  const addresses = addressResult.data?.addresses ?? [];
  const { loading, error: loadError } = loadState(addressResult);

  // One mutation for every address action (add, edit, make default, delete):
  // they all change the same list, and only one runs at a time. `id` drives
  // which row or sheet button shows "Saving…".
  const addressMutation = useMutation({
    mutationFn: ({ action }: { id: string; kind: "save" | "default" | "delete"; action: () => Promise<unknown> }) => action(),
    // Returning the promise keeps the mutation pending until the list has refetched,
    // so the busy state never clears onto an out-of-date list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
  const busy = addressMutation.isPending ? { id: addressMutation.variables.id, kind: addressMutation.variables.kind } : null;
  const busyId = busy?.id ?? null;
  const savingSheet = sheetOpen && editing !== null && busy?.id === editing.id && busy.kind === "save";

  async function run(
    id: string,
    kind: "save" | "default" | "delete",
    action: () => Promise<unknown>,
    onError: (message: string | null) => void,
  ) {
    onError(null);
    try {
      await addressMutation.mutateAsync({ id, kind, action });
      return true;
    } catch (err) {
      onError(actionErrorMessage(err, "Something went wrong. Try again."));
      return false;
    }
  }

  function openSheet(next: Editing) {
    setListError(null);
    setSheetError(null);
    setFieldErrors({});
    setEditing(next);
    setSheetOpen(true);
  }

  function closeSheet() {
    if (savingSheet) return;
    setSheetOpen(false);
  }

  async function saveEditing() {
    if (!editing) return;
    const problems = validateAddress(editing.value);
    setFieldErrors(problems);
    if (hasErrors(problems)) return;
    const input = trimAddress(editing.value);
    const ok = await run(
      editing.id,
      "save",
      () => (editing.id === "new" ? createAddress(input) : updateAddress(editing.id, input)),
      setSheetError,
    );
    if (ok) setSheetOpen(false);
  }

  // The address being confirmed for deletion. Kept after the dialog closes so the
  // title doesn't change while the dialog animates away.
  const [deleteTarget, setDeleteTarget] = useState<FarmerAddress | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function confirmDelete(address: FarmerAddress) {
    setDeleteTarget(address);
    setConfirmingDelete(true);
  }

  const isNew = editing?.id === "new";

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + Space.four,
            paddingBottom: insets.bottom + Space.seven,
          },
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
            {addresses.length} / {MAX_ADDRESSES}
          </ThemedText>
        </View>

        <View style={styles.intro}>
          <ThemedText type="title">Addresses</ThemedText>
          <ThemedText themeColor="textSecondary">
            Choose one of these when you send a quote. The driver collects from that address.
          </ThemedText>
        </View>

        {loading ? (
          <ActivityIndicator />
        ) : loadError && !addressResult.data ? (
          <Card style={styles.formBox}>
            <ThemedText themeColor="textSecondary">{loadError}</ThemedText>
            <Button
              label="Try again"
              variant="outline"
              onPress={() => void addressResult.refetch()}
            />
          </Card>
        ) : (
          <View style={styles.section}>
            <ThemedText type="label" themeColor="textSecondary">
              SAVED ADDRESSES
            </ThemedText>

            {addresses.length === 0 ? (
              <Card>
                <ThemedText themeColor="textSecondary">
                  No saved addresses yet. Add one here, or type one on your next quote and we&apos;ll
                  save it.
                </ThemedText>
              </Card>
            ) : (
              <Card style={styles.list}>
                {addresses.map((address, index) => (
                  <Fragment key={address.id}>
                    {index > 0 ? (
                      <View style={[styles.divider, { backgroundColor: theme.border }]} />
                    ) : null}
                    <View style={[styles.addressRow, styles.rowPadding]}>
                      <View style={styles.rowIcon}>
                        <Icon name="home" size={22} color={theme.text} />
                      </View>
                      <View style={styles.rowBody}>
                        <View style={styles.rowTitle}>
                          <ThemedText type="smallBold" style={styles.rowLabel}>{address.label}</ThemedText>
                          {address.isDefault ? (
                            <View
                              style={[styles.badge, { backgroundColor: theme.accentSoft }]}
                            >
                              <ThemedText type="label" themeColor="text">
                                DEFAULT
                              </ThemedText>
                            </View>
                          ) : null}
                          {address.latitude && address.longitude ? (
                            <View
                              style={[styles.badge, { backgroundColor: theme.backgroundSubtle }]}
                            >
                              <ThemedText type="label" themeColor="textSecondary">
                                GPS PIN
                              </ThemedText>
                            </View>
                          ) : address.mapsUrl ? (
                            <View
                              style={[styles.badge, { backgroundColor: theme.backgroundSubtle }]}
                            >
                              <ThemedText type="label" themeColor="textSecondary">
                                MAPS LINK
                              </ThemedText>
                            </View>
                          ) : null}
                        </View>
                        <ThemedText type="small" themeColor="textSecondary">
                          {address.address}
                        </ThemedText>
                        <View style={styles.actions}>
                          <TextAction
                            label="EDIT"
                            disabled={busyId !== null}
                            onPress={() =>
                              openSheet({
                                id: address.id,
                                value: {
                                  label: address.label,
                                  address: address.address,
                                  latitude: address.latitude,
                                  longitude: address.longitude,
                                  mapsUrl: address.mapsUrl,
                                },
                              })
                            }
                          />
                          {!address.isDefault ? (
                            <TextAction
                              label={busy?.id === address.id && busy.kind === "default" ? "SAVING…" : "MAKE DEFAULT"}
                              disabled={busyId !== null}
                              onPress={() =>
                                void run(
                                  address.id,
                                  "default",
                                  () => setDefaultAddress(address.id),
                                  setListError,
                                )
                              }
                            />
                          ) : null}
                          <TextAction
                            label={busy?.id === address.id && busy.kind === "delete" ? "DELETING…" : "DELETE"}
                            destructive
                            disabled={busyId !== null}
                            onPress={() => confirmDelete(address)}
                          />
                        </View>
                      </View>
                    </View>
                  </Fragment>
                ))}
              </Card>
            )}

            {addresses.length < MAX_ADDRESSES ? (
              <Button
                label="+ Add new address"
                variant="outline"
                disabled={busyId !== null}
                onPress={() =>
                  openSheet({
                    id: "new",
                    value: addresses.length === 0 ? emptyAddress : { label: "", address: "" },
                  })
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
        title={isNew ? "Add new address" : "Edit address"}
        subtitle="Include a landmark or directions the driver can follow."
        detents={ADDRESS_SHEET_DETENTS}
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
              label="Save address"
              style={styles.flex}
              loading={savingSheet}
              onPress={() => void saveEditing()}
            />
          </View>
        }
      >
        {editing ? (
          <KeyboardAwareScrollView
            style={styles.screen}
            bottomOffset={FORM_KEYBOARD_BOTTOM_OFFSET}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sheetBody}
          >
            <AddressFields
              value={editing.value}
              onChange={(value, changed) => {
                setEditing({ ...editing, value });
                setFieldErrors((current) => ({ ...current, [changed]: undefined }));
              }}
              disabled={savingSheet}
              errors={fieldErrors}
            />
            <FormError message={sheetError} />
          </KeyboardAwareScrollView>
        ) : null}
      </AppBottomSheet>

      <ConfirmDialog
        visible={confirmingDelete}
        title={`Delete "${deleteTarget?.label ?? ""}"?`}
        message="Quotes and deals you already sent keep their address."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        destructive
        onClose={() => setConfirmingDelete(false)}
        onConfirm={() => {
          if (deleteTarget) {
            void run(deleteTarget.id, "delete", () => deleteAddress(deleteTarget.id), setListError);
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
  backButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginLeft: -Space.two },
  intro: { gap: Space.two },
  section: { gap: Space.three },
  list: { padding: 0 },
  rowPadding: { padding: Space.four },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: Space.four + 22 + Space.three },
  addressRow: { flexDirection: "row", gap: Space.three },
  rowIcon: { paddingTop: 1 },
  rowBody: { flex: 1, gap: Space.one },
  rowTitle: { flexDirection: "row", alignItems: "center", gap: Space.two },
  rowLabel: { flexShrink: 1 },
  badge: { paddingHorizontal: Space.two, paddingVertical: 2, borderRadius: 3 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: Space.four, paddingTop: Space.two },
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

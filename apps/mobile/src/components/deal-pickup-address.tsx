import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import {
  AddressFields,
  emptyAddress,
  trimAddress,
  validateAddress,
  type AddressFieldErrors,
} from "@/components/address-fields";
import { AddressPicker, NEW_ADDRESS } from "@/components/address-picker";
import { DealReschedule } from "@/components/deal-reschedule";
import { FieldError, hasErrors } from "@/components/form-errors";
import { AppBottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FORM_KEYBOARD_BOTTOM_OFFSET } from "@/components/ui/form-keyboard-toolbar";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { FarmerDeal } from "@/lib/deals";
import {
  createAddress,
  formatDateInWords,
  savePickupLocation,
  type AddressInput,
  type SavePickupLocationInput,
} from "@/lib/farmbridge-api";
import { posthog, posthogLogger } from "@/lib/posthog";
import { actionErrorMessage, addressesQuery, loadState, queryKeys, quotesQuery } from "@/lib/queries";

const PICKUP_SHEET_DETENTS = ["62%", "92%"] as const;

/** Where the driver goes. Opens a focused bottom sheet to pick or add an address until collected. */
export function DealPickupAddress({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [chosenAddressId, setChosenAddressId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [newAddress, setNewAddress] = useState<AddressInput>(emptyAddress);
  const [newAddressErrors, setNewAddressErrors] = useState<AddressFieldErrors>({});

  const addressResult = useQuery(addressesQuery);
  const addresses = addressResult.data?.addresses ?? [];
  const { error: addressesError } = loadState(addressResult, "Could not load your saved addresses.");
  const editable = deal.dealStatus === "open" && !deal.collectedOn;

  const pickupMutation = useMutation({
    mutationFn: (input: SavePickupLocationInput) => savePickupLocation(deal.dealId, input),
    onSuccess: (result) => {
      queryClient.setQueryData(quotesQuery.queryKey, (current) =>
        current && {
          ...current,
          offers: current.offers.map((quote) =>
            quote.dealId === deal.dealId
              ? {
                  ...quote,
                  pickupLocation: result.pickupLocation,
                  pickupLatitude: result.pickupLatitude,
                  pickupLongitude: result.pickupLongitude,
                  pickupMapsUrl: result.pickupMapsUrl,
                }
              : quote,
          ),
        },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.quotes });
    },
  });
  const addressMutation = useMutation({
    mutationFn: createAddress,
    onSuccess: ({ address }) => {
      queryClient.setQueryData(addressesQuery.queryKey, (current) =>
        current ? { ...current, addresses: [...current.addresses, address] } : { addresses: [address] },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.addresses });
    },
  });
  const saving = addressMutation.isPending || pickupMutation.isPending;

  function startChanging() {
    setError(null);
    setSaved(false);
    setNewAddress(addresses.length === 0 ? emptyAddress : { label: "", address: "" });
    setNewAddressErrors({});
    const current = addresses.find((a) => a.address === deal.pickupLocation)
      ?? addresses.find((a) => a.isDefault)
      ?? addresses[0];
    const initialId = current?.id ?? NEW_ADDRESS;
    setChosenAddressId(initialId);
    setSheetIndex(initialId === NEW_ADDRESS ? 2 : 1);
    setChanging(true);
  }

  function handleSelectAddress(id: string) {
    setChosenAddressId(id);
    setError(null);
    setNewAddressErrors({});
    if (id === NEW_ADDRESS) {
      setSheetIndex(2);
    }
  }

  async function submit() {
    const usingNewAddress = chosenAddressId === NEW_ADDRESS;
    const chosen = addresses.find((a) => a.id === chosenAddressId);
    const isUpdate = Boolean(deal.pickupLocation);
    setError(null);
    if (usingNewAddress) {
      const errors = validateAddress(newAddress);
      setNewAddressErrors(errors);
      if (hasErrors(errors)) return;
    } else if (!chosen) {
      setError("Choose where the driver should collect your cocoa.");
      return;
    }

    let createdAddress = false;
    try {
      let pickupPayload: SavePickupLocationInput;
      if (usingNewAddress) {
        const { address } = await addressMutation.mutateAsync(trimAddress(newAddress));
        createdAddress = true;
        setChosenAddressId(address.id);
        pickupPayload = {
          pickupLocation: address.address,
          pickupLatitude: address.latitude,
          pickupLongitude: address.longitude,
          pickupMapsUrl: address.mapsUrl,
        };
      } else {
        pickupPayload = {
          pickupLocation: chosen!.address,
          pickupLatitude: chosen!.latitude,
          pickupLongitude: chosen!.longitude,
          pickupMapsUrl: chosen!.mapsUrl,
        };
      }
      await pickupMutation.mutateAsync(pickupPayload);
      setChanging(false);
      setSaved(true);
      const details = { is_update: isUpdate, pickup_address: usingNewAddress ? "new" : "saved" };
      posthog?.capture("pickup_location_saved", details);
      posthogLogger.info("pickup location saved", { operation: "pickup_location_save", ...details });
    } catch (saveError) {
      const msg = actionErrorMessage(saveError, "Could not save your pickup location.");
      setError(
        createdAddress
          ? `Your new address was saved, but this deal could not be updated: ${msg}`
          : msg,
      );
    }
  }

  const usingNewAddress = chosenAddressId === NEW_ADDRESS;

  const showDate = Boolean(deal.pickupScheduledOn && !deal.collectedOn);
  const addressHeader = (
    <View style={styles.header}>
      <ThemedText type="label" themeColor="textSecondary">
        {showDate ? "PICKUP ADDRESS" : "PICKUP"}
      </ThemedText>
      {editable && deal.pickupLocation ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          disabled={addressResult.isLoading}
          onPress={startChanging}
        >
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Change
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={styles.wrap}>
      {showDate ? (
        <>
          <ThemedText type="label" themeColor="textSecondary">
            PICKUP ON
          </ThemedText>
          <ThemedText type="smallBold">{formatDateInWords(deal.pickupScheduledOn!)}</ThemedText>
          <DealReschedule deal={deal} />
        </>
      ) : null}

      {addressHeader}

      <ThemedText type="small" themeColor={deal.pickupLocation ? "text" : "textSecondary"}>
        {deal.pickupLocation ?? "Add a pickup address so we can schedule the driver."}
      </ThemedText>

      {editable && !deal.pickupLocation ? (
        <Button
          label="Add pickup address"
          variant="accent"
          loading={addressResult.isLoading}
          onPress={startChanging}
        />
      ) : null}

      {saved ? (
        <ThemedText type="small" style={{ color: theme.accent }}>
          Pickup address updated.
        </ThemedText>
      ) : null}

      {editable ? (
        <AppBottomSheet
          open={changing}
          onClose={() => setChanging(false)}
          dismissible={!saving}
          title={deal.pickupLocation ? "Change pickup address" : "Add pickup address"}
          subtitle={
            deal.dispatch
              ? `Driver ${deal.dispatch.driverName} is already assigned. Saving a new address will notify the buying team to update them.`
              : "The driver collects your cocoa from this address."
          }
          detents={PICKUP_SHEET_DETENTS}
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
                onPress={() => setChanging(false)}
              />
              <Button
                label="Save address"
                style={styles.flex}
                loading={saving}
                onPress={() => void submit()}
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
            {addressesError && !addressResult.data ? (
              <View style={styles.wrap}>
                <ThemedText type="small" themeColor="textSecondary">
                  {addressesError}
                </ThemedText>
                <Button
                  label="Retry"
                  variant="outline"
                  loading={addressResult.isFetching}
                  onPress={() => void addressResult.refetch()}
                />
              </View>
            ) : addresses.length > 0 ? (
              <AddressPicker
                addresses={addresses}
                selectedId={chosenAddressId}
                onSelect={handleSelectAddress}
                allowNew
                disabled={saving}
              />
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                Add the address the driver should come to. We&apos;ll save it for next time.
              </ThemedText>
            )}
            {!(addressesError && !addressResult.data) && usingNewAddress ? (
              <AddressFields
                value={newAddress}
                onChange={(value, changed) => {
                  setNewAddress(value);
                  setNewAddressErrors((current) => ({ ...current, [changed]: undefined }));
                }}
                errors={newAddressErrors}
                disabled={saving}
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
  scroll: { flex: 1 },
  sheetBody: {
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
    gap: Space.four,
  },
  actions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

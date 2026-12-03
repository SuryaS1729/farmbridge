import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  AddressFields,
  emptyAddress,
  trimAddress,
  validateAddress,
  type AddressFieldErrors,
} from "@/components/address-fields";
import { AddressPicker, NEW_ADDRESS } from "@/components/address-picker";
import { FieldError } from "@/components/form-errors";
import { Button } from "@/components/ui/button";
import { ThemedText } from "@/components/themed-text";
import { Space } from "@/constants/theme";
import type { FarmerDeal } from "@/lib/deals";
import { createAddress, savePickupLocation, type AddressInput } from "@/lib/farmbridge-api";
import { posthog, posthogLogger } from "@/lib/posthog";
import { actionErrorMessage, addressesQuery, queryKeys, quotesQuery } from "@/lib/queries";

/** Where the driver goes. The farmer can choose or change it until the cocoa is collected. */
export function DealPickupAddress({ deal }: { deal: FarmerDeal }) {
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [chosenAddressId, setChosenAddressId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Filled in when the farmer picks "Use a new address".
  const [newAddress, setNewAddress] = useState<AddressInput>(emptyAddress);
  const [newAddressErrors, setNewAddressErrors] = useState<AddressFieldErrors>({});

  const addressResult = useQuery(addressesQuery);
  const addresses = addressResult.data?.addresses ?? [];
  const editable = deal.dealStatus === "open" && !deal.collectedOn;

  const pickupMutation = useMutation({
    mutationFn: (pickupLocation: string) => savePickupLocation(deal.dealId, pickupLocation),
    // The API returns the saved location, so update the cached quote directly; no refetch needed.
    onSuccess: (result) => {
      // quotesQuery.queryKey carries the data type, so `current` is typed.
      queryClient.setQueryData(quotesQuery.queryKey, (current) =>
        current && {
          ...current,
          offers: current.offers.map((quote) =>
            quote.dealId === deal.dealId ? { ...quote, pickupLocation: result.pickupLocation } : quote,
          ),
        },
      );
    },
  });
  // A typed-in address is saved to the farmer's list first, like on the quote form.
  const addressMutation = useMutation({
    mutationFn: createAddress,
    onSuccess: ({ address }) => {
      queryClient.setQueryData(addressesQuery.queryKey, (current) =>
        current && { ...current, addresses: [...current.addresses, address] },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.addresses });
    },
  });
  const saving = addressMutation.isPending || pickupMutation.isPending;

  function startChanging() {
    setError(null);
    setSaved(false);
    setNewAddress(emptyAddress);
    setNewAddressErrors({});
    const current = addresses.find((a) => a.address === deal.pickupLocation)
      ?? addresses.find((a) => a.isDefault)
      ?? addresses[0];
    // With no saved addresses, go straight to typing a new one.
    setChosenAddressId(current?.id ?? NEW_ADDRESS);
    setChanging(true);
  }

  async function submit() {
    const usingNewAddress = chosenAddressId === NEW_ADDRESS;
    const chosen = addresses.find((a) => a.id === chosenAddressId);
    const isUpdate = Boolean(deal.pickupLocation);
    setError(null);
    if (usingNewAddress) {
      const errors = validateAddress(newAddress);
      setNewAddressErrors(errors);
      if (errors.label || errors.address) return;
    } else if (!chosen) {
      setError("Choose where the driver should collect your cocoa.");
      return;
    }

    try {
      let pickupLocation: string;
      if (usingNewAddress) {
        const { address } = await addressMutation.mutateAsync(trimAddress(newAddress));
        // Now saved: select it, so a retry after a failed deal update doesn't save it twice.
        setChosenAddressId(address.id);
        pickupLocation = address.address;
      } else {
        pickupLocation = chosen!.address;
      }
      await pickupMutation.mutateAsync(pickupLocation);
      setChanging(false);
      setSaved(true);
      const details = { is_update: isUpdate, pickup_address: usingNewAddress ? "new" : "saved" };
      posthog?.capture("pickup_location_saved", details);
      posthogLogger.info("pickup location saved", { operation: "pickup_location_save", ...details });
    } catch (saveError) {
      setError(actionErrorMessage(saveError, "Could not save your pickup location."));
    }
  }

  return (
    <View style={styles.wrap}>
      <ThemedText type="label" themeColor="textSecondary">PICKUP ADDRESS</ThemedText>
      <ThemedText themeColor={deal.pickupLocation ? "text" : "textSecondary"}>
        {deal.pickupLocation ?? "No pickup address yet."}
      </ThemedText>

      {!editable ? null : changing ? (
        <>
          <AddressPicker
            addresses={addresses}
            selectedId={chosenAddressId}
            onSelect={(id) => {
              setChosenAddressId(id);
              setError(null);
            }}
            allowNew
            disabled={saving}
          />
          {chosenAddressId === NEW_ADDRESS ? (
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
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="outline"
              style={styles.flex}
              disabled={saving}
              onPress={() => setChanging(false)}
            />
            <Button label="Use this address" style={styles.flex} loading={saving} onPress={() => void submit()} />
          </View>
        </>
      ) : (
        <Button
          label={deal.pickupLocation ? "Change pickup address" : "Choose pickup address"}
          variant={deal.pickupLocation ? "outline" : "accent"}
          // Wait for the saved addresses, or the farmer would be asked to type one they already have.
          loading={addressResult.isLoading}
          onPress={startChanging}
        />
      )}
      {saved ? (
        <ThemedText type="small" themeColor="textSecondary">
          Pickup address updated. The buying team will send the driver there.
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.three },
  actions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
});

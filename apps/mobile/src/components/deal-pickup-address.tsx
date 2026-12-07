import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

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
import { useTheme } from "@/hooks/use-theme";
import type { FarmerDeal } from "@/lib/deals";
import { createAddress, formatDateForIndia, savePickupLocation, type AddressInput } from "@/lib/farmbridge-api";
import { posthog, posthogLogger } from "@/lib/posthog";
import { actionErrorMessage, addressesQuery, queryKeys, quotesQuery } from "@/lib/queries";

/** Where the driver goes. Compact inline edit until the cocoa is collected. */
export function DealPickupAddress({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [chosenAddressId, setChosenAddressId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [newAddress, setNewAddress] = useState<AddressInput>(emptyAddress);
  const [newAddressErrors, setNewAddressErrors] = useState<AddressFieldErrors>({});

  const addressResult = useQuery(addressesQuery);
  const addresses = addressResult.data?.addresses ?? [];
  const editable = deal.dealStatus === "open" && !deal.collectedOn;

  const pickupMutation = useMutation({
    mutationFn: (pickupLocation: string) => savePickupLocation(deal.dealId, pickupLocation),
    onSuccess: (result) => {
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
      <View style={styles.header}>
        <ThemedText type="label" themeColor="textSecondary">PICKUP</ThemedText>
        {editable && !changing && deal.pickupLocation ? (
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

      {deal.pickupScheduledOn && !deal.collectedOn ? (
        <ThemedText type="smallBold">
          Scheduled for {formatDateForIndia(deal.pickupScheduledOn)}
        </ThemedText>
      ) : null}

      <ThemedText type="small" themeColor={deal.pickupLocation ? "text" : "textSecondary"}>
        {deal.pickupLocation ?? "Add a pickup address so we can schedule the driver."}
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
            <Button label="Save address" style={styles.flex} loading={saving} onPress={() => void submit()} />
          </View>
        </>
      ) : !deal.pickupLocation ? (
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.two },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Space.two },
  actions: { flexDirection: "row", gap: Space.three, marginTop: Space.one },
  flex: { flex: 1 },
});

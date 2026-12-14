import * as Linking from "expo-linking";
import * as Location from "expo-location";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from "react-native";

import { FieldError, type FieldErrors } from "@/components/form-errors";
import { enterKeyProps } from "@/components/ui/form-keyboard-toolbar";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { AddressInput } from "@/lib/farmbridge-api";

export const emptyAddress: AddressInput = {
  label: "Home",
  address: "",
  latitude: null,
  longitude: null,
  mapsUrl: null,
};

export type AddressFieldErrors = FieldErrors<keyof AddressInput>;

const ALLOWED_MAPS_HOSTS = new Set([
  "maps.google.com",
  "www.google.com",
  "google.com",
  "maps.app.goo.gl",
  "goo.gl",
]);

function isValidGoogleMapsUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MAPS_HOSTS.has(host)) return false;
  if (host === "www.google.com" || host === "google.com") {
    return parsed.pathname.startsWith("/maps");
  }
  if (host === "goo.gl") {
    return parsed.pathname.startsWith("/maps");
  }
  return true;
}

/** Mirrors the API rules so farmers see problems before sending. One message per field. */
export function validateAddress(input: AddressInput): AddressFieldErrors {
  const label = input.label.trim();
  const address = input.address.trim();
  const mapsUrl = typeof input.mapsUrl === "string" ? input.mapsUrl.trim() : "";
  const errors: AddressFieldErrors = {};
  if (label.length < 1) errors.label = "Give this address a short name, like Home.";
  else if (label.length > 40) errors.label = "Keep the address name to 40 characters or fewer.";
  if (address.length < 5) errors.address = "Enter the address with a landmark, at least 5 characters.";
  else if (address.length > 500) errors.address = "Keep the address to 500 characters or fewer.";
  if (mapsUrl && (mapsUrl.length < 10 || mapsUrl.length > 500 || !isValidGoogleMapsUrl(mapsUrl))) {
    errors.mapsUrl = "Paste a valid Google Maps link (e.g. https://maps.app.goo.gl/...).";
  }
  return errors;
}

export function trimAddress(input: AddressInput): AddressInput {
  const latitude =
    input.latitude !== undefined && input.latitude !== null && String(input.latitude).trim()
      ? String(input.latitude).trim()
      : null;
  const longitude =
    input.longitude !== undefined && input.longitude !== null && String(input.longitude).trim()
      ? String(input.longitude).trim()
      : null;
  const mapsUrl = typeof input.mapsUrl === "string" && input.mapsUrl.trim() ? input.mapsUrl.trim() : null;
  return {
    label: input.label.trim(),
    address: input.address.trim(),
    latitude: latitude && longitude ? latitude : null,
    longitude: latitude && longitude ? longitude : null,
    mapsUrl,
  };
}

export function AddressFields({
  value,
  onChange,
  disabled = false,
  errors = {},
}: {
  value: AddressInput;
  /** Also receives which field changed, so the caller can clear that field's error. */
  onChange: (value: AddressInput, changed: keyof AddressInput) => void;
  disabled?: boolean;
  errors?: AddressFieldErrors;
}) {
  const theme = useTheme();
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const inputColors = {
    color: theme.text,
    backgroundColor: theme.backgroundElement,
    borderColor: theme.border,
  };

  const hasPin = Boolean(value.latitude && value.longitude);
  const pinMapsLink = hasPin
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${value.latitude},${value.longitude}`,
      )}`
    : null;

  async function pinCurrentLocation() {
    if (disabled || locating) return;
    setLocationError(null);
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setLocationError("Location permission was denied. You can enable it in Settings or paste a Google Maps link below.");
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const latitude = position.coords.latitude.toFixed(6);
      const longitude = position.coords.longitude.toFixed(6);
      onChange({ ...value, latitude, longitude }, "latitude");
    } catch {
      setLocationError("Could not read your GPS location right now. Try moving outdoors or paste a Google Maps link.");
    } finally {
      setLocating(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.field}>
        <ThemedText type="label" themeColor="textSecondary">
          ADDRESS NAME
        </ThemedText>
        <TextInput
          value={value.label}
          onChangeText={(label) => onChange({ ...value, label }, "label")}
          placeholder="Home, Drying yard, Farm…"
          placeholderTextColor={theme.textSecondary}
          maxLength={40}
          editable={!disabled}
          // Enter moves on to the address text, keeping the keyboard open.
          {...enterKeyProps("next")}
          style={[styles.input, inputColors, errors.label ? { borderColor: theme.danger } : null]}
          accessibilityLabel="Address name"
        />
        <FieldError message={errors.label} />
      </View>

      <View style={styles.field}>
        <ThemedText type="label" themeColor="textSecondary">
          PICKUP ADDRESS
        </ThemedText>
        <TextInput
          value={value.address}
          onChangeText={(address) => onChange({ ...value, address }, "address")}
          placeholder="Village, landmark, and directions the driver can follow"
          placeholderTextColor={theme.textSecondary}
          multiline
          textAlignVertical="top"
          maxLength={500}
          editable={!disabled}
          style={[
            styles.input,
            styles.multiline,
            inputColors,
            errors.address ? { borderColor: theme.danger } : null,
          ]}
          accessibilityLabel="Pickup address"
        />
        <FieldError message={errors.address} />
      </View>

      <View style={styles.field}>
        <ThemedText type="label" themeColor="textSecondary">
          MAP PIN FOR DRIVER (OPTIONAL)
        </ThemedText>

        {hasPin ? (
          <View
            style={[
              styles.pinCard,
              { backgroundColor: theme.accentCard, borderColor: theme.border },
            ]}
          >
            <View style={styles.pinHeader}>
              <View style={styles.pinTitleRow}>
                <Icon name="place" size={18} color={theme.accent} />
                <ThemedText type="smallBold">GPS location pinned</ThemedText>
              </View>
              <ThemedText style={styles.coordsText} themeColor="textSecondary">
                {Number(value.latitude).toFixed(4)}, {Number(value.longitude).toFixed(4)}
              </ThemedText>
            </View>
            <View style={styles.pinActions}>
              {pinMapsLink ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => void Linking.openURL(pinMapsLink)}
                >
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    Check in Maps
                  </ThemedText>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                disabled={disabled || locating}
                onPress={() => void pinCurrentLocation()}
              >
                <ThemedText type="smallBold" themeColor="textSecondary">
                  {locating ? "Updating…" : "Update pin"}
                </ThemedText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                disabled={disabled || locating}
                onPress={() => onChange({ ...value, latitude: null, longitude: null }, "latitude")}
              >
                <ThemedText type="smallBold" style={{ color: theme.danger }}>
                  Remove
                </ThemedText>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={disabled || locating}
            onPress={() => void pinCurrentLocation()}
            style={({ pressed }) => [
              styles.pinButton,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              pressed && styles.pressed,
              (disabled || locating) && styles.disabled,
            ]}
          >
            {locating ? (
              <ActivityIndicator size="small" color={theme.accent} />
            ) : (
              <Icon name="myLocation" size={18} color={theme.accent} />
            )}
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {locating ? "Getting GPS location…" : "Pin my current location"}
            </ThemedText>
          </Pressable>
        )}

        {locationError ? <FieldError message={locationError} /> : null}

        <TextInput
          value={value.mapsUrl ?? ""}
          onChangeText={(mapsUrl) => onChange({ ...value, mapsUrl: mapsUrl || null }, "mapsUrl")}
          placeholder="Or paste a Google Maps link (optional)"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={500}
          editable={!disabled}
          style={[styles.input, inputColors, errors.mapsUrl ? { borderColor: theme.danger } : null]}
          accessibilityLabel="Google Maps link"
        />
        <FieldError message={errors.mapsUrl} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.three },
  field: { gap: Space.two },
  input: {
    minHeight: 50,
    paddingHorizontal: Space.three,
    borderWidth: 1,
    borderRadius: Radius.control,
    fontFamily: Fonts?.sans,
    fontSize: 16,
  },
  multiline: {
    minHeight: 96,
    paddingTop: Space.three,
    paddingBottom: Space.three,
    lineHeight: 22,
  },
  pinButton: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Space.two,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Space.three,
  },
  pinCard: {
    borderWidth: 1,
    borderRadius: Radius.control,
    padding: Space.three,
    gap: Space.two,
  },
  pinHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  pinTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one + 2,
  },
  coordsText: {
    fontFamily: Fonts?.mono,
    fontSize: 11,
    lineHeight: 15,
    fontVariant: ["tabular-nums"],
  },
  pinActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Space.four,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.55 },
});

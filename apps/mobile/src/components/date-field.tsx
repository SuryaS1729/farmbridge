import DateTimePicker from "@expo/ui/community/datetime-picker";
import { createElement, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View, type HostInstance } from "react-native";

import { FieldError } from "@/components/form-errors";
import { ThemedText } from "@/components/themed-text";
import { AppBottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Radius, Space } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";
import { formatDateForIndia } from "@/lib/farmbridge-api";

/** `YYYY-MM-DD` as a local Date at midnight, or undefined if malformed. */
function isoToLocalDate(iso: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return undefined;
  }
  return date;
}

/** The picked Date's local calendar day as `YYYY-MM-DD`. */
function localDateToIso(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * A field that opens the phone's own calendar instead of asking for typed dates.
 * Android shows the Material date dialog; iOS opens a calendar under the field.
 * Values are ISO `YYYY-MM-DD` ("" when nothing is chosen) and shown as DD-MM-YYYY.
 */
export function DateField({
  label,
  value,
  onChange,
  minimumDate,
  placeholder = "Choose a date",
  error,
  fieldRef,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  /** ISO `YYYY-MM-DD`; earlier days can't be picked. */
  minimumDate?: string;
  placeholder?: string;
  error?: string;
  fieldRef?: (node: HostInstance | null) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  function choose(iso: string) {
    setOpen(false);
    onChange(iso);
  }

  return (
    <View ref={fieldRef} style={styles.field}>
      <ThemedText type="label" themeColor="textSecondary">
        {label}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDateForIndia(value) : "not chosen"}`}
        accessibilityHint="Opens a calendar"
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => [
          styles.input,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: error ? theme.danger : open ? theme.text : theme.border,
          },
          pressed && styles.pressed,
        ]}
      >
        <ThemedText
          style={styles.value}
          themeColor={value ? "text" : "textSecondary"}
        >
          {value ? formatDateForIndia(value) : placeholder}
        </ThemedText>
        <Icon name="calendar" size={20} color={theme.textSecondary} />
      </Pressable>

      <DatePicker
        open={open}
        value={value}
        minimumDate={minimumDate}
        onChoose={choose}
        onClose={() => setOpen(false)}
      />

      <FieldError message={error} />
    </View>
  );
}

/**
 * The phone's own date picker, shown while `open`: Android's Material dialog, or on iOS a
 * calendar in a bottom sheet so it never pushes the form below it off-screen.
 * Picking a day calls onChoose (ISO `YYYY-MM-DD`); the parent closes it.
 */
export function DatePicker({
  open,
  value,
  minimumDate,
  title = "Choose a date",
  onChoose,
  onClose,
}: {
  open: boolean;
  /** ISO `YYYY-MM-DD`, or "" for none yet. */
  value: string;
  /** ISO `YYYY-MM-DD`; earlier days can't be picked. */
  minimumDate?: string;
  /** Sheet title on iOS and web. */
  title?: string;
  onChoose: (iso: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const scheme = useColorScheme();

  const minimum = minimumDate ? isoToLocalDate(minimumDate) : undefined;
  // The picker needs a date to start from: the chosen one, else the earliest allowed, else today.
  const initialDate = (value ? isoToLocalDate(value) : undefined) ?? minimum ?? new Date();
  const [draftDate, setDraftDate] = useState<Date>(initialDate);

  // Sync the draft date each time the sheet opens so it always reflects the latest prop.
  useEffect(() => {
    if (!open) return;
    setDraftDate((value ? isoToLocalDate(value) : undefined) ?? (minimumDate ? isoToLocalDate(minimumDate) : undefined) ?? new Date());
  }, [open, value, minimumDate]);

  if (Platform.OS === "android") {
    if (!open) return null;
    // Opens as a dialog when mounted; unmounting on choose or cancel closes it.
    return (
      <DateTimePicker
        value={initialDate}
        mode="date"
        presentation="dialog"
        minimumDate={minimum}
        accentColor={theme.accent}
        themeVariant={scheme === "dark" ? "dark" : "light"}
        positiveButton={{ label: "Choose" }}
        negativeButton={{ label: "Cancel" }}
        onValueChange={(_event, date) => onChoose(localDateToIso(date))}
        onDismiss={onClose}
      />
    );
  }

  if (Platform.OS === "web") {
    const draftIso = localDateToIso(draftDate);
    return (
      <AppBottomSheet
        open={open}
        onClose={onClose}
        title={title}
        footer={
          <Button
            label="Choose date"
            onPress={() => onChoose(draftIso)}
          />
        }
      >
        <View style={styles.webPicker}>
          {createElement("input", {
            type: "date",
            value: draftIso,
            min: minimumDate,
            onChange: (event: { target: { value: string } }) => {
              const parsed = isoToLocalDate(event.target.value);
              if (parsed) setDraftDate(parsed);
            },
            style: {
              width: "100%",
              minHeight: 48,
              padding: "10px 12px",
              fontSize: 17,
              borderRadius: Radius.control,
              border: `1px solid ${theme.border}`,
              backgroundColor: theme.backgroundElement,
              color: theme.text,
              colorScheme: scheme === "dark" ? "dark" : "light",
            },
          })}
        </View>
      </AppBottomSheet>
    );
  }

  // On iOS, present the inline calendar inside a bottom sheet with an explicit confirm button.
  // Confirming on button press lets the farmer browse months/years and pick the pre-selected day.
  return (
    <AppBottomSheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Button
          label={`Choose ${formatDateForIndia(localDateToIso(draftDate))}`}
          onPress={() => onChoose(localDateToIso(draftDate))}
        />
      }
    >
      <View style={styles.sheetCalendar}>
        <DateTimePicker
          value={draftDate}
          mode="date"
          display="inline"
          minimumDate={minimum}
          accentColor={theme.accent}
          themeVariant={scheme === "dark" ? "dark" : "light"}
          onValueChange={(_event, date) => setDraftDate(date)}
        />
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  field: { gap: Space.two },
  input: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
    paddingHorizontal: Space.three,
    borderWidth: 1,
    borderRadius: Radius.control,
  },
  value: { fontSize: 17 },
  pressed: { opacity: 0.7 },
  sheetCalendar: {
    paddingHorizontal: Space.three,
    paddingBottom: Space.two,
  },
  webPicker: {
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
  },
});

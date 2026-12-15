import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { DateField } from "@/components/date-field";
import { FieldError } from "@/components/form-errors";
import { ThemedText } from "@/components/themed-text";
import { AppBottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FORM_KEYBOARD_BOTTOM_OFFSET } from "@/components/ui/form-keyboard-toolbar";
import { Icon } from "@/components/ui/icon";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { FarmerDeal } from "@/lib/deals";
import {
  formatDateForIndia,
  requestPickupReschedule,
  todayInIndia,
  withdrawPickupReschedule,
} from "@/lib/farmbridge-api";
import { actionErrorMessage, queryKeys, quotesQuery } from "@/lib/queries";

const RESCHEDULE_SHEET_DETENTS = ["62%", "88%"] as const;

/** Lets a farmer request a new pickup date (or withdraw a pending request) before collection. */
export function DealReschedule({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [requestedDate, setRequestedDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const req = deal.rescheduleRequest;
  const editable = deal.dealStatus === "open" && !deal.collectedOn && Boolean(deal.pickupScheduledOn);

  const requestMutation = useMutation({
    mutationFn: () =>
      requestPickupReschedule(deal.dealId, {
        requestedPickupDate: requestedDate,
        reason: reason.trim() || null,
      }),
    onSuccess: ({ rescheduleRequest }) => {
      queryClient.setQueryData(quotesQuery.queryKey, (current) =>
        current && {
          ...current,
          offers: current.offers.map((quote) =>
            quote.dealId === deal.dealId ? { ...quote, rescheduleRequest } : quote,
          ),
        },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.quotes });
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: () => withdrawPickupReschedule(deal.dealId),
    onSuccess: () => {
      queryClient.setQueryData(quotesQuery.queryKey, (current) =>
        current && {
          ...current,
          offers: current.offers.map((quote) =>
            quote.dealId === deal.dealId ? { ...quote, rescheduleRequest: null } : quote,
          ),
        },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.quotes });
    },
  });

  if (!editable) return null;

  const today = todayInIndia();

  function openSheet() {
    setError(null);
    setRequestedDate("");
    setReason("");
    setOpen(true);
  }

  async function submitRequest() {
    if (!requestedDate) {
      setError("Choose the new pickup date you want.");
      return;
    }
    if (requestedDate < today) {
      setError("Choose today or a later date.");
      return;
    }
    if (requestedDate === deal.pickupScheduledOn) {
      setError("That is already your scheduled pickup date. Pick a different date.");
      return;
    }
    setError(null);
    try {
      await requestMutation.mutateAsync();
      setOpen(false);
    } catch (err) {
      setError(actionErrorMessage(err, "Could not send your reschedule request."));
    }
  }

  async function withdraw() {
    setWithdrawError(null);
    try {
      await withdrawMutation.mutateAsync();
    } catch (err) {
      setWithdrawError(actionErrorMessage(err, "Could not withdraw your request."));
    }
  }

  return (
    <View style={styles.wrap}>
      {req?.status === "pending" ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: theme.backgroundSubtle, borderColor: theme.border },
          ]}
        >
          <View style={styles.noticeHeader}>
            <Icon name="calendar" size={16} color={theme.accent} />
            <ThemedText type="smallBold" style={styles.noticeTitle}>
              Reschedule requested for {formatDateForIndia(req.requestedPickupDate)}
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Waiting for the buying team to confirm.
          </ThemedText>
          {req.reason ? (
            <ThemedText type="small" themeColor="textSecondary">
              Your reason: {req.reason}
            </ThemedText>
          ) : null}
          {withdrawError ? <FieldError message={withdrawError} /> : null}
          <Pressable
            accessibilityRole="button"
            disabled={withdrawMutation.isPending}
            onPress={() => void withdraw()}
            style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed]}
          >
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              {withdrawMutation.isPending ? "Withdrawing…" : "Withdraw request"}
            </ThemedText>
          </Pressable>
        </View>
      ) : (
        <>
          {req?.status === "declined" && req.currentPickupDate === deal.pickupScheduledOn ? (
            <View
              style={[
                styles.noticeBox,
                { backgroundColor: theme.backgroundSubtle, borderColor: theme.border },
              ]}
            >
              <ThemedText type="smallBold">
                Request for {formatDateForIndia(req.requestedPickupDate)} was declined
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {req.adminNote ?? `Pickup stays on ${formatDateForIndia(deal.pickupScheduledOn!)}.`}
              </ThemedText>
            </View>
          ) : req?.status === "approved" &&
            req.approvedPickupDate &&
            req.approvedPickupDate === deal.pickupScheduledOn ? (
            <View
              style={[
                styles.noticeBox,
                { backgroundColor: theme.accentCard, borderColor: theme.border },
              ]}
            >
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                Rescheduled to {formatDateForIndia(req.approvedPickupDate)}
              </ThemedText>
              {req.adminNote ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {req.adminNote}
                </ThemedText>
              ) : null}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={openSheet}
            style={({ pressed }) => [
              styles.requestButton,
              { borderColor: theme.border, backgroundColor: theme.backgroundSubtle },
              pressed && styles.pressed,
            ]}
          >
            <Icon name="calendar" size={16} color={theme.accent} />
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Request a different pickup date
            </ThemedText>
          </Pressable>
        </>
      )}

      <AppBottomSheet
        open={open}
        onClose={() => setOpen(false)}
        dismissible={!requestMutation.isPending}
        title="Request new pickup date"
        subtitle={
          deal.dispatch
            ? `Driver ${deal.dispatch.driverName} is already assigned for ${formatDateForIndia(deal.pickupScheduledOn!)}. The buying team will review your request.`
            : `Currently scheduled for ${formatDateForIndia(deal.pickupScheduledOn!)}.`
        }
        detents={RESCHEDULE_SHEET_DETENTS}
        keyboardToolbar={open}
        footer={
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="outline"
              style={styles.flex}
              disabled={requestMutation.isPending}
              onPress={() => setOpen(false)}
            />
            <Button
              label="Send request"
              style={styles.flex}
              loading={requestMutation.isPending}
              onPress={() => void submitRequest()}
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
          <DateField
            label="PREFERRED PICKUP DATE"
            value={requestedDate}
            minimumDate={today}
            placeholder="Choose a new date"
            onChange={(iso) => {
              setRequestedDate(iso);
              setError(null);
            }}
          />

          <View style={styles.field}>
            <ThemedText type="label" themeColor="textSecondary">
              REASON (OPTIONAL)
            </ThemedText>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Heavy rain today, cocoa needs one more day to dry"
              placeholderTextColor={theme.textSecondary}
              multiline
              textAlignVertical="top"
              maxLength={500}
              editable={!requestMutation.isPending}
              style={[
                styles.reasonInput,
                {
                  color: theme.text,
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.border,
                },
              ]}
              accessibilityLabel="Reason for rescheduling"
            />
          </View>

          {error ? <FieldError message={error} /> : null}
        </KeyboardAwareScrollView>
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.two },
  noticeBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    padding: Space.three,
    gap: Space.one,
  },
  noticeHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.two,
  },
  noticeTitle: { flex: 1 },
  inlineAction: {
    alignSelf: "flex-start",
    paddingTop: Space.one,
  },
  requestButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Space.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingVertical: Space.two + 2,
    paddingHorizontal: Space.three,
  },
  scroll: { flex: 1 },
  sheetBody: {
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
    gap: Space.four,
  },
  field: { gap: Space.two },
  reasonInput: {
    minHeight: 88,
    paddingHorizontal: Space.three,
    paddingTop: Space.three,
    paddingBottom: Space.three,
    borderWidth: 1,
    borderRadius: Radius.control,
    fontFamily: Fonts?.sans,
    fontSize: 16,
    lineHeight: 22,
  },
  actions: { flexDirection: "row", gap: Space.three },
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
});

import { StyleSheet, View } from "react-native";

import { DetailRow } from "@/components/detail-row";
import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { partlyAccepted, paymentMethodLabel, type FarmerDeal } from "@/lib/deals";
import { formatDateForIndia, formatQuantity, formatRupeeAmount } from "@/lib/farmbridge-api";

/**
 * Payment breakdown and transfer history once a deal has been inspected.
 * Keeps copy tight: amounts, any partial-acceptance note, and each transfer with its ref.
 */
export function DealPayments({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  if (!deal.payableAmount) return null;

  const partial = partlyAccepted(deal);
  const accepted =
    deal.acceptedWeightQuintals && deal.acceptedWeightKg
      ? formatQuantity(deal.acceptedWeightQuintals, deal.acceptedWeightKg)
      : null;
  const outstanding =
    deal.outstandingAmount && Number(deal.outstandingAmount) > 0 ? deal.outstandingAmount : null;
  const showBalance = deal.paymentStatus === "part_paid";

  // Nothing extra to show beyond the hero total if unpaid with full acceptance and no payments yet.
  const hasDetails =
    showBalance ||
    partial ||
    deal.payments.length > 0;

  if (!hasDetails) return null;

  return (
    <Card style={styles.card}>
      <ThemedText type="label" themeColor="textSecondary">
        {deal.payments.length > 0 ? "PAYMENTS" : "INSPECTION"}
      </ThemedText>

      {showBalance || (partial && accepted) ? (
        <View>
          {partial && accepted && deal.collectedWeightQuintals && deal.collectedWeightKg ? (
            <DetailRow
              label="Accepted"
              value={`${accepted} of ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)}`}
            />
          ) : null}
          {showBalance ? (
            <>
              <DetailRow label="Paid so far" value={formatRupeeAmount(deal.paidAmount)} />
              {outstanding ? <DetailRow label="Remaining" value={formatRupeeAmount(outstanding)} /> : null}
            </>
          ) : null}
        </View>
      ) : null}

      {partial && deal.inspectionNotes ? (
        <View style={[styles.note, { backgroundColor: theme.backgroundSubtle, borderColor: theme.border }]}>
          <ThemedText type="label" themeColor="textSecondary">INSPECTION NOTE</ThemedText>
          <ThemedText type="small">{deal.inspectionNotes}</ThemedText>
        </View>
      ) : null}

      {deal.payments.length > 0 ? (
        <View>
          {deal.payments.map((payment, index) => (
            <View
              key={payment.id}
              accessible
              accessibilityLabel={`${formatRupeeAmount(payment.amount)} by ${paymentMethodLabel(payment.method)} on ${formatDateForIndia(payment.paidOn)}${payment.reference ? `, reference ${payment.reference}` : ""}`}
              style={[
                styles.payment,
                index < deal.payments.length - 1 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                },
              ]}
            >
              <View style={styles.paymentText}>
                <ThemedText type="smallBold">{formatDateForIndia(payment.paidOn)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" selectable={Boolean(payment.reference)}>
                  {paymentMethodLabel(payment.method)}
                  {payment.reference ? ` · Ref ${payment.reference}` : ""}
                </ThemedText>
              </View>
              <ThemedText type="figure">{formatRupeeAmount(payment.amount)}</ThemedText>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.three },
  note: {
    gap: Space.one,
    padding: Space.three,
    borderRadius: Radius.control,
    borderWidth: StyleSheet.hairlineWidth,
  },
  payment: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
    paddingVertical: Space.two,
  },
  paymentText: { flex: 1, gap: Space.half },
});

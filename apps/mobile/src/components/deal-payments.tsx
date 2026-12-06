import { StyleSheet, View } from "react-native";

import { DetailRow } from "@/components/detail-row";
import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/themed-text";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { partlyAccepted, paymentMethodLabel, type FarmerDeal } from "@/lib/deals";
import { formatDateForIndia, formatQuantity, formatRupeeAmount } from "@/lib/farmbridge-api";

/**
 * What the buying team owes for a deal and what it has paid, once the cocoa is inspected:
 * the accepted weight (with the team's notes if some was turned down), the amounts, and
 * each payment with its date, method and bank reference.
 */
export function DealPayments({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  if (!deal.payableAmount) return null;

  const partial = partlyAccepted(deal);
  const accepted =
    deal.acceptedWeightQuintals && deal.acceptedWeightKg
      ? formatQuantity(deal.acceptedWeightQuintals, deal.acceptedWeightKg)
      : null;
  const outstanding = deal.outstandingAmount && deal.outstandingAmount !== "0.00" ? deal.outstandingAmount : null;

  return (
    <Card style={styles.card}>
      <ThemedText type="label" themeColor="textSecondary">PAYMENT</ThemedText>
      <View>
        {accepted ? (
          <DetailRow
            label="Accepted"
            value={
              partial && deal.collectedWeightQuintals && deal.collectedWeightKg
                ? `${accepted} of ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)}`
                : accepted
            }
          />
        ) : null}
        <DetailRow label="Amount owed" value={formatRupeeAmount(deal.payableAmount)} />
        <DetailRow label="Paid" value={formatRupeeAmount(deal.paidAmount)} />
        {outstanding ? <DetailRow label="Still to pay" value={formatRupeeAmount(outstanding)} /> : null}
      </View>

      {partial && deal.inspectionNotes ? (
        <View style={[styles.note, { backgroundColor: theme.backgroundSubtle, borderColor: theme.border }]}>
          <ThemedText type="label" themeColor="textSecondary">FROM THE BUYING TEAM</ThemedText>
          <ThemedText>{deal.inspectionNotes}</ThemedText>
        </View>
      ) : null}

      {deal.payments.length > 0 ? (
        <View style={styles.payments}>
          <ThemedText type="label" themeColor="textSecondary">PAYMENTS RECEIVED</ThemedText>
          {deal.payments.map((payment) => (
            <View
              key={payment.id}
              accessible
              accessibilityLabel={`${formatRupeeAmount(payment.amount)} by ${paymentMethodLabel(payment.method)} on ${formatDateForIndia(payment.paidOn)}`}
              style={[styles.payment, { borderBottomColor: theme.border }]}
            >
              <View style={styles.paymentText}>
                <ThemedText type="smallBold">{formatDateForIndia(payment.paidOn)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {paymentMethodLabel(payment.method)}
                  {payment.reference ? ` · Ref ${payment.reference}` : ""}
                </ThemedText>
              </View>
              <ThemedText type="figure">{formatRupeeAmount(payment.amount)}</ThemedText>
            </View>
          ))}
        </View>
      ) : null}

      <ThemedText type="small" themeColor="textSecondary">
        {outstanding
          ? "Payments go to the bank account in Profile → Payment methods. The reference helps your bank trace a payment."
          : "This deal is fully paid."}
      </ThemedText>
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
  payments: { gap: Space.one },
  payment: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
    paddingVertical: Space.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  paymentText: { flex: 1, gap: Space.half },
});

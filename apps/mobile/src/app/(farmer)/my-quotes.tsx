import { useIsScreenFocused as useIsFocused } from "@/hooks/use-screen-focused";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useTheme } from "@/hooks/use-theme";
import { describeDeal, isDeal } from "@/lib/deals";
import {
  formatDateForIndia,
  formatPricePerKg,
  formatQuantity,
  isOpenQuote,
  todayInIndia,
  type FarmerOffer,
} from "@/lib/farmbridge-api";
import { loadState, POLL_INTERVAL_MS, queryKeys, quotesQuery } from "@/lib/queries";

type EffectiveStatus = FarmerOffer["status"];

function effectiveStatus(quote: FarmerOffer): EffectiveStatus {
  if (
    (quote.status === "pending" || quote.status === "invalid_needs_revision") &&
    new Date(quote.expiresAt).getTime() <= Date.now()
  ) {
    return "expired";
  }
  return quote.status;
}

function statusLabel(status: EffectiveStatus) {
  switch (status) {
    case "pending": return "Pending";
    case "invalid_needs_revision": return "Revise price";
    case "accepted": return "Accepted";
    case "rejected": return "Rejected";
    case "withdrawn": return "Withdrawn";
    case "expired": return "Expired";
  }
}

/** Time in India for an API timestamp, e.g. "10:42 am". */
function formatTimestampTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return "";
  }
}

/** ISO YYYY-MM-DD in India for a timestamp. */
function timestampDateIso(value: string) {
  return todayInIndia(new Date(value));
}

/** Previous calendar day for an ISO YYYY-MM-DD date. */
function previousIsoDate(isoDate: string) {
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms - 86_400_000).toISOString().slice(0, 10);
}

function formatDateHeading(isoDate: string, todayIso: string, yesterdayIso: string) {
  const formatted = formatDateForIndia(isoDate);
  if (isoDate === todayIso) return `TODAY · ${formatted}`;
  if (isoDate === yesterdayIso) return `YESTERDAY · ${formatted}`;
  return formatted;
}

type QuoteDateGroup = {
  dateIso: string;
  heading: string;
  items: FarmerOffer[];
};

function groupQuotesChronologically(quotes: FarmerOffer[]): QuoteDateGroup[] {
  const sorted = [...quotes].sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
  );
  const todayIso = todayInIndia();
  const yesterdayIso = previousIsoDate(todayIso);
  const groups: QuoteDateGroup[] = [];

  for (const quote of sorted) {
    const dateIso = timestampDateIso(quote.submittedAt);
    const current = groups[groups.length - 1];
    if (current && current.dateIso === dateIso) {
      current.items.push(quote);
    } else {
      groups.push({
        dateIso,
        heading: formatDateHeading(dateIso, todayIso, yesterdayIso),
        items: [quote],
      });
    }
  }

  return groups;
}

function CompactDetail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailLine}>
      <ThemedText style={styles.detailLabel} themeColor="textSecondary">{label}</ThemedText>
      <ThemedText style={styles.detailValue}>{value}</ThemedText>
    </View>
  );
}

function QuoteChronologicalRow({
  quote,
  expanded,
  onToggle,
  showBorder,
}: {
  quote: FarmerOffer;
  expanded: boolean;
  onToggle: () => void;
  showBorder: boolean;
}) {
  const theme = useTheme();
  const status = effectiveStatus(quote);
  const open = isOpenQuote(quote);
  const deal = isDeal(quote) ? quote : null;
  const dealSummary = deal ? describeDeal(deal) : null;
  const isOngoingDeal = status === "accepted" && deal?.dealStatus === "open";
  const muted = status === "expired" || status === "withdrawn";

  const statusColor =
    status === "accepted"
      ? theme.accent
      : status === "rejected" || status === "invalid_needs_revision"
        ? theme.danger
        : status === "pending"
          ? theme.warning
          : theme.textSecondary;

  const statusBackground =
    status === "accepted"
      ? theme.accentSoft
      : status === "rejected" || status === "invalid_needs_revision"
        ? theme.dangerSoft
        : status === "pending"
          ? theme.warningSoft
          : theme.backgroundSubtle;

  const submittedTime = formatTimestampTime(quote.submittedAt);
  const headline = `${quote.quantityQuintals} qtl · ₹${formatPricePerKg(quote.offeredPricePerKg)}/kg`;

  return (
    <View
      style={[
        showBorder && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${statusLabel(status)}${isOngoingDeal ? ", ongoing" : ""} quote, ${headline}`}
        accessibilityHint={expanded ? "Hides quote details" : "Shows quote details"}
        onPress={onToggle}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.rowMain}>
          <View style={styles.rowTop}>
            <ThemedText
              style={[
                styles.rowHeadline,
                muted && { color: theme.textSecondary },
              ]}
              numberOfLines={1}
            >
              {headline}
            </ThemedText>

            <View style={styles.rowTopRight}>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: statusBackground,
                    borderColor: muted ? theme.border : "transparent",
                  },
                ]}
              >
                <ThemedText style={[styles.statusText, { color: statusColor }]}>
                  {statusLabel(status)}
                </ThemedText>
              </View>
              {isOngoingDeal ? (
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: theme.warningSoft,
                      borderColor: "transparent",
                    },
                  ]}
                >
                  <ThemedText style={[styles.statusText, { color: theme.warning }]}>
                    Ongoing
                  </ThemedText>
                </View>
              ) : null}
              <View style={expanded ? styles.chevronExpanded : undefined}>
                <Icon name="chevronRight" size={14} color={theme.textSecondary} />
              </View>
            </View>
          </View>

          {submittedTime ? (
            <ThemedText style={styles.rowMeta} themeColor="textSecondary" numberOfLines={1}>
              {submittedTime}
            </ThemedText>
          ) : null}

          {!expanded && (open || deal) ? (
            <View style={styles.inlineActions}>
              {open ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => router.push(`./quote?offerId=${quote.id}`)}
                >
                  <ThemedText
                    style={[
                      styles.inlineLink,
                      { color: status === "invalid_needs_revision" ? theme.danger : theme.accent },
                    ]}
                  >
                    {status === "invalid_needs_revision" ? "Revise my price →" : "Change quote →"}
                  </ThemedText>
                </Pressable>
              ) : null}
              {deal ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() =>
                    router.push({ pathname: "/deal/[dealId]", params: { dealId: deal.dealId } })
                  }
                >
                  <ThemedText style={[styles.inlineLink, { color: theme.accent }]}>
                    View deal →
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </Pressable>

      {expanded ? (
        <View
          style={[
            styles.expandedBody,
            {
              backgroundColor: theme.backgroundSubtle,
              borderTopColor: theme.border,
            },
          ]}
        >
          <View style={styles.detailsList}>
            <CompactDetail label="Offer price" value={`₹${formatPricePerKg(quote.offeredPricePerKg)} / kg`} />
            <CompactDetail label="Quantity" value={formatQuantity(quote.quantityQuintals, quote.quantityKg)} />
            <CompactDetail label="Moisture" value={`${formatPricePerKg(quote.moisturePercent)}%`} />
            <CompactDetail label="Bean count" value={`${formatPricePerKg(quote.beanCountPer100g)} per 100 g`} />
            <CompactDetail label="Ready for pickup" value={formatDateForIndia(quote.readyOn)} />
            {quote.offerPickupLocation ? (
              <CompactDetail label="Pickup address" value={quote.offerPickupLocation} />
            ) : null}
          </View>

          {status === "pending" ? (
            <ThemedText style={styles.statusNote} themeColor="textSecondary">
              The buying team is reviewing your quote. You can change it until they decide. It expires at the end of today.
            </ThemedText>
          ) : null}
          {status === "invalid_needs_revision" ? (
            <ThemedText style={[styles.statusNote, { color: theme.danger }]}>
              Today&apos;s price went up above your offer. Raise your offer price so the buying team can accept it. It expires at the end of today.
            </ThemedText>
          ) : null}
          {status === "expired" ? (
            <ThemedText style={styles.statusNote} themeColor="textSecondary">
              This quote expired at the end of the day without a decision.
            </ThemedText>
          ) : null}
          {status === "rejected" && quote.rejectionReason ? (
            <View style={[styles.reason, { borderColor: theme.danger }]}>
              <ThemedText style={styles.reasonHeading} themeColor="textSecondary">
                REASON FROM THE BUYING TEAM
              </ThemedText>
              <ThemedText style={styles.reasonText}>{quote.rejectionReason}</ThemedText>
            </View>
          ) : null}

          {deal && dealSummary ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Deal status: ${dealSummary.headline}. View deal`}
              onPress={() => router.push({ pathname: "/deal/[dealId]", params: { dealId: deal.dealId } })}
              style={({ pressed }) => [
                styles.dealStatusBox,
                {
                  borderColor: theme.border,
                  backgroundColor: theme.backgroundElement,
                },
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.dealStatusHeader}>
                <ThemedText style={styles.dealStatusHeading} themeColor="textSecondary">
                  DEAL STATUS
                </ThemedText>
                <ThemedText
                  style={[
                    styles.dealStatusBadge,
                    {
                      color:
                        deal.dealStatus === "cancelled"
                          ? theme.danger
                          : deal.dealStatus === "completed" || dealSummary.highlighted
                            ? theme.accent
                            : theme.textSecondary,
                    },
                  ]}
                >
                  {deal.dealStatus === "completed"
                    ? "COMPLETED"
                    : deal.dealStatus === "cancelled"
                      ? "CANCELLED"
                      : dealSummary.label}
                </ThemedText>
              </View>
              <View style={styles.dealStatusBody}>
                <View style={styles.dealStatusCopy}>
                  <ThemedText style={styles.dealStatusHeadline}>{dealSummary.headline}</ThemedText>
                  <ThemedText style={styles.statusNote} themeColor="textSecondary">
                    {dealSummary.message}
                  </ThemedText>
                </View>
                <Icon
                  name="arrowForward"
                  size={18}
                  color={deal.dealStatus === "cancelled" ? theme.textSecondary : theme.accent}
                />
              </View>
            </Pressable>
          ) : null}

          {open ? (
            <Button
              label={status === "invalid_needs_revision" ? "Revise my price  →" : "Change my quote"}
              variant={status === "invalid_needs_revision" ? undefined : "outline"}
              onPress={() => router.push(`./quote?offerId=${quote.id}`)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function MyQuotesScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isFocused = useIsFocused();
  // Only for a refresh the farmer asked for (pull or button), not background refetches.
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Opening the screen shows cached quotes instantly and refreshes them in the background.
  const quotesResult = useQuery({
    ...quotesQuery,
    refetchInterval: isFocused ? POLL_INTERVAL_MS : false,
  });
  useRefreshOnFocus(queryKeys.quotes);
  const quotes = quotesResult.data?.offers ?? [];
  const { loading, error } = loadState(quotesResult);
  const dateGroups = useMemo(() => groupQuotesChronologically(quotes), [quotes]);

  async function refresh() {
    setRefreshing(true);
    try {
      await quotesResult.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + Space.four,
            paddingBottom: insets.bottom + Space.seven,
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={10}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(farmer)/(tabs)"))}
              style={({ pressed }) => [styles.iconButton, styles.backButton, pressed && styles.pressed]}
            >
              <Icon name="arrowBack" size={22} color={theme.text} />
            </Pressable>
            <ThemedText type="subtitle">My quotes</ThemedText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh quotes"
            hitSlop={10}
            onPress={() => void refresh()}
            disabled={refreshing}
            style={({ pressed }) => [styles.iconButton, styles.refreshButton, pressed && styles.pressed]}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={theme.accent} />
            ) : (
              <Icon name="refresh" size={20} color={theme.textSecondary} />
            )}
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator color={theme.accent} />
            <ThemedText themeColor="textSecondary">Loading your quotes…</ThemedText>
          </View>
        ) : error && !quotesResult.data ? (
          <Card style={styles.stateCard}>
            <ThemedText type="subtitle">Could not load quotes</ThemedText>
            <ThemedText themeColor="textSecondary">{error}</ThemedText>
            <Button label="Try again" onPress={() => void refresh()} loading={refreshing} />
          </Card>
        ) : quotes.length === 0 ? (
          <Card style={styles.stateCard}>
            <ThemedText type="subtitle">No quotes yet</ThemedText>
            <ThemedText themeColor="textSecondary">
              When you submit a cocoa quote, you can follow its status here.
            </ThemedText>
            <Button label="Make a cocoa offer" onPress={() => router.push("./quote")} />
          </Card>
        ) : (
          <View style={styles.timeline}>
            {dateGroups.map((group) => (
              <View key={group.dateIso} style={styles.dateGroup}>
                <ThemedText style={styles.dateHeading} themeColor="textSecondary">
                  {group.heading}
                </ThemedText>

                <Card style={styles.groupCard}>
                  {group.items.map((quote, index) => (
                    <QuoteChronologicalRow
                      key={quote.id}
                      quote={quote}
                      expanded={expandedId === quote.id}
                      onToggle={() => setExpandedId((curr) => (curr === quote.id ? null : quote.id))}
                      showBorder={index < group.items.length - 1}
                    />
                  ))}
                </Card>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: Space.five,
    paddingHorizontal: Space.page,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.three,
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  backButton: { marginLeft: -Space.two },
  refreshButton: { marginRight: -Space.two },
  timeline: { gap: Space.four },
  dateGroup: { gap: Space.two },
  dateHeading: {
    fontFamily: Fonts?.mono,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    fontWeight: "600",
    textTransform: "uppercase",
    paddingHorizontal: Space.one,
  },
  groupCard: {
    padding: 0,
    overflow: "hidden",
  },
  row: {
    paddingHorizontal: Space.four,
    paddingVertical: Space.three,
  },
  pressed: { opacity: 0.7 },
  rowMain: { gap: Space.one },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  rowHeadline: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    flexShrink: 1,
  },
  rowTopRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one,
    flexShrink: 0,
  },
  statusPill: {
    borderRadius: Radius.round,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Space.two,
    paddingVertical: 2,
  },
  statusText: {
    fontFamily: Fonts?.mono,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.5,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  chevronExpanded: {
    transform: [{ rotate: "90deg" }],
  },
  rowMeta: {
    fontSize: 11,
    lineHeight: 15,
    fontVariant: ["tabular-nums"],
  },
  inlineActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.three,
    paddingTop: Space.half,
  },
  inlineLink: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  expandedBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Space.four,
    paddingVertical: Space.three,
    gap: Space.three,
  },
  detailsList: { gap: 6 },
  detailLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: Space.three,
  },
  detailLabel: {
    fontSize: 11,
    lineHeight: 16,
  },
  detailValue: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    textAlign: "right",
    flexShrink: 1,
  },
  statusNote: {
    fontSize: 11,
    lineHeight: 16,
  },
  reason: {
    gap: Space.one,
    borderLeftWidth: 2,
    paddingLeft: Space.two,
  },
  reasonHeading: {
    fontFamily: Fonts?.mono,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.6,
    fontWeight: "600",
  },
  reasonText: {
    fontSize: 12,
    lineHeight: 17,
  },
  dealStatusBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    padding: Space.three,
    gap: Space.one,
  },
  dealStatusHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  dealStatusHeading: {
    fontFamily: Fonts?.mono,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.6,
    fontWeight: "600",
  },
  dealStatusBadge: {
    fontFamily: Fonts?.mono,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.5,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  dealStatusBody: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.two,
  },
  dealStatusCopy: {
    flex: 1,
    gap: Space.half,
  },
  dealStatusHeadline: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  state: { flex: 1, minHeight: 180, alignItems: "center", justifyContent: "center", gap: Space.three },
  stateCard: { gap: Space.three },
});

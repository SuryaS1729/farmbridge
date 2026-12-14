import * as Linking from "expo-linking";
import { Pressable, StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/ui/icon";
import { Fonts, Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { FarmerDeal } from "@/lib/deals";

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return phone;
}

/** Shows the assigned pickup driver's name, vehicle number, and tap-to-call button. */
export function DealDriver({ deal }: { deal: FarmerDeal }) {
  const theme = useTheme();
  const driver = deal.dispatch;

  if (!driver || deal.dealStatus !== "open" || deal.collectedOn) return null;

  const displayPhone = formatPhone(driver.driverPhoneNumber);

  return (
    <View style={styles.wrap}>
      <ThemedText type="label" themeColor="textSecondary">
        PICKUP DRIVER
      </ThemedText>
      <View style={styles.row}>
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Icon name="truck" size={18} color={theme.accent} />
            <ThemedText type="smallBold" style={styles.name}>
              {driver.driverName}
            </ThemedText>
            {driver.vehicleNumber ? (
              <View
                style={[
                  styles.vehicleBadge,
                  { backgroundColor: theme.backgroundSubtle, borderColor: theme.border },
                ]}
              >
                <ThemedText style={styles.vehicleText} themeColor="textSecondary">
                  {driver.vehicleNumber}
                </ThemedText>
              </View>
            ) : null}
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.phone}>
            {displayPhone}
          </ThemedText>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call driver ${driver.driverName}`}
          onPress={() => void Linking.openURL(`tel:${driver.driverPhoneNumber}`)}
          style={({ pressed }) => [
            styles.callButton,
            { backgroundColor: theme.accentSoft, borderColor: theme.accent },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="phone" size={16} color={theme.accent} />
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Call
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Space.two },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Space.three,
  },
  info: { flex: 1, gap: 3 },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: Space.two,
  },
  name: { flexShrink: 1 },
  vehicleBadge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.round,
    paddingHorizontal: Space.two,
    paddingVertical: 2,
  },
  vehicleText: {
    fontFamily: Fonts?.mono,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
  },
  phone: { fontVariant: ["tabular-nums"] },
  callButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one + 2,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Space.three,
    paddingVertical: Space.two,
  },
  pressed: { opacity: 0.75 },
});

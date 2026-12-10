import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from "expo-router/ui";
import type { Ref } from "react";
import { Pressable, View, StyleSheet, type HostInstance } from "react-native";

import { ThemedText } from "./themed-text";
import { ThemedView } from "./themed-view";

import { MaxContentWidth, Radius, Space } from "@/constants/theme";

export default function AppTabs() {
  return (
    <Tabs style={styles.tabs}>
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Home</TabButton>
          </TabTrigger>
          <TabTrigger name="deals" href="/deals" asChild>
            <TabButton>Deals</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
      <TabSlot style={styles.slot} />
    </Tabs>
  );
}

// expo-router still types this ref as the View component; on React Native 0.88+ the
// instance it actually receives is a HostInstance.
type TabButtonProps = Omit<TabTriggerSlotProps, "ref"> & { ref?: Ref<HostInstance> };

export function TabButton({
  children,
  isFocused,
  ...props
}: TabButtonProps) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: Boolean(isFocused) }}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <ThemedView
        type={isFocused ? "backgroundSelected" : "backgroundElement"}
        style={styles.tabButtonView}
      >
        <ThemedText
          type="small"
          themeColor={isFocused ? "text" : "textSecondary"}
        >
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        <ThemedText type="smallBold" style={styles.brandText}>
          FARMBRIDGE
        </ThemedText>

        {props.children}

        <ThemedText
          type="label"
          themeColor="textSecondary"
          style={styles.regionText}
        >
          COCOA · FARMER APP
        </ThemedText>
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flex: 1,
  },
  slot: {
    flex: 1,
  },
  tabListContainer: {
    width: "100%",
    padding: Space.four,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "row",
  },
  innerContainer: {
    paddingVertical: Space.two,
    paddingHorizontal: Space.six,
    borderRadius: Radius.round,
    flexDirection: "row",
    alignItems: "center",
    flexGrow: 1,
    gap: Space.two,
    maxWidth: MaxContentWidth,
  },
  brandText: {
    marginRight: "auto",
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Space.one,
    paddingHorizontal: Space.four,
    borderRadius: Radius.round,
  },
  regionText: {
    marginLeft: "auto",
  },
});

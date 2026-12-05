import { Image } from "expo-image";
import { router } from "expo-router";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { ThemedText } from "@/components/themed-text";
import { Palette, Space } from "@/constants/theme";

// The picture's own size, so it keeps its shape on every phone.
const IMAGE_ASPECT = 941 / 1672;
// The plain cream the picture fades into at the bottom; the page uses it too, so the
// picture runs into the page with no seam on taller phones.
const CREAM = "#F1E9DF";

/**
 * The first screen a signed-out person sees. The picture is light, so the screen
 * keeps light colours in dark mode too.
 */
export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  return (
    <View style={styles.screen}>
      <Animated.View entering={FadeIn.duration(700)}>
        <Image
          source={require("@/assets/startscreen.jpg")}
          style={{ width, height: width / IMAGE_ASPECT }}
          contentFit="cover"
          accessibilityLabel="A smiling farmer holding a basket of fresh harvest in his field"
        />
      </Animated.View>

      <Animated.View
        entering={FadeInDown.delay(300).duration(600)}
        style={[styles.content, { paddingBottom: insets.bottom + Space.four }]}
      >
        <View style={styles.text}>
          <ThemedText type="label" style={styles.muted}>
            FARMBRIDGE · ANDHRA PRADESH
          </ThemedText>
          <ThemedText type="title" style={styles.ink}>
            Sell your cocoa at a fair price.
          </ThemedText>
          <ThemedText style={styles.muted}>
            Get a quote, set a pickup and get paid, all from your phone.
          </ThemedText>
        </View>

        <Button label="Let's begin  →" onPress={() => router.push("/sign-in")} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CREAM,
  },
  content: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    maxWidth: 430,
    marginHorizontal: "auto",
    paddingHorizontal: Space.page,
    gap: Space.five,
  },
  text: {
    gap: Space.two,
  },
  ink: {
    color: Palette.ink,
  },
  muted: {
    color: Palette.muted,
  },
});

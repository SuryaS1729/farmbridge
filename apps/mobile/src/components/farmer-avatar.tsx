import { Image } from "expo-image";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Icon } from "@/components/ui/icon";
import { useTheme } from "@/hooks/use-theme";
import { resolveMediaUrl } from "@/lib/farmbridge-api";

export function FarmerAvatar({
  uri,
  size,
  variant = "soft",
  loading = false,
  style,
}: {
  uri?: string | null;
  size: number;
  /** "soft" uses the pale moss circle; "solid" uses the filled moss accent (Home header). */
  variant?: "soft" | "solid";
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const resolved = resolveMediaUrl(uri);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const showImage = Boolean(resolved) && !failed;
  const radius = size / 2;
  const backgroundColor = variant === "solid" ? theme.accent : theme.accentSoft;
  const iconColor = variant === "solid" ? theme.accentText : theme.accent;

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor,
        },
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: resolved! }}
          style={{ width: size, height: size, borderRadius: radius }}
          contentFit="cover"
          transition={180}
          cachePolicy="memory-disk"
          onError={() => setFailed(true)}
        />
      ) : (
        <Icon name="person" size={Math.round(size * 0.56)} color={iconColor} />
      )}

      {loading ? (
        <View style={[StyleSheet.absoluteFill, styles.loadingOverlay, { borderRadius: radius }]}>
          <ActivityIndicator color="#FBFAF6" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  loadingOverlay: {
    backgroundColor: "rgba(21, 21, 15, 0.45)",
    justifyContent: "center",
    alignItems: "center",
  },
});

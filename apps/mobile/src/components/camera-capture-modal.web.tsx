import { Modal, Pressable, StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui/button";
import { Palette, Radius, Space } from "@/constants/theme";

export type CameraCaptureModalProps = {
  visible: boolean;
  onClose: () => void;
  onCaptured: (fileUri: string) => void;
  onChooseFromGallery?: () => void;
};

/** Web fallback: VisionCamera is native-only, so direct users to upload a file instead. */
export function CameraCaptureModal({
  visible,
  onClose,
  onChooseFromGallery,
}: CameraCaptureModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <ThemedText type="subtitle">Upload a photo</ThemedText>
          <ThemedText themeColor="textSecondary">
            Live camera capture is available in the iOS and Android apps. Choose a photo file from your device instead.
          </ThemedText>
          {onChooseFromGallery ? (
            <Button
              label="Choose photo"
              onPress={() => {
                onClose();
                onChooseFromGallery();
              }}
            />
          ) : null}
          <Pressable onPress={onClose} style={styles.cancel}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Cancel
            </ThemedText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(21, 21, 15, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: Space.page,
  },
  dialog: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: Palette.paper,
    borderRadius: Radius.card,
    padding: Space.five,
    gap: Space.three,
  },
  cancel: {
    alignSelf: "center",
    paddingVertical: Space.two,
  },
});

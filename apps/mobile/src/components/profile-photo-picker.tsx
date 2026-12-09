import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { Linking, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CameraCaptureModal } from "@/components/camera-capture-modal";
import { FarmerAvatar } from "@/components/farmer-avatar";
import { FormError } from "@/components/form-errors";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/ui/icon";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { prepareAvatarImage } from "@/lib/avatar-image";
import {
  deleteFarmerAvatar,
  uploadFarmerAvatar,
  type FarmerProfileResponse,
} from "@/lib/farmbridge-api";
import { playSuccessHaptic } from "@/lib/haptics";
import { posthog } from "@/lib/posthog";
import { actionErrorMessage, profileQuery, queryKeys } from "@/lib/queries";

type PhotoSource = "camera" | "gallery";

function useAvatarActions(onBusyChange?: (busy: boolean) => void) {
  const queryClient = useQueryClient();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [localPreviewUri, setLocalPreviewUri] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLibrarySettings, setNeedsLibrarySettings] = useState(false);

  const uploadMutation = useMutation({
    mutationFn: async ({ uri }: { uri: string; source: PhotoSource }) => {
      return uploadFarmerAvatar(uri);
    },
    onSuccess: ({ avatarUrl }, { source }) => {
      queryClient.setQueryData<FarmerProfileResponse>(profileQuery.queryKey, (current) =>
        current
          ? { ...current, avatarUrl }
          : { profile: null, avatarUrl, onboarded: false },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      setLocalPreviewUri(null);
      playSuccessHaptic();
      posthog?.capture("profile_photo_uploaded", { source });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFarmerAvatar,
    onSuccess: () => {
      queryClient.setQueryData<FarmerProfileResponse>(profileQuery.queryKey, (current) =>
        current
          ? { ...current, avatarUrl: null }
          : { profile: null, avatarUrl: null, onboarded: false },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      setLocalPreviewUri(null);
    },
  });

  const busy = processing || uploadMutation.isPending || deleteMutation.isPending;

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  async function processAndUpload(rawUri: string, source: PhotoSource) {
    setError(null);
    setNeedsLibrarySettings(false);
    setProcessing(true);
    setLocalPreviewUri(rawUri);

    try {
      const preparedUri = await prepareAvatarImage(rawUri);
      setLocalPreviewUri(preparedUri);
      setProcessing(false);
      await uploadMutation.mutateAsync({ uri: preparedUri, source });
    } catch (uploadError) {
      setProcessing(false);
      setLocalPreviewUri(null);
      setError(actionErrorMessage(uploadError, "Could not upload your photo. Try again."));
    }
  }

  async function pickFromGallery() {
    if (busy) return;
    setError(null);
    setNeedsLibrarySettings(false);

    try {
      if (Platform.OS !== "web") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setNeedsLibrarySettings(!permission.canAskAgain);
          setError(
            permission.canAskAgain
              ? "Allow photo library access to choose a profile photo."
              : "Photo library access is turned off. Enable it in Settings to upload a photo.",
          );
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;
      await processAndUpload(result.assets[0].uri, "gallery");
    } catch (pickError) {
      setError(actionErrorMessage(pickError, "Could not open your photo library. Try again."));
    }
  }

  function openCamera() {
    if (busy) return;
    setError(null);
    setNeedsLibrarySettings(false);
    setCameraOpen(true);
  }

  async function removePhoto() {
    if (busy) return;
    setError(null);
    setNeedsLibrarySettings(false);
    try {
      await deleteMutation.mutateAsync();
    } catch (removeError) {
      setError(actionErrorMessage(removeError, "Could not remove your photo. Try again."));
    }
  }

  return {
    cameraOpen,
    setCameraOpen,
    localPreviewUri,
    busy,
    uploading: processing || uploadMutation.isPending,
    error,
    needsLibrarySettings,
    openCamera,
    pickFromGallery,
    removePhoto,
    handleCaptured: (uri: string) => {
      setCameraOpen(false);
      void processAndUpload(uri, "camera");
    },
  };
}

/**
 * Full-card photo picker used in Onboarding and Edit Profile.
 * Lets the farmer either snap a selfie with Nitro Vision Camera or pick from their gallery.
 */
export function ProfilePhotoPicker({
  avatarUrl,
  onBusyChange,
}: {
  avatarUrl: string | null | undefined;
  onBusyChange?: (busy: boolean) => void;
}) {
  const theme = useTheme();
  const actions = useAvatarActions(onBusyChange);
  const displayUri = actions.localPreviewUri ?? avatarUrl ?? null;
  const hasPhoto = Boolean(displayUri);

  return (
    <View style={styles.cardRoot}>
      <View style={styles.previewWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasPhoto ? "Change profile photo" : "Take a profile photo"}
          disabled={actions.busy}
          onPress={actions.openCamera}
          style={({ pressed }) => [
            styles.avatarRing,
            {
              borderColor: hasPhoto ? theme.accent : theme.border,
              backgroundColor: theme.backgroundElement,
            },
            pressed && styles.pressed,
          ]}
        >
          <FarmerAvatar uri={displayUri} size={136} loading={actions.busy} />
        </Pressable>

        {hasPhoto && !actions.busy ? (
          <View
            style={[
              styles.savedBadge,
              { backgroundColor: theme.accent, borderColor: theme.backgroundElement },
            ]}
          >
            <Icon name="check" size={16} color={theme.accentText} />
          </View>
        ) : null}
      </View>

      <ThemedText type="small" themeColor="textSecondary" style={styles.statusText}>
        {actions.uploading
          ? "Uploading your photo…"
          : hasPhoto
            ? "Photo saved. You can change it anytime."
            : "Take a quick photo now or choose your best one from your phone."}
      </ThemedText>

      <View style={styles.buttonStack}>
        <Pressable
          accessibilityRole="button"
          disabled={actions.busy}
          onPress={actions.openCamera}
          style={({ pressed }) => [
            styles.optionButton,
            {
              backgroundColor: theme.accentSoft,
              borderColor: theme.accent,
            },
            pressed && styles.pressed,
            actions.busy && styles.disabled,
          ]}
        >
          <Icon name="camera" size={20} color={theme.accent} />
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            {hasPhoto ? "Take a new photo" : "Take a photo"}
          </ThemedText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={actions.busy}
          onPress={() => void actions.pickFromGallery()}
          style={({ pressed }) => [
            styles.optionButton,
            {
              backgroundColor: theme.backgroundElement,
              borderColor: theme.border,
            },
            pressed && styles.pressed,
            actions.busy && styles.disabled,
          ]}
        >
          <Icon name="photoLibrary" size={20} color={theme.text} />
          <ThemedText type="smallBold">
            {hasPhoto ? "Choose another from gallery" : "Upload from gallery"}
          </ThemedText>
        </Pressable>
      </View>

      {hasPhoto && !actions.busy ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => void actions.removePhoto()}
          style={({ pressed }) => [styles.removeLink, pressed && styles.pressed]}
        >
          <Icon name="trash" size={16} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary">
            Remove photo
          </ThemedText>
        </Pressable>
      ) : null}

      <FormError message={actions.error} />

      {actions.needsLibrarySettings ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void Linking.openSettings()}
          style={({ pressed }) => [styles.settingsLink, pressed && styles.pressed]}
        >
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Open Settings
          </ThemedText>
        </Pressable>
      ) : null}

      <CameraCaptureModal
        visible={actions.cameraOpen}
        onClose={() => actions.setCameraOpen(false)}
        onCaptured={actions.handleCaptured}
        onChooseFromGallery={() => void actions.pickFromGallery()}
      />
    </View>
  );
}

/**
 * Tappable avatar with a camera badge and clean bottom sheet for Profile screen.
 */
export function EditableProfileAvatar({
  avatarUrl,
  size = 104,
}: {
  avatarUrl: string | null | undefined;
  size?: number;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const actions = useAvatarActions();
  const [sheetOpen, setSheetOpen] = useState(false);

  const displayUri = actions.localPreviewUri ?? avatarUrl ?? null;
  const hasPhoto = Boolean(displayUri);

  function chooseCamera() {
    setSheetOpen(false);
    actions.openCamera();
  }

  function chooseGallery() {
    setSheetOpen(false);
    void actions.pickFromGallery();
  }

  function chooseRemove() {
    setSheetOpen(false);
    void actions.removePhoto();
  }

  return (
    <View style={styles.editableWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hasPhoto ? "Change profile photo" : "Add profile photo"}
        disabled={actions.busy}
        onPress={() => setSheetOpen(true)}
        style={({ pressed }) => [styles.editableAvatarHit, pressed && styles.pressed]}
      >
        <FarmerAvatar uri={displayUri} size={size} loading={actions.busy} />
        <View
          style={[
            styles.cameraBadge,
            { backgroundColor: theme.accent, borderColor: theme.background },
          ]}
        >
          <Icon name="camera" size={16} color={theme.accentText} />
        </View>
      </Pressable>

      {actions.error ? (
        <View style={styles.compactError}>
          <FormError message={actions.error} />
        </View>
      ) : null}

      <Modal
        visible={sheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setSheetOpen(false)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.sheet,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                paddingBottom: insets.bottom + Space.four,
              },
            ]}
          >
            <ThemedText type="smallBold" style={styles.sheetTitle}>
              Profile photo
            </ThemedText>

            <Pressable
              accessibilityRole="button"
              onPress={chooseCamera}
              style={({ pressed }) => [
                styles.sheetRow,
                pressed && { backgroundColor: theme.backgroundSubtle },
              ]}
            >
              <Icon name="camera" size={22} color={theme.accent} />
              <ThemedText>Take a photo</ThemedText>
            </Pressable>

            <View style={[styles.sheetDivider, { backgroundColor: theme.border }]} />

            <Pressable
              accessibilityRole="button"
              onPress={chooseGallery}
              style={({ pressed }) => [
                styles.sheetRow,
                pressed && { backgroundColor: theme.backgroundSubtle },
              ]}
            >
              <Icon name="photoLibrary" size={22} color={theme.text} />
              <ThemedText>Upload from gallery</ThemedText>
            </Pressable>

            {hasPhoto ? (
              <>
                <View style={[styles.sheetDivider, { backgroundColor: theme.border }]} />
                <Pressable
                  accessibilityRole="button"
                  onPress={chooseRemove}
                  style={({ pressed }) => [
                    styles.sheetRow,
                    pressed && { backgroundColor: theme.backgroundSubtle },
                  ]}
                >
                  <Icon name="trash" size={22} color={theme.danger} />
                  <ThemedText style={{ color: theme.danger }}>Remove photo</ThemedText>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <CameraCaptureModal
        visible={actions.cameraOpen}
        onClose={() => actions.setCameraOpen(false)}
        onCaptured={actions.handleCaptured}
        onChooseFromGallery={() => void actions.pickFromGallery()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cardRoot: {
    alignItems: "center",
    gap: Space.four,
  },
  previewWrap: {
    position: "relative",
    marginTop: Space.one,
  },
  avatarRing: {
    padding: 4,
    borderRadius: 999,
    borderWidth: 2,
  },
  savedBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  statusText: {
    textAlign: "center",
    maxWidth: 280,
  },
  buttonStack: {
    width: "100%",
    gap: Space.two + 2,
  },
  optionButton: {
    minHeight: 50,
    borderRadius: Radius.control,
    borderWidth: 1,
    paddingHorizontal: Space.four,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Space.two,
  },
  removeLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one,
    paddingVertical: Space.one,
  },
  settingsLink: {
    paddingVertical: Space.one,
  },
  pressed: {
    opacity: 0.72,
  },
  disabled: {
    opacity: 0.45,
  },
  editableWrap: {
    alignItems: "center",
    gap: Space.two,
  },
  editableAvatarHit: {
    position: "relative",
  },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  compactError: {
    width: "100%",
    maxWidth: 320,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(21, 21, 15, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: Radius.card,
    borderTopRightRadius: Radius.card,
    borderTopWidth: 1,
    paddingTop: Space.four,
  },
  sheetTitle: {
    paddingHorizontal: Space.page,
    paddingBottom: Space.three,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.three,
    paddingHorizontal: Space.page,
    paddingVertical: Space.four,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: Space.page,
  },
});

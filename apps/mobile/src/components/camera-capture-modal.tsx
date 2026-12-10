import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Mask, Rect } from "react-native-svg";
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
  type FlashMode,
} from "react-native-vision-camera";

import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Palette, Radius, Space } from "@/constants/theme";
import { cleanupTempImageUri } from "@/lib/avatar-image";
import { playSuccessHaptic } from "@/lib/haptics";

export type CameraCaptureModalProps = {
  visible: boolean;
  onClose: () => void;
  /** Called with a `file://` URI once the farmer confirms their captured photo. */
  onCaptured: (fileUri: string) => void;
  /** Optional shortcut inside the camera screen to open the photo library instead. */
  onChooseFromGallery?: () => void;
};

type Facing = "front" | "back";

function toFileUri(path: string) {
  return path.startsWith("file://") ? path : `file://${path}`;
}

/**
 * Only mount the camera hooks, native PhotoOutput, and AppState listeners while the
 * modal is actually visible, so Profile / Onboarding don't hold camera resources idle.
 */
export function CameraCaptureModal(props: CameraCaptureModalProps) {
  if (!props.visible) return null;
  return <CameraCaptureModalContent {...props} />;
}

function CameraCaptureModalContent({
  visible,
  onClose,
  onCaptured,
  onChooseFromGallery,
}: CameraCaptureModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();

  const [facing, setFacing] = useState<Facing>("front");
  const [flash, setFlash] = useState<FlashMode>("off");
  const [capturing, setCapturing] = useState(false);
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [stageSize, setStageSize] = useState({ width: screenWidth, height: screenHeight });

  const mountedRef = useRef(true);
  const capturedUriRef = useRef<string | null>(null);
  const confirmedRef = useRef(false);
  capturedUriRef.current = capturedUri;

  const frontDevice = useCameraDevice("front");
  const backDevice = useCameraDevice("back");
  const device = facing === "front" ? (frontDevice ?? backDevice) : (backDevice ?? frontDevice);
  const canFlip = Boolean(frontDevice && backDevice);
  const canUseFlash = Boolean(device?.hasFlash);

  const photoOutput = usePhotoOutput({
    containerFormat: "jpeg",
    quality: 0.9,
    qualityPrioritization: "balanced",
    targetResolution: { width: 1280, height: 960 },
  });

  // Track mount lifetime and delete any unconfirmed captured file on unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (!confirmedRef.current && capturedUriRef.current) {
        cleanupTempImageUri(capturedUriRef.current);
      }
    };
  }, []);

  // Pause the hardware camera whenever the app goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => sub.remove();
  }, []);

  // Request camera permission when opened.
  useEffect(() => {
    if (!hasPermission && canRequestPermission) {
      void requestPermission();
    }
  }, [hasPermission, canRequestPermission, requestPermission]);

  const stageWidth = stageSize.width || screenWidth;
  const stageHeight = stageSize.height || screenHeight;
  const guideDiameter = Math.min(stageWidth - Space.page * 2, 300);
  const guideRadius = guideDiameter / 2;
  // Center vertically at 50% so the circular guide matches prepareAvatarImage's center crop.
  const guideCenterY = stageHeight * 0.5;

  function toggleFacing() {
    setFlash("off");
    setFacing((current) => (current === "front" ? "back" : "front"));
  }

  function toggleFlash() {
    setFlash((current) => (current === "off" ? "on" : current === "on" ? "auto" : "off"));
  }

  function retakePhoto() {
    if (capturedUri) {
      cleanupTempImageUri(capturedUri);
    }
    setCapturedUri(null);
  }

  async function takePhoto() {
    if (capturing || !device) return;
    setCapturing(true);
    setCameraError(null);

    try {
      const photoFile = await photoOutput.capturePhotoToFile(
        {
          flashMode: canUseFlash ? flash : "off",
          enableShutterSound: true,
        },
        {},
      );
      const uri = toFileUri(photoFile.filePath);
      if (!mountedRef.current) {
        cleanupTempImageUri(uri);
        return;
      }
      playSuccessHaptic();
      setCapturedUri(uri);
    } catch {
      if (mountedRef.current) {
        setCameraError("Could not take photo. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setCapturing(false);
      }
    }
  }

  function confirmPhoto() {
    if (!capturedUri) return;
    const uri = capturedUri;
    confirmedRef.current = true;
    setCapturedUri(null);
    onCaptured(uri);
  }

  function handleClose() {
    if (capturedUri) {
      cleanupTempImageUri(capturedUri);
      setCapturedUri(null);
    }
    onClose();
  }

  function switchToGallery() {
    if (capturedUri) {
      cleanupTempImageUri(capturedUri);
      setCapturedUri(null);
    }
    onClose();
    onChooseFromGallery?.();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => {
        if (capturedUri) retakePhoto();
        else handleClose();
      }}
    >
      <StatusBar style="light" />
      <View style={styles.root}>
        {capturedUri ? (
          // Review step: show exact circular framing before uploading.
          <View
            style={[
              styles.reviewContainer,
              {
                paddingTop: insets.top + Space.four,
                paddingBottom: insets.bottom + Space.six,
              },
            ]}
          >
            <View style={styles.topBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close camera"
                onPress={handleClose}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
              >
                <Icon name="close" size={22} color={Palette.paper} />
              </Pressable>
              <ThemedText type="label" style={styles.lightLabel}>
                PREVIEW PHOTO
              </ThemedText>
              <View style={styles.topBarSpacer} />
            </View>

            <View style={styles.reviewBody}>
              <View
                style={[
                  styles.reviewCircle,
                  {
                    width: guideDiameter,
                    height: guideDiameter,
                    borderRadius: guideRadius,
                  },
                ]}
              >
                <Image
                  source={{ uri: capturedUri }}
                  style={{ width: guideDiameter, height: guideDiameter, borderRadius: guideRadius }}
                  contentFit="cover"
                />
              </View>
              <ThemedText style={styles.reviewHint}>
                Make sure your face is clear and well lit.
              </ThemedText>
            </View>

            <View style={styles.reviewActions}>
              <Pressable
                accessibilityRole="button"
                onPress={retakePhoto}
                style={({ pressed }) => [styles.retakeButton, pressed && styles.pressed]}
              >
                <ThemedText type="smallBold" style={styles.lightText}>
                  Retake
                </ThemedText>
              </Pressable>
              <Button
                label="Use photo"
                style={styles.useButton}
                onPress={confirmPhoto}
              />
            </View>
          </View>
        ) : !hasPermission ? (
          // Permission required state.
          <View
            style={[
              styles.fallbackContainer,
              {
                paddingTop: insets.top + Space.four,
                paddingBottom: insets.bottom + Space.six,
              },
            ]}
          >
            <View style={styles.topBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close camera"
                onPress={onClose}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
              >
                <Icon name="close" size={22} color={Palette.paper} />
              </Pressable>
              <View style={styles.topBarSpacer} />
            </View>

            <View style={styles.fallbackBody}>
              <View style={styles.fallbackIcon}>
                <Icon name="camera" size={36} color={Palette.paper} />
              </View>
              <ThemedText type="subtitle" style={[styles.lightText, styles.centered]}>
                Camera access needed
              </ThemedText>
              <ThemedText style={[styles.mutedLightText, styles.centered]}>
                Allow FarmBridge to use your camera so you can take a profile photo right now.
              </ThemedText>
              <View style={styles.fallbackButtons}>
                {canRequestPermission ? (
                  <Button
                    label="Allow camera"
                    onPress={() => void requestPermission()}
                  />
                ) : (
                  <Button
                    label="Open Settings"
                    onPress={() => void Linking.openSettings()}
                  />
                )}
                {onChooseFromGallery ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={switchToGallery}
                    style={({ pressed }) => [styles.galleryTextButton, pressed && styles.pressed]}
                  >
                    <ThemedText type="smallBold" style={styles.lightText}>
                      Choose from gallery instead
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        ) : !device ? (
          // No hardware camera available (e.g. simulator).
          <View
            style={[
              styles.fallbackContainer,
              {
                paddingTop: insets.top + Space.four,
                paddingBottom: insets.bottom + Space.six,
              },
            ]}
          >
            <View style={styles.topBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close camera"
                onPress={onClose}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
              >
                <Icon name="close" size={22} color={Palette.paper} />
              </Pressable>
              <View style={styles.topBarSpacer} />
            </View>

            <View style={styles.fallbackBody}>
              <View style={styles.fallbackIcon}>
                <Icon name="camera" size={36} color={Palette.paper} />
              </View>
              <ThemedText type="subtitle" style={[styles.lightText, styles.centered]}>
                Camera unavailable
              </ThemedText>
              <ThemedText style={[styles.mutedLightText, styles.centered]}>
                No camera was found on this device. You can upload a photo from your gallery instead.
              </ThemedText>
              {onChooseFromGallery ? (
                <View style={styles.fallbackButtons}>
                  <Button label="Choose from gallery" onPress={switchToGallery} />
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          // Live Nitro Vision Camera viewfinder.
          <View
            style={styles.cameraStage}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              if (width > 0 && height > 0) {
                setStageSize((current) =>
                  current.width === width && current.height === height ? current : { width, height },
                );
              }
            }}
          >
            <Camera
              style={StyleSheet.absoluteFill}
              device={device}
              outputs={[photoOutput]}
              isActive={visible && appActive && !capturedUri}
              mirrorMode="auto"
              enableNativeTapToFocusGesture
              onError={() => setCameraError("Camera error. Close and try again.")}
            />

            {/* Circular face-framing guide mask */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={stageWidth} height={stageHeight}>
                <Defs>
                  <Mask id="avatar-guide-mask">
                    <Rect x="0" y="0" width={stageWidth} height={stageHeight} fill="white" />
                    <Circle
                      cx={stageWidth / 2}
                      cy={guideCenterY}
                      r={guideRadius}
                      fill="black"
                    />
                  </Mask>
                </Defs>
                <Rect
                  x="0"
                  y="0"
                  width={stageWidth}
                  height={stageHeight}
                  fill="rgba(16, 19, 14, 0.56)"
                  mask="url(#avatar-guide-mask)"
                />
                <Circle
                  cx={stageWidth / 2}
                  cy={guideCenterY}
                  r={guideRadius}
                  stroke="rgba(251, 250, 246, 0.85)"
                  strokeWidth={2}
                  fill="none"
                />
              </Svg>
            </View>

            {/* Top controls */}
            <View style={[styles.overlayTop, { paddingTop: insets.top + Space.three }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close camera"
                onPress={handleClose}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
              >
                <Icon name="close" size={22} color={Palette.paper} />
              </Pressable>

              <View style={styles.topRightControls}>
                {canUseFlash ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Flash ${flash}`}
                    onPress={toggleFlash}
                    style={({ pressed }) => [styles.flashPill, pressed && styles.pressed]}
                  >
                    <Icon
                      name={flash === "off" ? "flashOff" : "flashOn"}
                      size={18}
                      color={flash === "off" ? Palette.paper : "#F6D56A"}
                    />
                    <ThemedText type="label" style={styles.lightLabel}>
                      {flash.toUpperCase()}
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Framing prompt + error + shutter controls */}
            <View style={[styles.overlayBottom, { paddingBottom: insets.bottom + Space.six }]}>
              {cameraError ? (
                <View style={styles.errorBanner}>
                  <ThemedText type="small" style={styles.lightText}>
                    {cameraError}
                  </ThemedText>
                </View>
              ) : (
                <ThemedText type="small" style={styles.guideCaption}>
                  Centre your face inside the circle
                </ThemedText>
              )}

              <View style={styles.shutterRow}>
                {onChooseFromGallery ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Choose photo from gallery"
                    onPress={switchToGallery}
                    style={({ pressed }) => [styles.sideControl, pressed && styles.pressed]}
                  >
                    <Icon name="photoLibrary" size={24} color={Palette.paper} />
                  </Pressable>
                ) : (
                  <View style={styles.sideSpacer} />
                )}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Take photo"
                  disabled={capturing}
                  onPress={() => void takePhoto()}
                  style={({ pressed }) => [
                    styles.shutterOuter,
                    pressed && styles.shutterPressed,
                  ]}
                >
                  <View style={styles.shutterInner}>
                    {capturing ? <ActivityIndicator color={Palette.ink} /> : null}
                  </View>
                </Pressable>

                {canFlip ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Switch camera"
                    onPress={toggleFacing}
                    style={({ pressed }) => [styles.sideControl, pressed && styles.pressed]}
                  >
                    <Icon name="flipCamera" size={24} color={Palette.paper} />
                  </Pressable>
                ) : (
                  <View style={styles.sideSpacer} />
                )}
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#10130E",
  },
  cameraStage: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Space.page,
  },
  topBarSpacer: {
    width: 44,
  },
  overlayTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Space.page,
  },
  topRightControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.two,
  },
  circleButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(21, 21, 15, 0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  flashPill: {
    height: 44,
    paddingHorizontal: Space.three,
    borderRadius: 22,
    backgroundColor: "rgba(21, 21, 15, 0.55)",
    flexDirection: "row",
    alignItems: "center",
    gap: Space.one,
  },
  overlayBottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    gap: Space.five,
    paddingHorizontal: Space.page,
  },
  guideCaption: {
    color: Palette.paper,
    backgroundColor: "rgba(21, 21, 15, 0.5)",
    paddingHorizontal: Space.three,
    paddingVertical: Space.one + 2,
    borderRadius: Radius.round,
    overflow: "hidden",
  },
  errorBanner: {
    backgroundColor: "rgba(154, 66, 55, 0.9)",
    paddingHorizontal: Space.four,
    paddingVertical: Space.two,
    borderRadius: Radius.control,
  },
  shutterRow: {
    width: "100%",
    maxWidth: 320,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sideControl: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(251, 250, 246, 0.16)",
    justifyContent: "center",
    alignItems: "center",
  },
  sideSpacer: {
    width: 52,
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: Palette.paper,
    padding: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  shutterInner: {
    width: "100%",
    height: "100%",
    borderRadius: 35,
    backgroundColor: Palette.paper,
    justifyContent: "center",
    alignItems: "center",
  },
  shutterPressed: {
    transform: [{ scale: 0.94 }],
  },
  reviewContainer: {
    flex: 1,
    justifyContent: "space-between",
  },
  reviewBody: {
    alignItems: "center",
    gap: Space.five,
    paddingHorizontal: Space.page,
  },
  reviewCircle: {
    borderWidth: 3,
    borderColor: Palette.paper,
    overflow: "hidden",
  },
  reviewHint: {
    color: Palette.onDark,
    textAlign: "center",
  },
  reviewActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.three,
    paddingHorizontal: Space.page,
  },
  retakeButton: {
    flex: 1,
    minHeight: 54,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: "rgba(251, 250, 246, 0.35)",
    justifyContent: "center",
    alignItems: "center",
  },
  useButton: {
    flex: 2,
  },
  fallbackContainer: {
    flex: 1,
  },
  fallbackBody: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: Space.page,
    gap: Space.three,
  },
  fallbackIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "rgba(251, 250, 246, 0.12)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: Space.two,
  },
  fallbackButtons: {
    width: "100%",
    maxWidth: 300,
    gap: Space.three,
    marginTop: Space.three,
  },
  galleryTextButton: {
    paddingVertical: Space.two,
    alignItems: "center",
  },
  lightText: {
    color: Palette.paper,
  },
  lightLabel: {
    color: Palette.paper,
  },
  mutedLightText: {
    color: Palette.onDark,
  },
  centered: {
    textAlign: "center",
  },
  pressed: {
    opacity: 0.72,
  },
});

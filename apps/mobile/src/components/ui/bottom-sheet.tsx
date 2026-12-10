import {
  ModalBottomSheet,
  type ModalDetent,
  type SurfaceStyle,
} from "@swmansion/react-native-bottom-sheet";
import { useMemo, type ReactNode } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { FormKeyboardToolbar } from "@/components/ui/form-keyboard-toolbar";
import { Radius, Space } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

const DEFAULT_DETENTS: readonly ModalDetent[] = ["content"];
const SHEET_MAX_WIDTH = 520;
const SCRIM_COLOR = "rgba(21, 21, 15, 0.45)";

const SURFACE_STYLE: SurfaceStyle = {
  borderTopLeftRadius: Radius.card + 4,
  borderTopRightRadius: Radius.card + 4,
  borderCurve: "continuous",
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: -4 },
  shadowOpacity: 0.14,
  shadowRadius: 16,
  elevation: 16,
};

export type AppBottomSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Optional heading rendered beneath the drag handle. */
  title?: string;
  /** Optional one-line helper beneath the title. */
  subtitle?: string;
  /**
   * Open snap points (in ascending order). A closed `0` detent is prepended automatically.
   * Defaults to `["content"]` for intrinsic-height sheets; pass percentage detents like
   * `["65%", "92%"]` for scrollable sheets with a sticky footer.
   */
  detents?: readonly ModalDetent[];
  /**
   * Active detent index while open (1-based into `[0, ...detents]`). Defaults to `1`.
   * Pass a higher index to expand programmatically (e.g. when opening an inline form).
   */
  openIndex?: number;
  /** Called when the user drags between open detents (never fires for `0`; use `onClose`). */
  onOpenIndexChange?: (index: number) => void;
  /** Prevent dismissing via scrim tap, drag, or Back button while a save is in progress. */
  dismissible?: boolean;
  /** Optional sticky footer pinned to the bottom of the sheet above the home indicator. */
  footer?: ReactNode;
  /** Render the Prev / Next / Done keyboard toolbar above the keyboard for form sheets. */
  keyboardToolbar?: boolean;
  children: ReactNode;
};

/**
 * Farmbridge's shared modal bottom sheet built on `@swmansion/react-native-bottom-sheet`.
 * Applies our warm paper/ink surface, grab handle, safe-area padding, and dismissal rules.
 */
export function AppBottomSheet({
  open,
  onClose,
  title,
  subtitle,
  detents = DEFAULT_DETENTS,
  openIndex = 1,
  onOpenIndexChange,
  dismissible = true,
  footer,
  keyboardToolbar = false,
  children,
}: AppBottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  // `@swmansion/react-native-bottom-sheet` sizes the content wrapper to the tallest detent,
  // which pushes a sticky footer off-screen at shorter detents. Keep only the active detent
  // when a footer is present so the action bar always sits at the bottom of the visible sheet.
  const activeDetent = detents[Math.min(Math.max(openIndex, 1), detents.length) - 1] ?? "content";
  const resolvedDetents = useMemo<ModalDetent[]>(
    () =>
      footer && detents.length > 1
        ? [{ value: 0, programmatic: !dismissible }, activeDetent]
        : [{ value: 0, programmatic: !dismissible }, ...detents],
    [activeDetent, detents, dismissible, footer],
  );

  // Content-sized sheets must let children size naturally instead of stretching with flex: 1.
  const isContentSized =
    detents.length === 1 &&
    (detents[0] === "content" ||
      (typeof detents[0] === "object" && detents[0].value === "content"));

  const clampedOpenIndex = Math.min(Math.max(openIndex, 1), resolvedDetents.length - 1);
  const index = open ? clampedOpenIndex : 0;

  function requestClose() {
    if (!dismissible) return;
    Keyboard.dismiss();
    onClose();
  }

  function handleIndexChange(nextIndex: number) {
    if (nextIndex === 0) {
      Keyboard.dismiss();
      onClose();
      return;
    }
    onOpenIndexChange?.(nextIndex);
  }

  const bottomPadding = Math.max(insets.bottom, Space.four);

  return (
    <ModalBottomSheet
      detents={resolvedDetents}
      index={index}
      lazy
      maxWidth={SHEET_MAX_WIDTH}
      scrimColor={SCRIM_COLOR}
      scrimAccessibilityLabel="Close sheet"
      surfaceStyle={SURFACE_STYLE}
      surface={
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.backgroundElement },
          ]}
        />
      }
      onIndexChange={handleIndexChange}
      onCloseRequest={requestClose}
    >
      <View
        style={[
          !isContentSized && styles.fill,
          !footer && { paddingBottom: bottomPadding },
        ]}
      >
        <View style={styles.handleWrap} pointerEvents="none">
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
        </View>

        {title || subtitle ? (
          <View
            style={[
              styles.header,
              !isContentSized && {
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: theme.border,
              },
            ]}
          >
            {title ? <ThemedText type="subtitle">{title}</ThemedText> : null}
            {subtitle ? (
              <ThemedText type="small" themeColor="textSecondary">
                {subtitle}
              </ThemedText>
            ) : null}
          </View>
        ) : null}

        <View style={!isContentSized ? styles.fill : undefined}>{children}</View>

        {footer ? (
          <View
            style={[
              styles.footer,
              {
                borderTopColor: theme.border,
                backgroundColor: theme.backgroundElement,
                paddingBottom: bottomPadding,
              },
            ]}
          >
            {footer}
          </View>
        ) : null}

        {keyboardToolbar ? <FormKeyboardToolbar /> : null}
      </View>
    </ModalBottomSheet>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  handleWrap: {
    alignItems: "center",
    paddingTop: Space.two + 2,
    paddingBottom: Space.two,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: Radius.round,
  },
  header: {
    paddingHorizontal: Space.page,
    paddingTop: Space.one,
    paddingBottom: Space.three,
    gap: Space.one,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Space.page,
    paddingTop: Space.three,
  },
});

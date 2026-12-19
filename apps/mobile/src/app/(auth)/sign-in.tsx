import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { OtpInput, type OtpInputRef } from "react-native-otp-entry";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FieldError } from "@/components/form-errors";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ThemedText } from "@/components/themed-text";
import { Fonts, Palette, Radius, Space } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";
import { authClient } from "@/lib/auth-client";

const OTP_LENGTH = 6;
const PHONE_LENGTH = 10;
const RESEND_AFTER_SECONDS = 30;
const CONNECTION_ERROR =
  "Could not reach Farmbridge. Check your connection and try again.";

function formatPhone(digits: string) {
  return digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
}

function normalizePhoneInput(text: string, previousDigits: string) {
  const digits = text.replace(/\D/g, "");
  if (digits.length <= PHONE_LENGTH) return digits;

  // Handle paste or OS autofill that includes an Indian country/trunk prefix (+91 / 0).
  const isPasteOrAutofill = digits.length - previousDigits.length > 1;
  if (isPasteOrAutofill) {
    if (digits.startsWith("91") && digits.length === PHONE_LENGTH + 2) {
      return digits.slice(2);
    }
    if (digits.startsWith("0") && digits.length === PHONE_LENGTH + 1) {
      return digits.slice(1);
    }
  }

  return previousDigits.length === PHONE_LENGTH
    ? previousDigits
    : digits.slice(0, PHONE_LENGTH);
}

export default function SignInScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const otpRef = useRef<OtpInputRef>(null);
  const verifyingRef = useRef(false);

  const [phoneDigits, setPhoneDigits] = useState("");
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  const fullPhoneNumber = `+91${phoneDigits}`;
  // Light mode matches the welcome screen's cream, so moving between them is seamless.
  const background = scheme === "dark" ? theme.background : Palette.cream;

  // Counts down to when another code may be sent.
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  // On the code step, Android's back goes to the number step, like the arrow.
  useEffect(() => {
    if (!otpSent) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      changeNumber();
      return true;
    });
    return () => sub.remove();
  }, [otpSent]);

  async function sendCode() {
    if (sending) return;
    if (phoneDigits.length !== PHONE_LENGTH) {
      setError(`Enter your ${PHONE_LENGTH}-digit mobile number.`);
      return;
    }

    setError(null);
    setSending(true);

    try {
      const { error: sendError } = await authClient.phoneNumber.sendOtp({
        phoneNumber: fullPhoneNumber,
      });

      if (sendError) {
        setError(sendError.message ?? "Could not send the code.");
        return;
      }

      setCode("");
      otpRef.current?.clear();
      setOtpSent(true);
      setResendIn(RESEND_AFTER_SECONDS);
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setSending(false);
    }
  }

  async function verifyCode(value: string) {
    if (verifyingRef.current) return;
    if (value.length !== OTP_LENGTH) {
      setError(`Enter the ${OTP_LENGTH}-digit code.`);
      return;
    }

    verifyingRef.current = true;
    setError(null);
    setVerifying(true);

    try {
      const { error: verifyError } = await authClient.phoneNumber.verify({
        phoneNumber: fullPhoneNumber,
        code: value,
      });

      if (verifyError) {
        setError(verifyError.message ?? "Could not verify the code.");
        // Empty the boxes so the next try starts clean; the error stays shown.
        setCode("");
        otpRef.current?.clear();
        otpRef.current?.focus();
        return;
      }
      // Signed in: the root layout swaps this screen out.
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  }

  function changeNumber() {
    setOtpSent(false);
    setCode("");
    setError(null);
  }

  function goBack() {
    if (otpSent) {
      changeNumber();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={otpSent ? "Change number" : "Back"}
          onPress={goBack}
          hitSlop={8}
          style={styles.backButton}
        >
          <Icon name="arrowBack" color={theme.text} />
        </Pressable>
      </View>

      <View style={styles.body}>
        {otpSent ? (
          <>
            <View style={styles.intro}>
              <ThemedText type="title">Enter the 6-digit code</ThemedText>
              <View style={styles.sentTo}>
                <ThemedText themeColor="textSecondary">
                  Sent to +91 {formatPhone(phoneDigits)}
                </ThemedText>
                <Pressable onPress={changeNumber} disabled={verifying} hitSlop={8}>
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    Change
                  </ThemedText>
                </Pressable>
              </View>
            </View>

            <View style={styles.field}>
              <OtpInput
                ref={otpRef}
                numberOfDigits={OTP_LENGTH}
                type="numeric"
                autoFocus
                disabled={verifying}
                textInputProps={{
                  textContentType: "oneTimeCode",
                  autoComplete: "sms-otp",
                }}
                onTextChange={(text) => {
                  setCode(text);
                  // Clearing the boxes after a wrong code must not hide its error.
                  if (text) setError(null);
                }}
                onFilled={(text) => void verifyCode(text)}
                focusColor={theme.accent}
                theme={{
                  containerStyle: styles.otpContainer,
                  pinCodeContainerStyle: {
                    ...styles.otpCell,
                    borderColor: error ? theme.danger : theme.border,
                    backgroundColor: theme.backgroundElement,
                  },
                  focusedPinCodeContainerStyle: { borderColor: theme.accent },
                  filledPinCodeContainerStyle: { borderColor: theme.text },
                  pinCodeTextStyle: {
                    color: theme.text,
                    fontFamily: Fonts?.mono,
                    fontSize: 22,
                  },
                  focusStickStyle: { backgroundColor: theme.accent },
                }}
              />
              <FieldError message={error} />
              {resendIn > 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Resend code in 0:{String(resendIn).padStart(2, "0")}
                </ThemedText>
              ) : (
                <Pressable onPress={sendCode} disabled={sending} hitSlop={8} style={styles.resend}>
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    {sending ? "Sending code…" : "Resend code"}
                  </ThemedText>
                </Pressable>
              )}
            </View>
          </>
        ) : (
          <>
            <View style={styles.intro}>
              <ThemedText type="title">Enter your mobile number</ThemedText>
              <ThemedText themeColor="textSecondary">
                We&apos;ll text you a 6-digit code to sign in.
              </ThemedText>
            </View>

            <View style={styles.field}>
              <View
                style={[
                  styles.phoneRow,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: error ? theme.danger : theme.border,
                  },
                ]}
              >
                <ThemedText style={styles.phonePrefix}>+91</ThemedText>
                <View style={[styles.phoneDivider, { backgroundColor: theme.border }]} />
                <TextInput
                  style={[styles.phoneInput, { color: theme.text }]}
                  value={formatPhone(phoneDigits)}
                  onChangeText={(text) => {
                    setPhoneDigits((prev) => normalizePhoneInput(text, prev));
                    setError(null);
                  }}
                  placeholder="98765 43210"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="number-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  autoFocus
                  accessibilityLabel="Mobile number"
                />
              </View>
              <FieldError message={error} />
            </View>
          </>
        )}
      </View>

      {/* Rides on top of the keyboard; the offset drops the safe-area gap while it is open. */}
      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <View style={[styles.footer, { paddingBottom: insets.bottom + Space.four }]}>
          {otpSent ? (
            <Button
              label="Verify and continue"
              onPress={() => void verifyCode(code)}
              loading={verifying}
              disabled={code.length !== OTP_LENGTH}
            />
          ) : (
            <>
              <Button
                label="Continue"
                onPress={sendCode}
                loading={sending}
                disabled={phoneDigits.length !== PHONE_LENGTH}
              />
              <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                Standard SMS rates may apply.
              </ThemedText>
            </>
          )}
        </View>
      </KeyboardStickyView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Space.page - Space.two,
    paddingVertical: Space.two,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    width: "100%",
    maxWidth: 430,
    alignSelf: "center",
    paddingHorizontal: Space.page,
    paddingTop: Space.four,
    gap: Space.seven,
  },
  intro: {
    gap: Space.two,
  },
  sentTo: {
    flexDirection: "row",
    alignItems: "center",
    gap: Space.two,
  },
  field: {
    gap: Space.three,
  },
  phoneRow: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Space.four,
    borderWidth: 1,
    borderRadius: Radius.control,
  },
  phonePrefix: {
    fontSize: 20,
    fontWeight: "600",
  },
  phoneDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: "stretch",
    marginHorizontal: Space.three,
    marginVertical: Space.three,
  },
  phoneInput: {
    flex: 1,
    paddingVertical: Space.three,
    fontFamily: Fonts?.sans,
    fontSize: 20,
    fontWeight: "500",
    letterSpacing: 0.5,
  },
  otpContainer: {
    gap: Space.two,
  },
  otpCell: {
    flex: 1,
    width: undefined,
    height: 60,
    borderRadius: Radius.control,
  },
  resend: {
    alignSelf: "flex-start",
  },
  footer: {
    width: "100%",
    maxWidth: 430,
    alignSelf: "center",
    paddingHorizontal: Space.page,
    paddingTop: Space.three,
    gap: Space.three,
  },
  center: {
    textAlign: "center",
  },
});

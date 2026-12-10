import { BottomSheetProvider } from '@swmansion/react-native-bottom-sheet';
import { useIsRestoring, useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { authClient } from '@/lib/auth-client';
import { clearPersistedQueryCache, persistOptions, queryClient } from '@/lib/query-client';
import { useEffect } from 'react';
import { type ErrorBoundaryProps, Stack, usePathname, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { PostHogProvider } from 'posthog-react-native';
import { posthog } from '@/lib/posthog';
import { profileQuery } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Space } from '@/constants/theme';
// Keep the native splash (app background colour) up until the first real screen is known.
SplashScreen.preventAutoHideAsync();

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ThemedView style={styles.loading}>
      <View style={styles.errorBox}>
        <ThemedText type="subtitle" style={styles.centerText}>
          Something went wrong
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.centerText}>
          {error.message || 'An unexpected error occurred.'}
        </ThemedText>
        <Button label="Try again" onPress={retry} />
      </View>
    </ThemedView>
  );
}

type OnboardingStatus = 'loading' | 'needed' | 'done' | 'error';

function ScreenTracker() {
  const pathname = usePathname();
  const segments = useSegments();

  useEffect(() => {
    // Normalize dynamic routes (e.g. /deal/[dealId]) so PostHog doesn't record raw UUIDs.
    const routePattern =
      segments.length > 0
        ? '/' + segments.filter((segment) => !segment.startsWith('(')).join('/')
        : pathname;
    posthog?.screen(routePattern || '/');
  }, [pathname, segments]);

  return null;
}

// The provider sits above everything (including the loading and error screens)
// so the root layout itself can use queries, e.g. for the onboarding check.
export default function RootLayout() {
  return (
    // KeyboardProvider tracks the keyboard for react-native-keyboard-controller's components.
    <KeyboardProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <BottomSheetProvider>
          <AppRoot />
        </BottomSheetProvider>
      </PersistQueryClientProvider>
    </KeyboardProvider>
  );
}

function AppRoot() {
  const isRestoring = useIsRestoring();
  const { data: session, isPending } = authClient.useSession();
  const userId = session?.user.id;
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin';

  // Same cache entry as Settings and Farm details. Saving the farm details form
  // writes the new profile into it, which flips this to 'done' and opens the app.
  // The cache (and persisted MMKV snapshot) is cleared on sign-out, so the next farmer is always re-checked.
  const profile = useQuery({ ...profileQuery, enabled: !isRestoring && Boolean(userId) && !isAdmin });

  useEffect(() => {
    if (!session?.user.id) {
      return;
    }

    posthog?.identify(session.user.id);
  }, [session?.user.id]);

  // Phones are often shared in a family: once signed out, drop every cached
  // quote, address and profile (including MMKV persistence) and reset PostHog
  // identity so the next person never inherits the previous farmer's data.
  useEffect(() => {
    if (!isRestoring && !isPending && !userId) {
      clearPersistedQueryCache();
      posthog?.reset();
    }
  }, [isRestoring, isPending, userId]);

  // Cached data wins over a failed background refetch, so a signal drop later
  // never kicks an onboarded farmer back to the error screen.
  const onboardingStatus: OnboardingStatus = isRestoring
    ? 'loading'
    : !session || isAdmin
      ? 'done'
      : profile.data
        ? profile.data.onboarded ? 'done' : 'needed'
        : profile.isError || profile.fetchStatus === 'paused'
          ? 'error' // failed, or offline: shows "Check your connection"; resumes by itself on reconnect
          : 'loading';

  // Hide the splash only once we know which screen to show (sign-in, onboarding,
  // Home or the connection error), so the farmer never sees a spinner or a wrong
  // screen flash past on launch.
  const ready = !isRestoring && !isPending && onboardingStatus !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (isRestoring || isPending || onboardingStatus === 'loading') {
    return (
      <ThemedView style={styles.loading}>
        <ActivityIndicator/>
      </ThemedView>
    )
  }

  if (onboardingStatus === 'error') {
    return (
      <ThemedView style={styles.loading}>
        <View style={styles.errorBox}>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            Could not reach Farmbridge. Check your connection and try again.
          </ThemedText>
          <Button label="Try again" onPress={() => void profile.refetch()} />
          <Button
            label="Sign out"
            variant="outline"
            onPress={() => authClient.signOut()}
          />
        </View>
      </ThemedView>
    )
  }

  if (session && isAdmin) {
    return (
      <ThemedView style={styles.loading}>
        <View style={styles.errorBox}>
          <ThemedText type="subtitle" style={styles.centerText}>
            Admin account
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            This mobile app is for farmers. Use the Farmbridge web dashboard to manage prices, quotes, and deals.
          </ThemedText>
          <Button
            label="Sign out"
            variant="outline"
            onPress={() => authClient.signOut()}
          />
        </View>
      </ThemedView>
    )
  }

  const content = (
    <>
      <ScreenTracker />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        <Stack.Protected guard={Boolean(session) && onboardingStatus === 'needed'}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>

        <Stack.Protected guard={Boolean(session) && onboardingStatus === 'done'}>
          <Stack.Screen name="(farmer)" />
        </Stack.Protected>
      </Stack>
    </>
  )

  // Screens are tracked by ScreenTracker via Expo Router's usePathname.
  // PostHog's own screen capture expects plain React Navigation and runs
  // before Expo Router's navigator mounts, so keep it off.
  return posthog ? (
    <PostHogProvider client={posthog} autocapture={{ captureScreens: false }}>
      {content}
    </PostHogProvider>
  ) : content
}
const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    width: '100%',
    maxWidth: 430,
    paddingHorizontal: Space.page,
    gap: Space.three,
  },
  centerText: {
    textAlign: 'center',
  },
});

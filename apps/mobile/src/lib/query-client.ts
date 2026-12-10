import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import type { PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { AppState, Platform } from 'react-native';
import { createMMKV, type MMKV } from 'react-native-mmkv';

const PERSIST_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const PERSIST_KEY = 'farmbridge-rq-v1';

// Only persist non-sensitive read caches so farmers can view prices, quotes, deals,
// pickup dates, and payment receipts offline. Bank accounts and IFSC lookups stay memory-only.
const PERSISTABLE_ROOT_KEYS = new Set(['profile', 'price', 'quotes', 'addresses']);

const mmkv: MMKV | null =
  Platform.OS === 'web' ? null : createMMKV({ id: 'farmbridge-query-cache' });

const syncStorage =
  Platform.OS === 'web'
    ? typeof window !== 'undefined'
      ? window.localStorage
      : undefined
    : {
        getItem: (key: string) => mmkv?.getString(key) ?? null,
        setItem: (key: string, value: string) => {
          mmkv?.set(key, value);
        },
        removeItem: (key: string) => {
          mmkv?.remove(key);
        },
      };

export const queryPersister = createSyncStoragePersister({
  storage: syncStorage,
  key: PERSIST_KEY,
  throttleTime: 1000,
});

export const persistOptions: PersistQueryClientProviderProps['persistOptions'] = {
  persister: queryPersister,
  maxAge: PERSIST_MAX_AGE_MS,
  dehydrateOptions: {
    // Never persist mutations (quotes/saves must never replay stale payloads later).
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: (query) =>
      query.state.status === 'success' && PERSISTABLE_ROOT_KEYS.has(String(query.queryKey[0])),
  },
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Screens show cached data instantly and refresh in the background after this.
      staleTime: 30_000,
      // Keep restored offline data eligible for hydration across app restarts.
      gcTime: PERSIST_MAX_AGE_MS,
      // Rural networks drop requests often; a couple of retries hides most blips.
      retry: 2,
    },
    mutations: {
      // Saves never wait in a hidden offline queue: they try now and, if offline,
      // fail with a clear message (see actionErrorMessage). A queued save could be
      // lost if the app is closed, and a queued quote could land at a stale price.
      networkMode: 'always',
    },
  },
});

/** Wipes both the in-memory query cache and persisted MMKV/localStorage snapshot on sign-out. */
export function clearPersistedQueryCache() {
  queryClient.clear();
  if (mmkv) {
    mmkv.clearAll();
  } else if (typeof window !== 'undefined') {
    window.localStorage.removeItem(PERSIST_KEY);
  }
}

// On the web build, TanStack Query already listens to the browser's focus and online events.
if (Platform.OS !== 'web') {
  // Pause requests while offline and resume them when the phone reconnects,
  // instead of failing with "Could not load…" on every signal drop.
  onlineManager.setEventListener((setOnline) => {
    let initialized = false;

    const isReachable = (state: Network.NetworkState) =>
      Boolean(state.isConnected) && state.isInternetReachable !== false;

    const subscription = Network.addNetworkStateListener((state) => {
      initialized = true;
      setOnline(isReachable(state));
    });

    Network.getNetworkStateAsync()
      .then((state) => {
        if (!initialized) setOnline(isReachable(state));
      })
      .catch(() => {
        // getNetworkStateAsync can reject on some platforms; the listener still covers changes.
      });

    return subscription.remove;
  });

  // Refetch stale data when the farmer switches back to the app.
  focusManager.setEventListener((handleFocus) => {
    const subscription = AppState.addEventListener('change', (status) => {
      handleFocus(status === 'active');
    });
    return () => subscription.remove();
  });
}

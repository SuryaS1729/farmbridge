import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

/** True while the containing Expo Router screen is focused. */
export function useIsScreenFocused() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused;
}

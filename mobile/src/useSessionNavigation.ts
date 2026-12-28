import { useCallback } from "react";
import { router } from "expo-router";

type Destination = "/seller" | "/buyer" | "/buyer-cart" | "/login";

// Replace the stack via Expo Router's official API when the account changes.
// Avoids navigation.resetRoot() silently stalling on Android with Expo Router v6.
export function useSessionNavigation() {
  return useCallback(
    (path: Destination, params?: { role: "seller" | "buyer"; expired: "1" }) => {
      try {
        if (router.canDismiss?.()) {
          router.dismissAll();
        }
      } catch {
        // Ignore when there are no screens to dismiss.
      }

      if (params) {
        router.replace({ pathname: path, params } as any);
      } else {
        router.replace(path as any);
      }
    },
    []
  );
}

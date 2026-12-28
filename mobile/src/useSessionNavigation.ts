import { useCallback } from "react";
import { router, useNavigationContainerRef } from "expo-router";

type Destination = "/seller" | "/buyer" | "/buyer-cart" | "/login";

// Replace the entire stack when the account changes. Android Back must never
// reveal a screen mounted with the previous account's orders or profile.
export function useSessionNavigation() {
  const navigation = useNavigationContainerRef();
  return useCallback(
    (path: Destination, params?: { role: "seller" | "buyer"; expired: "1" }) => {
      const routeName = path.slice(1);
      const nextRoute = params ? { name: routeName, params } : { name: routeName };

      try {
        if (navigation?.isReady?.() && navigation.getRootState?.()?.key) {
          navigation.resetRoot({ index: 0, routes: [nextRoute] });
          return;
        }
      } catch (err) {
        console.warn("[SessionNav] resetRoot failed, falling back to router.replace:", err);
      }

      try {
        if (router.canDismiss?.()) {
          router.dismissAll();
        }
      } catch {}

      if (params) {
        router.replace({ pathname: path, params } as any);
      } else {
        router.replace(path as any);
      }
    },
    [navigation]
  );
}

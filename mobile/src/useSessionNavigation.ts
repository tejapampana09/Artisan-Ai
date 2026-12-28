import { useCallback } from "react";
import { useNavigationContainerRef } from "expo-router";

type Destination = "/seller" | "/buyer" | "/buyer-cart" | "/login";

// Replace the entire stack when the account changes. Android Back must never
// reveal a screen mounted with the previous account's orders or profile.
export function useSessionNavigation() {
  const navigation = useNavigationContainerRef();
  return useCallback((path: Destination, params?: { role: "seller" | "buyer"; expired: "1" }) => {
    navigation.resetRoot({ index: 0, routes: [{ name: path.slice(1), params }] });
  }, [navigation]);
}

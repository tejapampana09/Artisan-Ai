import { accountScope } from "./sessionPolicy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";
import { getSession } from "./storage";

export interface SavedAddress {
  id: string;       // string locally (could be numeric from backend)
  backendId?: number; // set when synced with backend
  name: string;
  phone?: string;
  pincode: string;
  addressLine: string;
  city?: string;
  state?: string;
  tag: "HOME" | "WORK" | "OTHER";
  isDefault?: boolean;
}

export const STORAGE_SAVED_ADDRESSES = "artisan_saved_addresses_list";
export const STORAGE_ACTIVE_DELIVERY_ADDRESS = "artisan_saved_delivery_address";

type AddressListener = (addresses: SavedAddress[], activeAddress: SavedAddress | null) => void;
const listeners = new Set<AddressListener>();

export function subscribeAddresses(listener: AddressListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyListeners(addresses: SavedAddress[], active: SavedAddress | null) {
  listeners.forEach((fn) => {
    try {
      fn(addresses, active);
    } catch {}
  });
}

/** Map a backend address object to local SavedAddress shape */
function fromBackend(b: any): SavedAddress {
  return {
    id: String(b.id),
    backendId: b.id,
    name: b.name,
    phone: b.phone ?? undefined,
    pincode: b.pincode,
    addressLine: b.address_line,
    city: b.city ?? undefined,
    state: b.state ?? undefined,
    tag: (b.tag as "HOME" | "WORK" | "OTHER") || "HOME",
    isDefault: !!b.is_default,
  };
}

// Never attach an unowned address from an older install to the next account.
async function addressBook() {
  const session = await getSession("MARKETPLACE");
  const scope = accountScope(session);
  const suffix = scope || "guest";
  return { scope, token: session.token ?? undefined, list: STORAGE_SAVED_ADDRESSES + "_" + suffix,
    active: STORAGE_ACTIVE_DELIVERY_ADDRESS + "_" + suffix };
}

type Book = Awaited<ReturnType<typeof addressBook>>;

export async function savedDeliveryLine() {
  return AsyncStorage.getItem((await addressBook()).active);
}

export async function setDeliveryLine(address: string) {
  await AsyncStorage.setItem((await addressBook()).active, address);
}

export async function getSavedAddresses(): Promise<SavedAddress[]> {
  return readList(await addressBook());
}

async function readList(book: Book): Promise<SavedAddress[]> {
  try {
    const raw = await AsyncStorage.getItem(book.list);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}
  return [];
}

async function persistLocalAddresses(book: Book, addresses: SavedAddress[]) {
  await AsyncStorage.setItem(book.list, JSON.stringify(addresses));
}

// ─── Backend-first fetch ─────────────────────────────────────────────────────

/**
 * Refresh local cache from backend (when logged in).
 * Falls back silently to local cache on any error.
 */
export async function refreshAddressesFromBackend(): Promise<SavedAddress[]> {
  const book = await addressBook();
  try {
    if (!book.scope) return readList(book);
    const backendList: any[] = await api.getAddresses(book.token);
    if ((await addressBook()).scope !== book.scope) return [];
    const mapped = backendList.map(fromBackend);
    await persistLocalAddresses(book, mapped);
    const active = mapped.find((a) => a.isDefault) || mapped[0] || null;
    if (active) {
      await AsyncStorage.setItem(
        book.active,
        `${active.addressLine}${active.pincode ? `, ${active.pincode}` : ""}`
      );
    } else {
      await AsyncStorage.removeItem(book.active);
    }
    if ((await addressBook()).scope !== book.scope) return [];
    notifyListeners(mapped, active);
    return mapped;
  } catch {
    return (await addressBook()).scope === book.scope ? readList(book) : [];
  }
}

export async function getActiveDeliveryAddress(): Promise<SavedAddress | null> {
  try {
    const book = await addressBook();
    const addresses = await readList(book);
    const activeRaw = await AsyncStorage.getItem(book.active);

    if (activeRaw) {
      const found = addresses.find(
        (a) =>
          a.addressLine === activeRaw ||
          `${a.addressLine}, ${a.pincode}` === activeRaw
      );
      if (found) return found;
      return {
        id: "active_default",
        name: "You",
        pincode: "",
        addressLine: activeRaw,
        tag: "HOME",
        isDefault: true,
      };
    }

    if (addresses.length > 0) {
      return addresses.find((a) => a.isDefault) || addresses[0];
    }
  } catch {}
  return null;
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export async function saveAddress(
  addr: Omit<SavedAddress, "id"> & { id?: string }
): Promise<SavedAddress[]> {
  const book = await addressBook();
  const loggedIn = Boolean(book.scope);

  // If editing an existing backend address
  if (loggedIn && addr.id && !addr.id.startsWith("addr_")) {
    const bid = Number(addr.id);
    if (!isNaN(bid)) {
      try {
        await api.updateAddress(bid, {
          name: addr.name,
          phone: addr.phone,
          pincode: addr.pincode,
          address_line: addr.addressLine,
          city: addr.city,
          state: addr.state,
          tag: addr.tag,
          is_default: addr.isDefault,
        }, book.token);
        return refreshAddressesFromBackend();
      } catch {}
    }
  }

  if (loggedIn && (!addr.id || addr.id.startsWith("addr_"))) {
    try {
      await api.createAddress({
        name: addr.name,
        phone: addr.phone,
        pincode: addr.pincode,
        address_line: addr.addressLine,
        city: addr.city,
        state: addr.state,
        tag: addr.tag || "HOME",
        is_default: addr.isDefault,
      }, book.token);
      return refreshAddressesFromBackend();
    } catch {}
  }

  // Offline fallback
  if ((await addressBook()).scope !== book.scope) throw new Error("Account changed. Please reopen addresses.");
  const current = await readList(book);
  const id = addr.id || `addr_${Date.now()}`;
  const newAddr: SavedAddress = {
    ...addr,
    id,
    isDefault: addr.isDefault ?? current.length === 0,
  };

  const existingIndex = current.findIndex((a) => a.id === id);
  let updated: SavedAddress[];
  if (existingIndex >= 0) {
    updated = [...current];
    updated[existingIndex] = newAddr;
  } else {
    updated = [newAddr, ...current];
  }

  if (newAddr.isDefault) {
    updated = updated.map((a) => ({ ...a, isDefault: a.id === id }));
    await AsyncStorage.setItem(
      book.active,
      `${newAddr.addressLine}${newAddr.pincode ? `, ${newAddr.pincode}` : ""}`
    );
  }

  await persistLocalAddresses(book, updated);
  notifyListeners(updated, newAddr.isDefault ? newAddr : null);
  return updated;
}

export async function selectDeliveryAddress(address: SavedAddress): Promise<void> {
  const book = await addressBook();
  const loggedIn = Boolean(book.scope);
  if (loggedIn && address.backendId) {
    try {
      await api.setDefaultAddress(address.backendId, book.token);
      await refreshAddressesFromBackend();
      return;
    } catch {}
  }

  // Offline fallback
  if ((await addressBook()).scope !== book.scope) throw new Error("Account changed. Please reopen addresses.");
  const current = await readList(book);
  const updated = current.map((a) => ({ ...a, isDefault: a.id === address.id }));
  const addrString = `${address.addressLine}${address.pincode ? `, ${address.pincode}` : ""}`;
  await AsyncStorage.setItem(book.active, addrString);
  await persistLocalAddresses(book, updated);
  notifyListeners(updated, { ...address, isDefault: true });
}

export async function deleteAddress(id: string): Promise<SavedAddress[]> {
  const book = await addressBook();
  const loggedIn = Boolean(book.scope);
  const bid = Number(id);
  if (loggedIn && !isNaN(bid) && !id.startsWith("addr_")) {
    try {
      await api.deleteAddress(bid, book.token);
      return refreshAddressesFromBackend();
    } catch {}
  }

  // Offline fallback
  if ((await addressBook()).scope !== book.scope) throw new Error("Account changed. Please reopen addresses.");
  const current = await readList(book);
  const updated = current.filter((a) => a.id !== id);
  await persistLocalAddresses(book, updated);
  const active = updated.find((a) => a.isDefault) || updated[0] || null;
  if (active) {
    await AsyncStorage.setItem(
      book.active,
      `${active.addressLine}${active.pincode ? `, ${active.pincode}` : ""}`
    );
  } else {
    await AsyncStorage.removeItem(book.active);
  }
  notifyListeners(updated, active);
  return updated;
}

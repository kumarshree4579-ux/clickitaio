// Shared address cache — persists to localStorage, syncs across cart/checkout
const ADDR_KEY = 'saved_addresses';
const SEL_KEY = 'selected_address_id';

export interface CachedAddress {
  _id: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  location?: { lat: number; lng: number };
  isDefault?: boolean;
}

export function getCachedAddresses(): CachedAddress[] {
  try {
    return JSON.parse(localStorage.getItem(ADDR_KEY) || '[]');
  } catch {
    return [];
  }
}

export function setCachedAddresses(addresses: CachedAddress[]) {
  localStorage.setItem(ADDR_KEY, JSON.stringify(addresses));
}

export function getSelectedAddressId(): string | null {
  return localStorage.getItem(SEL_KEY);
}

export function setSelectedAddressId(id: string | null) {
  if (id) localStorage.setItem(SEL_KEY, id);
  else localStorage.removeItem(SEL_KEY);
}

export function getSelectedAddress(): CachedAddress | null {
  const id = getSelectedAddressId();
  if (!id) return null;
  const all = getCachedAddresses();
  return all.find(a => a._id === id) ?? all[0] ?? null;
}

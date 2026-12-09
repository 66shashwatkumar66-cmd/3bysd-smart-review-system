import { CardRecord } from '../types';

/**
 * Browser-local card cache used by the public review page for instant repeat
 * loads. Deliberately isolated from the Firestore-backed lookup module so the
 * customer bundle never imports Firebase.
 */
export const STORAGE_KEY = '3dbysd_smart_reviews_cards';

/**
 * Updates a single card record in the local storage cache without clobbering other cards.
 */
export function updateLocalStorageCard(card: CardRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    let list: CardRecord[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];
    const idx = list.findIndex((c) => c.id.toLowerCase() === card.id.toLowerCase());
    if (idx !== -1) {
      list[idx] = card;
    } else {
      list.push(card);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore localStorage quota or private browsing errors
  }
}

/**
 * Retrieves a card from local storage cache if available.
 */
export function getCachedCard(id: string): CardRecord | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as CardRecord[];
    if (!Array.isArray(list)) return null;
    return list.find((c) => c.id.toLowerCase() === id.trim().toLowerCase()) || null;
  } catch {
    return null;
  }
}

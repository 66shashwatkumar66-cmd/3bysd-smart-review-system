import { Advertisement } from '../types';
import { db } from '../firebaseCore';
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  increment,
} from 'firebase/firestore';

// Public (customer-facing) ad helpers. Firebase Core/Firestore only — no Auth,
// no admin API layer — so this module is safe to ship on the QR review route.
const ADS_COLLECTION = 'ads';
const ADS_STORAGE_KEY = '3dbysd_smart_reviews_ads';

/**
 * Validates that a destination URL uses safe protocols (http, https).
 */
export function isSafeUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

/**
 * Checks whether an advertisement is currently eligible for public display.
 */
export function isAdCurrentlyEligible(ad: Advertisement): boolean {
  if (ad.status !== 'active') return false;
  if (ad.placement === 'disabled') return false;

  const now = Date.now();
  if (ad.startDate) {
    const start = new Date(ad.startDate).getTime();
    if (!isNaN(start) && now < start) return false;
  }
  if (ad.endDate) {
    const end = new Date(ad.endDate).getTime();
    if (!isNaN(end) && now > end) return false;
  }

  return true;
}

/**
 * Fetches publicly eligible advertisements: Cloud Firestore first, then the
 * server REST fallback on transient failure.
 */
export async function fetchAdsPublic(): Promise<Advertisement[]> {
  let adsList: Advertisement[] = [];
  let loadedFromFirestore = false;

  try {
    const snap = await getDocs(collection(db, ADS_COLLECTION));
    snap.forEach((d) => {
      adsList.push({ id: d.id, ...(d.data() as Omit<Advertisement, 'id'>) } as Advertisement);
    });
    loadedFromFirestore = true;
  } catch (err) {
    console.warn('Firestore fetchAds notice:', err);
  }

  if (!loadedFromFirestore) {
    try {
      const res = await fetch('/api/ads?public=true');
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.ads)) {
          adsList = data.ads;
        }
      }
    } catch (netErr) {
      console.warn('Server fetchAds notice:', netErr);
    }
  }

  if (typeof localStorage !== 'undefined' && adsList.length > 0) {
    try {
      localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(adsList));
    } catch {}
  }

  return adsList
    .filter(isAdCurrentlyEligible)
    .sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

/**
 * Atomically increments an ad impression in Cloud Firestore (matches isPublicAdMetricIncrement rule).
 */
export async function recordAdImpression(id: string): Promise<void> {
  if (!id) return;
  try {
    await updateDoc(doc(db, ADS_COLLECTION, id), {
      impressions: increment(1),
    });
  } catch {
    // Non-blocking fire and forget
  }
}

/**
 * Atomically increments an ad click in Cloud Firestore (matches isPublicAdMetricIncrement rule).
 */
export async function recordAdClick(id: string): Promise<void> {
  if (!id) return;
  try {
    await updateDoc(doc(db, ADS_COLLECTION, id), {
      clicks: increment(1),
    });
  } catch {
    // Non-blocking fire and forget
  }
}

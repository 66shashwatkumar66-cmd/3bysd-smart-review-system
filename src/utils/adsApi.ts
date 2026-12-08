import { Advertisement, AdPlacement } from '../types';
import { db } from '../firebaseCore';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { cleanForFirestore } from './firestoreClean';
import { isCurrentAuthMaster, getAuthHeaders } from './api';
import {
  isSafeUrl,
  isAdCurrentlyEligible,
  fetchAdsPublic,
  recordAdImpression,
  recordAdClick,
} from './ads';

// Admin-facing ad layer (save/delete + full visibility). The public helpers are
// re-exported so existing callers keep one import site.
export { isSafeUrl, isAdCurrentlyEligible, recordAdImpression, recordAdClick };

const ADS_COLLECTION = 'ads';
const ADS_STORAGE_KEY = '3dbysd_smart_reviews_ads';

/**
 * Fetches advertisements directly from Cloud Firestore (authoritative),
 * falling back to Server REST API only on transient network failure.
 * Public callers delegate to the Firebase-free public module.
 */
export async function fetchAds(forPublic: boolean = false): Promise<Advertisement[]> {
  if (forPublic) {
    return fetchAdsPublic();
  }

  let adsList: Advertisement[] = [];
  let loadedFromFirestore = false;

  // 1. Query Cloud Firestore FIRST
  try {
    const snap = await getDocs(collection(db, ADS_COLLECTION));
    snap.forEach((d) => {
      adsList.push({ id: d.id, ...(d.data() as Omit<Advertisement, 'id'>) } as Advertisement);
    });
    loadedFromFirestore = true;
  } catch (err) {
    console.warn('Firestore fetchAds notice:', err);
  }

  // 2. Fallback to Server REST API only if Firestore failed
  if (!loadedFromFirestore) {
    try {
      // Send the Firebase ID token so a Master Admin still sees paused/scheduled
      // campaigns; anonymous visitors only ever get eligible ads.
      const res = await fetch('/api/ads', {
        headers: await getAuthHeaders(),
      });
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

  return adsList.sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

/**
 * Saves or updates an advertisement directly in Cloud Firestore (Master Admin only).
 */
export async function saveAd(
  adData: Partial<Advertisement> & { name: string; targetUrl: string },
  _adminEmail?: string
): Promise<Advertisement> {
  if (!isCurrentAuthMaster()) {
    throw new Error('Only Master Admin can create or edit advertisements.');
  }

  if (!isSafeUrl(adData.targetUrl)) {
    throw new Error('Destination URL must start with https:// or http://');
  }

  if (adData.imageUrl && adData.imageUrl.trim() && !isSafeUrl(adData.imageUrl) && !adData.imageUrl.trim().startsWith('data:image/')) {
    throw new Error('Image URL must start with https://, http://, or be a valid uploaded image.');
  }

  const now = new Date().toISOString();
  const id = adData.id || `ad-${Date.now().toString(36)}`;

  const fullAd: Advertisement = {
    id,
    name: String(adData.name).trim(),
    advertiser: String(adData.advertiser || 'Sponsored').trim(),
    headline: String(adData.headline || '').trim(),
    description: adData.description ? String(adData.description).trim() : undefined,
    imageUrl: adData.imageUrl ? String(adData.imageUrl).trim() : undefined,
    targetUrl: String(adData.targetUrl).trim(),
    ctaText: adData.ctaText ? String(adData.ctaText).trim() : 'Learn More',
    placement: (adData.placement as AdPlacement) || 'below_draft',
    status: adData.status || 'active',
    startDate: adData.startDate ? String(adData.startDate).trim() : undefined,
    endDate: adData.endDate ? String(adData.endDate).trim() : undefined,
    priority: Number(adData.priority) || 10,
    impressions: Number(adData.impressions) || 0,
    clicks: Number(adData.clicks) || 0,
    createdAt: adData.createdAt || now,
    updatedAt: now,
  };

  const sanitized = cleanForFirestore(fullAd);

  try {
    await setDoc(doc(db, ADS_COLLECTION, id), sanitized);
  } catch (err: any) {
    throw new Error(
      err?.code === 'permission-denied'
        ? 'Permission denied: Master Admin Google authentication required to save advertisements.'
        : err?.message || 'Failed to save advertisement to Firestore.'
    );
  }

  return fullAd;
}

/**
 * Deletes an advertisement from Cloud Firestore (Master Admin only).
 */
export async function deleteAd(id: string, _adminEmail?: string): Promise<boolean> {
  if (!isCurrentAuthMaster()) {
    throw new Error('Only Master Admin can delete advertisements.');
  }

  try {
    await deleteDoc(doc(db, ADS_COLLECTION, id));
  } catch (err: any) {
    throw new Error(
      err?.code === 'permission-denied'
        ? 'Permission denied: Master Admin authentication required to delete advertisements.'
        : err?.message || 'Failed to delete advertisement.'
    );
  }

  return true;
}

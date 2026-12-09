import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CardRecord, CustomerLoadState } from '../types';
import { extractCardId, isValidCardId } from '../utils/cardId';
import { getCachedCard } from '../utils/cardCache';
import { lookupPublicCard, recordPublicScan } from './publicApi';
import { DEMO_CARD, DEMO_CARD_ID } from './demoCard';
import { CustomerReviewView } from '../components/CustomerReviewView';

/**
 * Public QR/NFC entry point. Mounted only for /r|c|review|nfc/:id routes and
 * deliberately imports nothing from Firebase Auth or the admin API layer, so
 * the scan path stays as small as possible.
 */
export function CustomerRoot() {
  const initialTargetId = typeof window !== 'undefined' ? extractCardId() : null;

  const [customerCardId, setCustomerCardId] = useState<string | null>(initialTargetId);
  const [customerCard, setCustomerCard] = useState<CardRecord | null>(() =>
    initialTargetId === DEMO_CARD_ID
      ? DEMO_CARD
      : initialTargetId
        ? getCachedCard(initialTargetId)
        : null
  );
  const [customerLoadState, setCustomerLoadState] = useState<CustomerLoadState>(() => {
    if (!initialTargetId) return 'loading';
    if (!isValidCardId(initialTargetId)) return 'invalid_id';
    if (initialTargetId === DEMO_CARD_ID) return 'success';
    return getCachedCard(initialTargetId) ? 'success' : 'loading';
  });
  const [customerErrorMessage, setCustomerErrorMessage] = useState<string | null>(null);

  const activeLookupReqIdRef = useRef(0);

  const fetchCustomerCard = useCallback(async (targetId: string, recordScan: boolean = true) => {
    const reqId = ++activeLookupReqIdRef.current;

    if (targetId === DEMO_CARD_ID) {
      setCustomerCard(DEMO_CARD);
      setCustomerLoadState('success');
      setCustomerErrorMessage(null);
      return;
    }

    if (!isValidCardId(targetId)) {
      setCustomerLoadState('invalid_id');
      setCustomerCard(null);
      setCustomerErrorMessage(`"${targetId}" is not a valid stand identifier.`);
      return;
    }

    const cached = getCachedCard(targetId);
    if (cached) {
      setCustomerCard(cached);
      setCustomerLoadState('success');
    } else {
      setCustomerLoadState('loading');
      setCustomerErrorMessage(null);
    }

    try {
      const result = await lookupPublicCard(targetId);

      if (activeLookupReqIdRef.current !== reqId) return;

      if (result.status === 'success' && result.card) {
        setCustomerCard(result.card);
        setCustomerLoadState('success');
        setCustomerErrorMessage(null);
        if (recordScan) {
          // Fire-and-forget: the page must render even if analytics is down.
          void recordPublicScan(result.card.id);
        }
      } else if (result.status === 'not_found') {
        setCustomerCard(null);
        setCustomerLoadState('not_found');
        setCustomerErrorMessage(result.errorMessage || null);
      } else if (result.status === 'invalid_id') {
        setCustomerCard(null);
        setCustomerLoadState('invalid_id');
        setCustomerErrorMessage(result.errorMessage || null);
      } else {
        if (!cached) {
          setCustomerCard(null);
          setCustomerLoadState('error');
          setCustomerErrorMessage(result.errorMessage || 'Unable to connect to the stand service.');
        }
      }
    } catch (err: any) {
      if (activeLookupReqIdRef.current !== reqId) return;
      if (!cached) {
        setCustomerCard(null);
        setCustomerLoadState('error');
        setCustomerErrorMessage(err.message || 'Connection failed.');
      }
    }
  }, []);

  useEffect(() => {
    const checkPath = () => {
      const targetCardId = extractCardId();
      if (targetCardId) {
        setCustomerCardId(targetCardId);
        // Real customer scan route -> record immutable scan log & increment scansCount
        fetchCustomerCard(targetCardId, true);
      } else {
        // No card id left (history navigation) — hand over to the admin shell.
        window.location.assign('/');
      }
    };

    checkPath();
    window.addEventListener('popstate', checkPath);
    return () => window.removeEventListener('popstate', checkPath);
  }, [fetchCustomerCard]);

  const handleRetryCustomerLookup = () => {
    if (customerCardId) {
      setCustomerLoadState('loading');
      setCustomerErrorMessage(null);
      fetchCustomerCard(customerCardId, false);
    }
  };

  const isDemoMode = customerCardId === DEMO_CARD_ID;

  return (
    <CustomerReviewView
      card={customerCard}
      cardId={customerCardId || ''}
      loadState={customerLoadState}
      isLoading={customerLoadState === 'loading'}
      demoMode={isDemoMode}
      errorMessage={customerErrorMessage}
      onRetry={handleRetryCustomerLookup}
      onBackToAdmin={() => {
        window.location.assign('/');
      }}
    />
  );
}

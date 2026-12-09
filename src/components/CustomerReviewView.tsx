import React, { useState, useEffect, useId, useRef, useMemo } from 'react';
import { CardRecord, ReviewLanguage, ReviewTone, Advertisement } from '../types';
import { CustomerReviewSkeleton } from './CustomerReviewSkeleton';
import { getDemoReview } from '../customer/demoCard';
import { generateAiReview, extractErrorMessage, extractReviewText } from '../utils/reviewClient';
import { fetchAdsPublic, recordAdImpression, recordAdClick, isSafeUrl } from '../utils/ads';
import { isSafeHttpUrl } from '../utils/safeUrl';
import {
  Star,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  ChevronLeft,
  Coffee,
  Heart,
  Users,
  Clock,
  DollarSign,
  Sparkle,
  Smile,
  Award,
  Zap,
  MessageSquare,
  RefreshCw,
  Languages,
  AlertCircle,
  Share2,
  ChevronDown,
  X,
} from 'lucide-react';

import { CustomerLoadState } from '../types';
import { formatWhatsAppUrl, formatInstagramUrl } from '../utils/socialLinks';
import { isSubscriptionAccessible, formatDisplayDate } from '../utils/subscription';

interface CustomerReviewViewProps {
  card: CardRecord | null;
  cardId: string;
  onBackToAdmin?: () => void;
  isSimulator?: boolean;
  demoMode?: boolean;
  isLoading?: boolean;
  loadState?: CustomerLoadState;
  errorMessage?: string | null;
  onRetry?: () => void;
}

const DEFAULT_EXPERIENCE_TAGS = [
  { id: 'Food & Drinks', label: 'Food & Drinks', icon: Coffee },
  { id: 'Friendly Staff', label: 'Friendly Staff', icon: Users },
  { id: 'Cosy Ambience', label: 'Cosy Ambience', icon: Heart },
  { id: 'Fast Service', label: 'Fast Service', icon: Clock },
  { id: 'Great Value', label: 'Great Value', icon: DollarSign },
  { id: 'Clean & Welcoming', label: 'Clean & Welcoming', icon: Sparkle },
];

const RATING_LABELS: Record<number, string> = {
  5: '5 Stars · Exceptional Experience!',
  4: '4 Stars · Really Great Visit',
  3: '3 Stars · Good Experience',
  2: '2 Stars · Fair / Room for Improvement',
  1: '1 Star · Below Expectations',
};

const TONE_OPTIONS: { id: ReviewTone; label: string; desc: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'casual', label: 'Casual & Friendly', desc: 'Warm, conversational & approachable', icon: Smile },
  { id: 'warm', label: 'Warm & Appreciative', desc: 'Heartfelt thanks & hospitality', icon: Heart },
  { id: 'professional', label: 'Professional & Polished', desc: 'Clear, articulate & objective', icon: Award },
  { id: 'enthusiastic', label: 'Enthusiastic', desc: 'High energy & vibrant praise', icon: Zap },
  { id: 'direct', label: 'Simple & Direct', desc: 'Concise & straight to the point', icon: MessageSquare },
];

/**
 * Discreet, high-trust Advertisement Component
 */
const SponsoredAdCard: React.FC<{
  ad: Advertisement;
  onAdClick: (ad: Advertisement) => void;
}> = ({ ad, onAdClick }) => {
  const safeTarget = isSafeUrl(ad.targetUrl) ? ad.targetUrl : '#';

  return (
    <div className="bg-white rounded-2xl p-3 border border-slate-200/90 shadow-2xs hover:border-blue-300 transition-all text-left">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
          Sponsored · {ad.advertiser || 'Partner'}
        </span>
        <span className="text-[10px] text-slate-400 font-medium">Ad</span>
      </div>
      <div className="flex items-start gap-3">
        {ad.imageUrl && (
          <img
            src={ad.imageUrl}
            alt={ad.headline || ad.name}
            loading="lazy"
            decoding="async"
            className="w-12 h-12 object-cover rounded-xl border border-slate-100 shrink-0"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
        )}
        <div className="flex-1 min-w-0">
          <h4 className="text-xs font-bold text-slate-900 leading-snug line-clamp-1">
            {ad.headline || ad.name}
          </h4>
          {ad.description && (
            <p className="text-[11px] text-slate-500 leading-snug mt-0.5 line-clamp-2">
              {ad.description}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between">
            <a
              href={safeTarget}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onAdClick(ad)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1A73E8] hover:text-[#1557B0] hover:underline"
            >
              <span>{ad.ctaText || 'Learn More'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CustomerReviewView: React.FC<CustomerReviewViewProps> = ({
  card,
  cardId,
  onBackToAdmin,
  isSimulator = false,
  demoMode = false,
  isLoading = false,
  loadState,
  errorMessage,
  onRetry,
}) => {
  const notesInputId = useId();
  const reviewDraftId = useId();

  // Dynamic tags list: Use customKeywords if configured on card, otherwise defaults
  const activeTagsList = useMemo(() => {
    if (Array.isArray(card?.customKeywords) && card.customKeywords.length > 0) {
      const normalized = card.customKeywords
        .map((kw) => (typeof kw === 'string' ? kw.trim() : extractReviewText(kw)))
        .filter(Boolean);
      if (normalized.length > 0) {
        return normalized.map((kw) => ({
          id: kw,
          label: kw,
          icon: Sparkles,
        }));
      }
    }
    return DEFAULT_EXPERIENCE_TAGS;
  }, [card?.customKeywords]);

  // AI Assistant Mode toggle: defaults to true if undefined, false if explicitly false
  const effectiveAiReviewEnabled = card?.aiReviewEnabled !== false;

  const [rating, setRating] = useState<number>(5);
  // No review keywords should be pre-selected on initial load
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customNotes, setCustomNotes] = useState<string>('');

  // No language selected by default: 'en' | 'hinglish' | null
  const [language, setLanguage] = useState<ReviewLanguage | null>(null);

  // No tone selected by default: ReviewTone | null
  const [tone, setTone] = useState<ReviewTone | null>(null);

  // Recent drafts session history (kept in component state to avoid duplicates)
  const [recentDrafts, setRecentDrafts] = useState<string[]>([]);
  const [generatedReview, setGeneratedReview] = useState<string>('');
  const [hasGenerated, setHasGenerated] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [redirected, setRedirected] = useState<boolean>(false);

  // Concurrency, debounce & race-condition control for AI review generation
  const abortControllerRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const requestIdRef = useRef<number>(0);

  const clearPendingDebounce = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearPendingDebounce();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Advertisements state
  const [ads, setAds] = useState<Advertisement[]>([]);
  const impressionsTrackedRef = useRef<Set<string>>(new Set());

  // Stay Connected social popup state
  const [isStayConnectedOpen, setIsStayConnectedOpen] = useState<boolean>(false);
  const whatsappUrl = useMemo(() => formatWhatsAppUrl(card?.whatsapp), [card?.whatsapp]);
  const instagramUrl = useMemo(() => formatInstagramUrl(card?.instagram), [card?.instagram]);
  const hasSocialLinks = Boolean(whatsappUrl || instagramUrl);

  // Load public eligible ads
  useEffect(() => {
    if (demoMode) return;
    let mounted = true;
    fetchAdsPublic()
      .then((eligibleAds) => {
        if (mounted) {
          setAds(eligibleAds);
        }
      })
      .catch((err) => {
        console.warn('Failed to load ads for review view:', err);
      });
    return () => {
      mounted = false;
    };
  }, [demoMode]);

  // Track impressions once per session per ad ID
  useEffect(() => {
    ads.forEach((ad) => {
      if (ad.placement !== 'disabled' && !impressionsTrackedRef.current.has(ad.id)) {
        impressionsTrackedRef.current.add(ad.id);
        recordAdImpression(ad.id);
      }
    });
  }, [ads]);

  const handleAdClick = (ad: Advertisement) => {
    recordAdClick(ad.id);
  };

  // Group ads by placement
  const adsByPlacement = useMemo(() => {
    const map: Record<string, Advertisement[]> = {
      below_biz_info: [],
      between_sections: [],
      below_draft: [],
      footer: [],
    };
    ads.forEach((ad) => {
      if (map[ad.placement]) {
        map[ad.placement].push(ad);
      }
    });
    return map;
  }, [ads]);

  // Cross-card isolation: cleanly reset state whenever the active card changes
  const currentCardKey = card?.id || cardId;
  const prevCardKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevCardKeyRef.current !== null && prevCardKeyRef.current !== currentCardKey) {
      clearPendingDebounce();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      inFlightRef.current = false;
      requestIdRef.current += 1;
      setSelectedTags([]);
      setRating(5);
      setCustomNotes('');
      setRecentDrafts([]);
      setGeneratedReview('');
      setHasGenerated(false);
      setIsGenerating(false);
      setGenerationError(null);
      setTone(null);
      setLanguage(null);
    }
    prevCardKeyRef.current = currentCardKey;
  }, [currentCardKey]);

  // Sync selected tags if card's custom keywords list changes in customizer
  useEffect(() => {
    if (Array.isArray(card?.customKeywords) && card.customKeywords.length > 0) {
      const normalizedSet = new Set(
        card.customKeywords
          .map((kw) => (typeof kw === 'string' ? kw.trim() : extractReviewText(kw)))
          .filter(Boolean)
      );
      setSelectedTags((prev) => prev.filter((t) => normalizedSet.has(t)));
    }
  }, [card?.customKeywords]);

  const isAssigned = Boolean(card && card.status === 'assigned');
  const effectiveBusinessName =
    card?.businessName?.trim() || (isAssigned ? 'Our Business' : `Card #${cardId} Review Stand`);
  const effectiveCategory = card?.category?.trim() || 'Customer Experience';
  const effectiveBusinessDescription =
    card?.businessDescription?.trim() ||
    card?.promptStarter?.trim() ||
    (card?.notes &&
    !card.notes.toLowerCase().includes('stand') &&
    !card.notes.toLowerCase().includes('batch') &&
    !card.notes.toLowerCase().includes('unassigned')
      ? card.notes.trim()
      : '');

  // Subscription access validation
  const subCheck = useMemo(() => isSubscriptionAccessible(card), [card]);

  const handleGenerate = async (
    explicitTone?: ReviewTone | null,
    explicitLang?: ReviewLanguage | null,
    explicitRating?: number,
    explicitTags?: string[]
  ) => {
    clearPendingDebounce();

    const activeTone = explicitTone !== undefined ? explicitTone : tone;
    const activeLang = explicitLang !== undefined ? explicitLang : language;
    const activeRating = explicitRating !== undefined ? explicitRating : rating;
    const activeTags = explicitTags !== undefined ? explicitTags : selectedTags;

    // Do not generate if required options (language and tone) are not selected
    if (!activeTone || !activeLang) return;

    // Prevent duplicate explicit button clicks (including rapid mobile double-taps before re-render)
    const isExplicitButtonClick =
      explicitTone === undefined &&
      explicitLang === undefined &&
      explicitRating === undefined &&
      explicitTags === undefined;
    if (isExplicitButtonClick && (isGenerating || inFlightRef.current)) {
      return;
    }

    // If AI Assistant Mode is OFF, card is disabled, or subscription is not accessible in production, do not generate reviews
    if (
      !effectiveAiReviewEnabled ||
      (!isSimulator && card?.status === 'disabled') ||
      (!isSimulator && !subCheck.accessible)
    ) {
      return;
    }

    if (demoMode) {
      const review = getDemoReview(activeLang, activeRating, recentDrafts);
      setGeneratedReview(review);
      setHasGenerated(true);
      setRecentDrafts((prev) => [review, ...prev.filter((draft) => draft !== review)].slice(0, 6));
      setGenerationError(null);
      setCopied(false);
      setRedirected(false);
      return;
    }

    // Cancel any previous in-flight generation request so only the latest option selection wins
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    inFlightRef.current = true;
    const currentRequestId = ++requestIdRef.current;

    setIsGenerating(true);
    setCopied(false);
    setGenerationError(null);

    try {
      const res = await generateAiReview(
        {
          businessName: effectiveBusinessName,
          category: effectiveCategory,
          businessDescription: effectiveBusinessDescription || undefined,
          rating: activeRating,
          tags: activeTags,
          notes: customNotes.trim() || undefined,
          language: activeLang,
          tone: activeTone,
          recentDrafts: recentDrafts.slice(0, 2).map((draft) => draft.slice(0, 500)),
          cardId: card?.id || cardId,
          aiReviewEnabled: effectiveAiReviewEnabled,
        },
        controller.signal
      );

      // Ignore outdated response if a newer request has started
      if (currentRequestId !== requestIdRef.current) return;

      const normalizedReview =
        extractReviewText(res?.review) || extractReviewText(res?.reviewText);

      if (res?.success && normalizedReview) {
        setGeneratedReview(normalizedReview);
        setHasGenerated(true);
        setRecentDrafts((prev) =>
          [normalizedReview, ...prev.filter((d) => d !== normalizedReview)].slice(0, 6)
        );
        setGenerationError(null);
      } else {
        setGenerationError(
          extractErrorMessage(
            res?.error ?? res?.message,
            'Unable to generate your review right now. Please tap Try Again.'
          )
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || currentRequestId !== requestIdRef.current) {
        return;
      }
      setGenerationError(
        extractErrorMessage(
          err,
          'Unable to connect to the review service. Please check your connection and try again.'
        )
      );
    } finally {
      if (currentRequestId === requestIdRef.current) {
        inFlightRef.current = false;
        setIsGenerating(false);
      }
    }
  };

  const scheduleDebouncedGenerate = (
    nextTone: ReviewTone,
    nextLang: ReviewLanguage,
    nextRating: number,
    nextTags: string[]
  ) => {
    if (demoMode) {
      handleGenerate(nextTone, nextLang, nextRating, nextTags);
      return;
    }
    clearPendingDebounce();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      handleGenerate(nextTone, nextLang, nextRating, nextTags);
    }, 300);
  };

  const handleLanguageChange = (newLang: ReviewLanguage) => {
    if (newLang === language) return;
    setLanguage(newLang);
    // If tone is also selected, automatically generate or regenerate review
    if (tone) {
      handleGenerate(tone, newLang, rating, selectedTags);
    }
  };

  const handleToneChange = (newTone: ReviewTone) => {
    if (newTone === tone) return;
    setTone(newTone);
    // If language is also selected, automatically generate or regenerate review
    if (language) {
      handleGenerate(newTone, language, rating, selectedTags);
    }
  };

  const handleRatingChange = (newRating: number) => {
    setRating(newRating);
    if (language && tone) {
      scheduleDebouncedGenerate(tone, language, newRating, selectedTags);
    }
  };

  const toggleTag = (tagId: string) => {
    const updated = selectedTags.includes(tagId)
      ? selectedTags.filter((t) => t !== tagId)
      : [...selectedTags, tagId];
    setSelectedTags(updated);
    if (language && tone) {
      scheduleDebouncedGenerate(tone, language, rating, updated);
    }
  };

  // Single guarded destination: never render or navigate to a non-http(s) URL.
  const safeGoogleReviewUrl = useMemo(
    () => (isSafeHttpUrl(card?.googleReviewUrl) ? String(card?.googleReviewUrl).trim() : ''),
    [card?.googleReviewUrl]
  );

  const handleCopyAndRedirect = async () => {
    const reviewToCopy = generatedReview.trim();

    try {
      if (reviewToCopy && navigator.clipboard) {
        await navigator.clipboard.writeText(reviewToCopy);
      }
    } catch (err) {
      console.warn('Clipboard write failed:', err);
    }

    setCopied(true);
    if (demoMode) {
      setRedirected(false);
      return;
    }
    setRedirected(true);

    // Open target Google Review URL if configured
    if (safeGoogleReviewUrl) {
      if (isSimulator) {
        window.open(safeGoogleReviewUrl, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = safeGoogleReviewUrl;
      }
    }
  };

  // Determine effective asynchronous state:
  // If explicit loadState is provided, respect it.
  // Otherwise fall back to isLoading flag:
  // - If isLoading: 'loading'
  // - If card is present: 'success'
  // - In simulator mode: 'success'
  // - Otherwise: 'loading' (CRITICAL: never assume null card is 'not_found' unless confirmed!)
  const effectiveLoadState: CustomerLoadState =
    loadState || (isLoading ? 'loading' : card ? 'success' : isSimulator ? 'success' : 'loading');

  // Show the review layout immediately while card details load.
  if (effectiveLoadState === 'loading') {
    return <CustomerReviewSkeleton />;
  }

  // State 2: Invalid Card ID (malformed, empty, or illegal characters)
  if (effectiveLoadState === 'invalid_id') {
    return (
      <div className="min-h-screen bg-[#FDFCFB] flex flex-col justify-center items-center p-6 text-slate-900 antialiased">
        <div className="max-w-sm w-full bg-white rounded-3xl p-8 border border-slate-200/90 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
            <AlertCircle className="w-7 h-7 text-amber-600" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              Invalid Stand Link
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              The link or QR code does not contain a valid stand identifier. Please verify the QR code or link.
            </p>
          </div>
          {onBackToAdmin ? (
            <button
              onClick={onBackToAdmin}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Back to Dashboard
            </button>
          ) : (
            <a
              href="/"
              className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Return to Home
            </a>
          )}
        </div>
      </div>
    );
  }

  // State 3: Recoverable network or service connection failure
  if (effectiveLoadState === 'error') {
    return (
      <div className="min-h-screen bg-[#FDFCFB] flex flex-col justify-center items-center p-6 text-slate-900 antialiased">
        <div className="max-w-sm w-full bg-white rounded-3xl p-8 border border-slate-200/90 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <AlertCircle className="w-7 h-7 text-rose-600" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              Unable to Connect
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {extractErrorMessage(
                errorMessage,
                `A temporary network issue prevented us from reaching Stand #${cardId}. Please check your connection and try again.`
              )}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="flex items-center gap-1.5 px-4 py-2 bg-[#1A73E8] hover:bg-[#1557B0] text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            )}
            {onBackToAdmin ? (
              <button
                type="button"
                onClick={onBackToAdmin}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Back to Dashboard
              </button>
            ) : (
              <a
                href="/"
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-block"
              >
                Home
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  // State 4: Genuine Not Found (Confirmed absent in both Firestore and server database)
  if (effectiveLoadState === 'not_found' && !isSimulator) {
    return (
      <div className="min-h-screen bg-[#FDFCFB] flex flex-col justify-center items-center p-6 text-slate-900 antialiased">
        <div className="max-w-sm w-full bg-white rounded-3xl p-8 border border-slate-200/90 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
            <AlertCircle className="w-7 h-7 text-amber-600" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              Business Configuration Not Found
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Could not retrieve business details for Stand #{cardId}. Please verify the QR code or link.
            </p>
          </div>
          {onBackToAdmin ? (
            <button
              onClick={onBackToAdmin}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Back to Dashboard
            </button>
          ) : (
            <a
              href="/"
              className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Return to Home
            </a>
          )}
        </div>
      </div>
    );
  }

  // State 4.5: Disabled QR Card (Explicitly deactivated by Master Admin)
  if (!isSimulator && card && card.status === 'disabled') {
    return (
      <div className="min-h-screen bg-[#FDFCFB] flex flex-col justify-center items-center p-6 text-slate-900 antialiased">
        <div className="max-w-sm w-full bg-white rounded-3xl p-8 border border-slate-200/90 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <AlertCircle className="w-7 h-7 text-rose-600" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
              This QR stand is currently disabled.
            </h1>
            <p className="text-xs text-slate-500 mt-2">
              Please contact the business for assistance with Stand #{cardId}.
            </p>
          </div>
          {onBackToAdmin ? (
            <button
              onClick={onBackToAdmin}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Back to Dashboard
            </button>
          ) : (
            <a
              href="/"
              className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Return to Home
            </a>
          )}
        </div>
      </div>
    );
  }

  // State 5: QR Subscription Inactive or Expired (Clean customer-facing message)
  if (!isSimulator && card && !subCheck.accessible) {
    const isUpcoming = subCheck.status === 'upcoming';
    return (
      <div className="min-h-screen bg-[#FDFCFB] flex flex-col justify-center items-center p-6 text-slate-900 antialiased selection:bg-amber-100">
        <div className="max-w-sm w-full bg-white rounded-3xl p-8 border border-slate-200/90 shadow-sm text-center space-y-4">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto border ${
              isUpcoming
                ? 'bg-amber-50 text-amber-600 border-amber-200'
                : 'bg-rose-50 text-rose-600 border-rose-200'
            }`}
          >
            {isUpcoming ? (
              <Clock className="w-7 h-7 text-amber-600" />
            ) : (
              <AlertCircle className="w-7 h-7 text-rose-600" />
            )}
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
              {isUpcoming
                ? 'This QR subscription is not active yet.'
                : 'This QR subscription has expired. Please contact the business for assistance.'}
            </h1>
            <p className="text-xs text-slate-500 mt-2">
              {isUpcoming && card.subscriptionStartDate && (
                <span>
                  Valid starting from <strong>{formatDisplayDate(card.subscriptionStartDate)}</strong>.
                </span>
              )}
              {!isUpcoming && card.subscriptionEndDate && (
                <span>
                  Subscription ended on <strong>{formatDisplayDate(card.subscriptionEndDate)}</strong>.
                </span>
              )}
              {!card.subscriptionStartDate && !card.subscriptionEndDate && (
                <span>Please reach out to the business management to renew this Stand.</span>
              )}
            </p>
          </div>
          {onBackToAdmin ? (
            <button
              onClick={onBackToAdmin}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Back to Dashboard
            </button>
          ) : (
            <a
              href="/"
              className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Return to Home
            </a>
          )}
        </div>
      </div>
    );
  }

  // Review Experience: either AI Assistant Mode OR Direct Google Review Mode
  return (
    <div className="min-h-screen bg-[#FDFCFB] flex flex-col justify-between text-slate-900 antialiased selection:bg-amber-100 selection:text-amber-900">
      {/* Top Mobile Bar */}
      <div className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-100 px-4 py-3">
        <div className="max-w-md mx-auto flex items-center justify-between">
          {onBackToAdmin ? (
            <button
              onClick={onBackToAdmin}
              className="flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          ) : (
            <span className="text-xs font-bold tracking-tight text-slate-900 flex items-center gap-1.5">
              <div className="flex items-center gap-0.5">
                <span className="w-2 h-2 rounded-full bg-[#4285F4]" />
                <span className="w-2 h-2 rounded-full bg-[#EA4335]" />
                <span className="w-2 h-2 rounded-full bg-[#FBBC05]" />
                <span className="w-2 h-2 rounded-full bg-[#34A853]" />
              </div>
              <span>{effectiveAiReviewEnabled ? 'Google Review Assistant' : 'Google Reviews'}</span>
            </span>
          )}

          {safeGoogleReviewUrl && (
            <a
              href={safeGoogleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-[#1A73E8] hover:underline flex items-center gap-1"
            >
              <span>{effectiveAiReviewEnabled ? 'Skip to Google' : 'Open Google'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-md w-full mx-auto px-4 py-6 space-y-5 flex-1">
        {/* Unassigned Demo Banner if testing unconfigured card */}
        {!isAssigned && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl text-xs text-blue-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <span><strong>Card #{cardId}</strong> · Live Interactive Preview</span>
            </div>
            {onBackToAdmin && (
              <button
                onClick={onBackToAdmin}
                className="px-2.5 py-1 bg-white hover:bg-blue-100 text-[#1A73E8] font-bold rounded-lg border border-blue-200 transition-colors"
              >
                Configure in Admin
              </button>
            )}
          </div>
        )}

        {/* Business Branding Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs text-center space-y-2">
          {demoMode && (
            <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700">
              3DBYSD Demo · No live AI calls
            </span>
          )}
          {card?.logoUrl ? (
            <div className="w-16 h-16 rounded-2xl p-1 mx-auto shadow-sm border border-slate-200 bg-white overflow-hidden flex items-center justify-center">
              <img
                src={card.logoUrl}
                alt={effectiveBusinessName}
                decoding="async"
                className="w-full h-full object-contain rounded-xl"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            </div>
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#4285F4] to-[#34A853] p-0.5 mx-auto shadow-sm">
              <div className="w-full h-full bg-white rounded-[14px] flex items-center justify-center font-bold text-xl text-slate-900">
                {effectiveBusinessName.charAt(0).toUpperCase()}
              </div>
            </div>
          )}
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-tight">
              {card?.customHeadline || effectiveBusinessName}
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {effectiveCategory}
            </p>
          </div>
          <p className="text-xs text-slate-600 pt-1">
            {effectiveAiReviewEnabled
              ? 'Tap your rating below to craft your 5-star review in seconds.'
              : 'Tap your rating below to leave your review directly on Google.'}
          </p>
        </div>

        {/* AD PLACEMENT 1: Below Business Info */}
        {adsByPlacement.below_biz_info && adsByPlacement.below_biz_info.length > 0 && (
          <div className="space-y-2">
            {adsByPlacement.below_biz_info.map((ad) => (
              <SponsoredAdCard key={ad.id} ad={ad} onAdClick={handleAdClick} />
            ))}
          </div>
        )}

        {/* Step 1: Star Rating */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Your Rating
            </span>
            <span className="text-xs font-semibold text-amber-600">
              {RATING_LABELS[rating]}
            </span>
          </div>

          <div className="flex items-center justify-center gap-2 py-2">
            {[1, 2, 3, 4, 5].map((star) => {
              const isFilled = star <= rating;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => handleRatingChange(star)}
                  className="p-1 sm:p-2 rounded-2xl transition-transform active:scale-90 hover:scale-105 focus:outline-none"
                  aria-label={`Rate ${star} stars`}
                >
                  <Star
                    className={`w-9 h-9 sm:w-10 sm:h-10 transition-colors ${
                      isFilled
                        ? 'fill-amber-400 text-amber-400 drop-shadow-xs'
                        : 'text-slate-200 fill-slate-50'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* AD PLACEMENT 2: Between Sections */}
        {adsByPlacement.between_sections && adsByPlacement.between_sections.length > 0 && (
          <div className="space-y-2">
            {adsByPlacement.between_sections.map((ad) => (
              <SponsoredAdCard key={ad.id} ad={ad} onAdClick={handleAdClick} />
            ))}
          </div>
        )}

        {/* CONDITIONAL BRANCH: AI ASSISTANT ON vs OFF */}
        {effectiveAiReviewEnabled ? (
          <>
            {/* Step 2: Experience Highlights */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Experience Highlights
                </span>
                <span className="text-[11px] text-slate-400">Select any that apply</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {activeTagsList.map((tag) => {
                  const Icon = tag.icon;
                  const isSelected = selectedTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs font-semibold transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-amber-50/80 border-amber-300 text-amber-950 shadow-2xs'
                          : 'bg-slate-50/80 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-amber-600' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{tag.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Optional Customer Words / Notes */}
              <div className="pt-2">
                <label htmlFor={notesInputId} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Any specific dish, drink, or staff member mention? (Optional)
                </label>
                <input
                  id={notesInputId}
                  type="text"
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleGenerate();
                    }
                  }}
                  placeholder="e.g. delicious iced latte, quick service, friendly Rahul..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A73E8] focus:bg-white transition-all"
                />
              </div>
            </div>

            {/* Step 3: Language & Tone Customizer */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  3. Language & Tone
                </span>
                <span className="text-[11px] font-semibold text-blue-600 flex items-center gap-1">
                  <Languages className="w-3.5 h-3.5" />
                  <span>Multi-Style</span>
                </span>
              </div>

              {/* Language Selector */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Language
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLanguageChange('en')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border active:scale-95 cursor-pointer ${
                      language === 'en'
                        ? 'bg-blue-50/70 border-blue-300 text-blue-950 shadow-2xs ring-1 ring-blue-400/40'
                        : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>English</span>
                    <span className={`text-[10px] font-normal ${language === 'en' ? 'text-blue-700' : 'text-slate-400'}`}>(Fluent)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLanguageChange('hinglish')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border active:scale-95 cursor-pointer ${
                      language === 'hinglish'
                        ? 'bg-blue-50/70 border-blue-300 text-blue-950 shadow-2xs ring-1 ring-blue-400/40'
                        : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>Hinglish</span>
                    <span className={`text-[10px] font-normal ${language === 'hinglish' ? 'text-blue-700' : 'text-slate-400'}`}>(हिन्दी-Eng)</span>
                  </button>
                </div>
              </div>

              {/* Tone Selector */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Review Tone
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TONE_OPTIONS.map((t) => {
                    const isSelected = tone === t.id;
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleToneChange(t.id)}
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all active:scale-95 cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/70 border-blue-300 text-blue-950 shadow-2xs ring-1 ring-blue-400/40'
                            : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${isSelected ? 'text-[#1A73E8]' : 'text-slate-400'}`} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold leading-tight truncate">
                            {t.label}
                          </div>
                          <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                            {t.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* Step 4: Generated Review Draft */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  4. Review Draft (Editable)
                </span>
                <div className="flex items-center gap-2">
                  {!isGenerating && !generationError && (hasGenerated || Boolean(generatedReview)) ? (
                    <span className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span className="capitalize">{tone} · {language === 'hinglish' ? 'Hinglish' : 'English'}</span>
                    </span>
                  ) : isGenerating ? (
                    <span className="text-[11px] text-[#1A73E8] font-semibold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#1A73E8] animate-ping" />
                      <span>Generating...</span>
                    </span>
                  ) : (!language || !tone) ? (
                    <span className="text-[11px] text-amber-600 font-medium">
                      Selection needed
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-medium">
                      Ready to generate
                    </span>
                  )}
                </div>
              </div>

              {/* State D – Error */}
              {!isGenerating && generationError && (
                <div className="space-y-3.5">
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-800 space-y-2 animate-fadeIn">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-rose-900">Review Generation Notice</div>
                        <div className="text-[11px] text-rose-700 mt-0.5 leading-relaxed">
                          {extractErrorMessage(
                            generationError,
                            'Unable to generate your review right now. Please tap Try Again.'
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGenerationError(null)}
                        className="text-rose-400 hover:text-rose-700 font-bold cursor-pointer p-0.5"
                        aria-label="Dismiss error"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleGenerate()}
                    className="w-full h-12 rounded-2xl bg-[#1A73E8] hover:bg-[#1557B0] active:bg-[#154696] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-amber-300" />
                    <span>Try Again</span>
                  </button>
                </div>
              )}

              {/* State B – Generating */}
              {isGenerating && (
                <div className="space-y-3.5">
                  <div className="h-32 rounded-2xl bg-slate-50 border border-slate-200 p-6 flex flex-col items-center justify-center space-y-2.5">
                    <div className="w-6 h-6 border-2 border-[#1A73E8] border-t-transparent rounded-full animate-spin" />
                    <div className="text-center">
                      <div className="text-xs sm:text-sm font-bold text-slate-800">
                        Creating your personalized review...
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Tailoring to {effectiveBusinessName} in {language === 'hinglish' ? 'Hinglish' : 'English'}
                      </div>
                    </div>
                  </div>

                  {/* Disabled button preventing duplicate generation requests while one is in progress */}
                  <button
                    type="button"
                    disabled
                    className="w-full h-12 sm:h-13 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 font-bold text-sm flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
                  >
                    <Sparkles className="w-4 h-4 animate-spin text-amber-500" />
                    <span>Creating your personalized review...</span>
                  </button>
                </div>
              )}

              {/* State A1 – Required options not yet selected (Customer must choose language and tone) */}
              {!isGenerating && !generationError && (!language || !tone) && !generatedReview && (
                <div className="space-y-3.5">
                  <div className="p-6 rounded-2xl bg-slate-50/80 border border-dashed border-slate-200 text-center space-y-2.5">
                    <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#1A73E8] mx-auto flex items-center justify-center border border-blue-100/80 shadow-2xs">
                      <Sparkles className="w-5 h-5 text-[#1A73E8]" />
                    </div>
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900">
                        Select your preferred language and tone to generate your review.
                      </h4>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto mt-1 leading-relaxed">
                        Tap your preferred options in Step 3 above. As soon as both are selected, your review will generate automatically.
                      </p>
                    </div>

                    {/* Visual status checklist pills */}
                    <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-all ${
                          language
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {language ? `✓ ${language === 'hinglish' ? 'Hinglish' : 'English'} selected` : '○ Select Language'}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-all ${
                          tone
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {tone ? `✓ ${tone.charAt(0).toUpperCase() + tone.slice(1)} tone` : '○ Select Tone'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled
                    className="w-full h-12 sm:h-13 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 font-bold text-sm sm:text-base flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
                  >
                    <Sparkles className="w-4 h-4 text-slate-300" />
                    <span>Select Language & Tone to Generate</span>
                  </button>
                </div>
              )}

              {/* State A2 – Initial (Both language and tone chosen, awaiting first review or retry) */}
              {!isGenerating && !generationError && language && tone && !hasGenerated && !generatedReview && (
                <div className="space-y-3.5">
                  <div className="p-6 rounded-2xl bg-slate-50/80 border border-dashed border-slate-200 text-center space-y-2">
                    <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#1A73E8] mx-auto flex items-center justify-center border border-blue-100/80 shadow-2xs">
                      <Sparkles className="w-5 h-5 text-[#1A73E8]" />
                    </div>
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900">
                        Your review will appear here.
                      </h4>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto mt-1 leading-relaxed">
                        Choose your preferred language and tone, then generate your review.
                      </p>
                    </div>
                  </div>

                  {/* Clear Generate My Review button */}
                  <button
                    type="button"
                    onClick={() => handleGenerate()}
                    disabled={isGenerating}
                    className="w-full h-12 sm:h-13 rounded-2xl bg-[#1A73E8] hover:bg-[#1557B0] active:bg-[#154696] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md shadow-blue-500/25 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>Generate My Review</span>
                  </button>
                </div>
              )}

              {/* State C – Generated (Display in editable text area, word count, Try Another Version, Copy & Open) */}
              {!isGenerating && !generationError && (hasGenerated || Boolean(generatedReview)) && (
                <div className="space-y-3">
                  <div className="relative">
                    <textarea
                      id={reviewDraftId}
                      rows={4}
                      value={generatedReview}
                      onChange={(e) => setGeneratedReview(e.target.value)}
                      placeholder="Your review will appear here..."
                      className="w-full p-3.5 text-xs sm:text-sm bg-slate-50/70 border border-slate-200 rounded-2xl text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1A73E8] focus:bg-white resize-none"
                    />
                  </div>

                  {/* Word count & Try Another Version */}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                    <span>
                      {generatedReview.trim() ? generatedReview.trim().split(/\s+/).filter(Boolean).length : 0} words
                    </span>
                    <button
                      type="button"
                      onClick={() => handleGenerate()}
                      disabled={isGenerating}
                      className="text-[#1A73E8] hover:underline font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Try Another Version</span>
                    </button>
                  </div>

                  {/* Primary Action Button: Copy & Open Google Review */}
                  <button
                    type="button"
                    onClick={handleCopyAndRedirect}
                    disabled={!generatedReview.trim() || isGenerating}
                    className="w-full h-13 rounded-2xl bg-[#1A73E8] hover:bg-[#1557B0] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-5 h-5 text-emerald-300" />
                        <span>{demoMode ? 'Demo Review Copied' : 'Review Copied! Opening Google...'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>{demoMode ? 'Copy Demo Review' : 'Copy & Open Google Review'}</span>
                        {!demoMode && <ExternalLink className="w-4 h-4 ml-1 opacity-80" />}
                      </>
                    )}
                  </button>

                  {/* Fallback button if browser popup blocker or mobile tab didn't navigate */}
                  {redirected && safeGoogleReviewUrl && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-1.5 animate-fadeIn">
                      <p className="text-xs text-emerald-900 font-semibold">
                        Draft copied to your clipboard! Paste into Google:
                      </p>
                      <a
                        href={safeGoogleReviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#34A853] text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-2xs"
                      >
                        <span>Tap here to submit on Google</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Option to skip AI directly to Google */}
              {safeGoogleReviewUrl && (
                <div className="text-center pt-1">
                  <a
                    href={safeGoogleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-slate-400 hover:text-[#1A73E8] transition-colors inline-flex items-center gap-1"
                  >
                    <span>Prefer to write manually? Skip directly to Google</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          </>
        ) : (
          /* DIRECT GOOGLE REVIEW CARD (AI ASSISTANT MODE OFF) */
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center mx-auto border border-amber-200/60">
              <Star className="w-6 h-6 fill-amber-400 text-amber-400" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">
                You're rating {effectiveBusinessName} {rating} Star{rating > 1 ? 's' : ''}!
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                Tap the button below to share your rating and review directly on Google.
              </p>
            </div>

            {safeGoogleReviewUrl ? (
              <a
                href={safeGoogleReviewUrl}
                target={isSimulator ? '_blank' : '_self'}
                rel="noopener noreferrer"
                className="w-full h-12 rounded-2xl bg-[#1A73E8] hover:bg-[#1557B0] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all"
              >
                <span>Write Review on Google</span>
                <ExternalLink className="w-4 h-4 ml-1 opacity-80" />
              </a>
            ) : (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                Google review link is not configured yet for this stand.
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              You will be redirected straight to the official Google Review form for {effectiveBusinessName}.
            </p>
          </div>
        )}

        {/* AD PLACEMENT 3: Below Draft / Below Action Card */}
        {adsByPlacement.below_draft && adsByPlacement.below_draft.length > 0 && (
          <div className="space-y-2">
            {adsByPlacement.below_draft.map((ad) => (
              <SponsoredAdCard key={ad.id} ad={ad} onAdClick={handleAdClick} />
            ))}
          </div>
        )}

        {/* LET'S CONNECT: Business WhatsApp & Instagram Links */}
        {hasSocialLinks && (
          <div className="relative pt-3 pb-2 flex flex-col items-center">
            <button
              type="button"
              onClick={() => setIsStayConnectedOpen((prev) => !prev)}
              aria-expanded={isStayConnectedOpen}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 sm:py-3.5 rounded-full bg-[#16A34A] hover:bg-[#15803D] active:bg-[#166534] text-white text-sm sm:text-base font-bold shadow-md shadow-emerald-700/20 hover:shadow-lg hover:shadow-emerald-700/30 transition-all active:scale-[0.98] cursor-pointer"
            >
              <Share2 className="w-4 h-4 sm:w-5 sm:h-5 text-white shrink-0" />
              <span>Let's Connect</span>
              <ChevronDown
                className={`w-4 h-4 sm:w-4.5 sm:h-4.5 text-white/90 transition-transform duration-200 shrink-0 ${
                  isStayConnectedOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Let's Connect Popup / Dropdown */}
            {isStayConnectedOpen && (
              <>
                {/* Backdrop to close on click outside */}
                <div
                  className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-[1px]"
                  onClick={() => setIsStayConnectedOpen(false)}
                />

                <div className="fixed sm:absolute bottom-4 sm:bottom-12 inset-x-4 sm:inset-x-auto sm:w-80 z-40 bg-white rounded-2xl border border-slate-200 shadow-xl p-4 space-y-3 animate-fadeIn">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#16A34A] flex items-center justify-center">
                        <Share2 className="w-4 h-4" />
                      </div>
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        Let's Connect
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsStayConnectedOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                      aria-label="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-snug">
                    Connect with <strong>{effectiveBusinessName}</strong> on social platforms:
                  </p>

                  <div className="space-y-2 pt-1">
                    {/* WhatsApp Option */}
                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setIsStayConnectedOpen(false)}
                        className="flex items-center gap-3 p-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-800 transition-all hover:scale-[1.01] active:scale-[0.99] group text-left"
                      >
                        <div className="w-9 h-9 rounded-xl bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                          <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                            <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0012.04 2zm5.79 14.07c-.24.67-1.4 1.24-1.93 1.32-.48.08-1.1.11-1.78-.11-.42-.14-.96-.32-1.66-.62-2.97-1.29-4.88-4.32-5.03-4.52-.15-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.16 1.03-2.45.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.19.01.44-.07.69.53.25.6.86 2.1.94 2.26.08.16.13.35.03.55-.1.2-.15.33-.3.5-.15.18-.32.4-.46.54-.15.15-.31.32-.13.63.18.31.8 1.32 1.72 2.14 1.18 1.05 2.18 1.38 2.49 1.53.31.15.49.13.67-.08.19-.21.79-.92 1-1.24.21-.31.42-.26.7-.16.29.11 1.82.86 2.13 1.02.31.15.52.23.6.35.08.13.08.74-.16 1.41z" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">
                            WhatsApp
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Chat directly on WhatsApp
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-700 transition-colors shrink-0" />
                      </a>
                    )}

                    {/* Instagram Option */}
                    {instagramUrl && (
                      <a
                        href={instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setIsStayConnectedOpen(false)}
                        className="flex items-center gap-3 p-2.5 rounded-xl border border-pink-200/80 bg-pink-50/40 hover:bg-pink-50 hover:border-pink-300 text-slate-800 transition-all hover:scale-[1.01] active:scale-[0.99] group text-left"
                      >
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] text-white flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                          <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-slate-900 group-hover:text-pink-800 transition-colors">
                            Instagram
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Follow on Instagram
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-pink-700 transition-colors shrink-0" />
                      </a>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* AD PLACEMENT 4: Footer Ad */}
        {adsByPlacement.footer && adsByPlacement.footer.length > 0 && (
          <div className="space-y-2">
            {adsByPlacement.footer.map((ad) => (
              <SponsoredAdCard key={ad.id} ad={ad} onAdClick={handleAdClick} />
            ))}
          </div>
        )}
      </div>

      {/* Clean Footer */}
      <footer className="text-center py-4 text-[11px] text-slate-400 border-t border-slate-100 bg-white/60">
        <div className="max-w-md mx-auto px-4 flex items-center justify-between">
          <span>{effectiveBusinessName}</span>
          <span>{effectiveAiReviewEnabled ? 'Google Review Assistant' : 'Google Review Direct'}</span>
        </div>
      </footer>
    </div>
  );
};

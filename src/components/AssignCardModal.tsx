import React, { useState, useEffect, useId } from 'react';
import { X, ExternalLink, HelpCircle, Check, MapPin, Store, Sparkles, Radio, Copy, Tag, Calendar, Clock3 } from 'lucide-react';
import { CardRecord, AdminUser, UserProfile } from '../types';
import { getCardScanUrl } from '../utils/url';
import { validateWhatsAppInput, validateInstagramInput } from '../utils/socialLinks';
import { isSafeHttpUrl } from '../utils/safeUrl';
import { useDialogA11y } from '../hooks/useDialogA11y';
import {
  getSubscriptionStatus,
  validateSubscriptionDates,
  getPresetDates,
} from '../utils/subscription';

interface AssignCardModalProps {
  card: CardRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (id: string, updates: Partial<CardRecord>) => Promise<void>;
  activeAdmin?: AdminUser;
  isMaster?: boolean;
  users?: UserProfile[];
}

export const AssignCardModal: React.FC<AssignCardModalProps> = ({
  card,
  isOpen,
  onClose,
  onSave,
  activeAdmin,
  isMaster = true,
  users = [],
}) => {
  const businessNameId = useId();
  const categoryId = useId();
  const googleUrlId = useId();
  const notesId = useId();
  const statusId = useId();
  const assignedUserId = useId();
  const keywordsId = useId();
  const whatsappId = useId();
  const instagramId = useId();
  const startDateId = useId();
  const endDateId = useId();
  const dialogTitleId = useId();

  const dialogRef = useDialogA11y(Boolean(isOpen && card), onClose);

  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState('');
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'available' | 'assigned' | 'disabled'>('assigned');
  const [aiReviewEnabled, setAiReviewEnabled] = useState<boolean>(true);
  const [whatsapp, setWhatsapp] = useState<string>('');
  const [instagram, setInstagram] = useState<string>('');
  const [subscriptionStartDate, setSubscriptionStartDate] = useState<string>('');
  const [subscriptionEndDate, setSubscriptionEndDate] = useState<string>('');
  const [assignedToEmail, setAssignedToEmail] = useState<string>('');
  const [assignedToName, setAssignedToName] = useState<string>('');
  const [assignedToUid, setAssignedToUid] = useState<string>('');
  const [customKeywordsText, setCustomKeywordsText] = useState<string>('');
  const [showHelper, setShowHelper] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nfcCopied, setNfcCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (card) {
      setBusinessName(card.businessName || '');
      setCategory(card.category || '');
      setGoogleReviewUrl(card.googleReviewUrl || '');
      setNotes(card.notes || '');
      // Non-master select only exposes 'assigned' and 'disabled'; keep state aligned with visible option
      setStatus(!isMaster && card.status === 'available' ? 'assigned' : (card.status || 'available'));
      setAiReviewEnabled(card.aiReviewEnabled !== false);
      setWhatsapp(card.whatsapp || '');
      setInstagram(card.instagram || '');
      setSubscriptionStartDate(card.subscriptionStartDate || '');
      setSubscriptionEndDate(card.subscriptionEndDate || '');
      setAssignedToEmail(card.assignedToEmail || '');
      setAssignedToName(card.assignedToName || '');
      setAssignedToUid(card.assignedToUid || '');
      setCustomKeywordsText(card.customKeywords ? card.customKeywords.join(', ') : '');
      setError('');
    }
  }, [card, isMaster]);

  if (!isOpen || !card) return null;

  const canToggleAi = isMaster || (activeAdmin?.permissions?.canToggleAi ?? true);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status === 'assigned') {
      if (!businessName.trim()) {
        setError('Please enter a business name to assign this card.');
        return;
      }
      if (!googleReviewUrl.trim()) {
        setError('Please enter the direct Google Review URL for this business.');
        return;
      }
    }

    if (googleReviewUrl.trim() && !isSafeHttpUrl(googleReviewUrl)) {
      setError('The Google Review URL must be a full https:// link (e.g. https://g.page/r/...).');
      return;
    }

    if (whatsapp.trim()) {
      const check = validateWhatsAppInput(whatsapp);
      if (!check.valid) {
        setError(check.error || 'Invalid WhatsApp number or URL');
        return;
      }
    }

    if (instagram.trim()) {
      const check = validateInstagramInput(instagram);
      if (!check.valid) {
        setError(check.error || 'Invalid Instagram profile or handle');
        return;
      }
    }

    // Validate Subscription Dates
    const dateValidation = validateSubscriptionDates(subscriptionStartDate, subscriptionEndDate);
    if (!dateValidation.valid) {
      setError(dateValidation.error || 'Invalid subscription dates.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const keywordsArray = customKeywordsText
        ? customKeywordsText
            .split(',')
            .map((k: string) => k.trim())
            .filter(Boolean)
        : [];

      const payload: Partial<CardRecord> = {
        businessName: businessName.trim(),
        category: category.trim(),
        googleReviewUrl: googleReviewUrl.trim(),
        notes: notes.trim(),
        status: status,
        customKeywords: keywordsArray,
        whatsapp: whatsapp.trim() || undefined,
        instagram: instagram.trim() || undefined,
        subscriptionStartDate: subscriptionStartDate.trim() || undefined,
        subscriptionEndDate: subscriptionEndDate.trim() || undefined,
        subscriptionStatus: getSubscriptionStatus({
          subscriptionStartDate: subscriptionStartDate.trim() || undefined,
          subscriptionEndDate: subscriptionEndDate.trim() || undefined,
        }),
      };

      const initialAiEnabled = card.aiReviewEnabled !== false;
      if (isMaster || (canToggleAi && aiReviewEnabled !== initialAiEnabled)) {
        payload.aiReviewEnabled = aiReviewEnabled;
      }

      // Only master admin can reassign card ownership
      if (isMaster) {
        payload.assignedToEmail = assignedToEmail.trim() || '';
        payload.assignedToName = assignedToName.trim() || '';
        payload.assignedToUid = assignedToUid.trim() || '';
      }

      await onSave(card.id, payload);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update assignment');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialogTitleId}
        tabIndex={-1}
        className="relative w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-mono font-bold text-xs">
              #{card.id}
            </div>
            <div>
              <h2 id={dialogTitleId} className="text-sm font-bold text-slate-900">
                {!isMaster || card.businessName ? `Edit Card #${card.id}` : `Assign Card #${card.id}`}
              </h2>
              <p className="text-[11px] text-slate-500">
                Permanent link: <span className="font-mono text-blue-600">/r/{card.id}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          {/* User Account Assignment (UBRA Access Control) */}
          {isMaster ? (
            <div className="p-3.5 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2">
              <label htmlFor={assignedUserId} className="block text-xs font-bold text-purple-950 flex items-center justify-between">
                <span>Assign to User Account (Google Email)</span>
                <span className="text-[10px] font-mono bg-purple-200 text-purple-900 px-1.5 py-0.2 rounded font-bold">RBAC Access</span>
              </label>

              {users.length > 0 && (
                <select
                  value={assignedToEmail}
                  onChange={(e) => {
                    const selected = users.find(u => u.email.toLowerCase() === e.target.value.toLowerCase());
                    if (selected) {
                      setAssignedToEmail(selected.email);
                      setAssignedToName(selected.displayName);
                      setAssignedToUid(selected.uid);
                    } else {
                      setAssignedToEmail(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs bg-white border border-purple-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-600 mb-1"
                >
                  <option value="">-- Choose registered Google user --</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.email}>
                      {u.displayName} ({u.email}) - {u.role}
                    </option>
                  ))}
                </select>
              )}

              <input
                id={assignedUserId}
                type="email"
                value={assignedToEmail}
                onChange={(e) => setAssignedToEmail(e.target.value)}
                placeholder="Or type Google email (e.g. merchant@gmail.com)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-purple-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-600"
              />
              <p className="text-[11px] text-purple-700">
                Only this logged-in Google user will be authorized to see and manage this card.
              </p>
            </div>
          ) : (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs text-slate-600">
              <span className="font-semibold text-slate-700">Authorized Account:</span>
              <span className="font-mono text-slate-900 font-bold">{card.assignedToEmail || 'Your Account'}</span>
            </div>
          )}

          {/* Business Name */}
          <div>
            <label htmlFor={businessNameId} className="block text-xs font-semibold text-slate-700 mb-1">
              Business Name *
            </label>
            <div className="relative">
              <Store className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id={businessNameId}
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Blue Bottle Specialty Coffee & Brunch"
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
              />
            </div>
          </div>

          {/* Business Category */}
          <div>
            <label htmlFor={categoryId} className="block text-xs font-semibold text-slate-700 mb-1">
              Category / Cuisine (Optional)
            </label>
            <input
              id={categoryId}
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Specialty Café, Bakery, Pizzeria, Boutique Salon"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
            />
          </div>

          {/* Google Review Destination URL */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor={googleUrlId} className="block text-xs font-semibold text-slate-700">
                Google Review Direct URL *
              </label>
              <button
                type="button"
                onClick={() => setShowHelper(!showHelper)}
                className="text-[11px] text-blue-600 hover:text-blue-800 flex items-center gap-1"
              >
                <HelpCircle className="w-3 h-3" />
                <span>How to get direct link?</span>
              </button>
            </div>

            <div className="relative">
              <input
                id={googleUrlId}
                type="url"
                value={googleReviewUrl}
                onChange={(e) => setGoogleReviewUrl(e.target.value)}
                placeholder="https://search.google.com/local/writereview?placeid=... or https://g.page/r/..."
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white font-mono"
              />
            </div>

            {googleReviewUrl && (
              <div className="flex items-center justify-between mt-1 text-[11px]">
                <span className="text-slate-400">Valid URL format</span>
                <a
                  href={googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline flex items-center gap-1 font-medium"
                >
                  <span>Test URL in new tab</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            {showHelper && (
              <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900 space-y-1.5">
                <div className="font-semibold text-blue-950">How to get your direct Google Review Link:</div>
                <ol className="list-decimal pl-4 space-y-1 text-blue-800">
                  <li>Search for your business on Google or open your Google Business Profile manager.</li>
                  <li>Click on the <strong>&quot;Ask for reviews&quot;</strong> button or <strong>&quot;Get more reviews&quot;</strong>.</li>
                  <li>Copy the direct short link (usually looks like <code className="bg-white/80 px-1 py-0.5 rounded">g.page/r/...</code> or <code className="bg-white/80 px-1 py-0.5 rounded">search.google.com/local/writereview?placeid=...</code>).</li>
                  <li>Paste it into this field. Customers will land directly on your review composer!</li>
                </ol>
              </div>
            )}
          </div>

          {/* Dedicated NFC Stand URL Box */}
          <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-purple-600" />
                <span>NFC Tag Stand Permanent URL:</span>
              </span>
              <span className="text-[10px] font-mono text-purple-700 bg-purple-100 px-1.5 py-0.2 rounded font-bold">
                NFC Ready
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-1.5 bg-white border border-purple-200 rounded-lg text-xs font-mono text-purple-900 truncate">
                {getCardScanUrl(card.id)}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(getCardScanUrl(card.id));
                  setNfcCopied(true);
                  setTimeout(() => setNfcCopied(false), 2000);
                }}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shrink-0 flex items-center gap-1 transition-colors cursor-pointer"
              >
                {nfcCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{nfcCopied ? 'Copied' : 'Copy NFC URL'}</span>
              </button>
            </div>
            <p className="text-[10px] text-purple-700">
              Write this URL onto your physical NFC chip card or puck using the free NFC Tools mobile app.
            </p>
          </div>

          {/* Custom Experience Keywords */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor={keywordsId} className="block text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Tag className="w-3.5 h-3.5 text-amber-500" />
                <span>Custom Experience Keywords (Comma-separated)</span>
              </label>
            </div>
            <input
              id={keywordsId}
              type="text"
              value={customKeywordsText}
              onChange={(e) => setCustomKeywordsText(e.target.value)}
              placeholder="e.g. Delicious Pizza, Cozy Ambience, Friendly Staff, Fast Delivery"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Customers will see these exact tags when scanning this stand.
            </p>
          </div>

          {/* Physical Stand Placement & Notes */}
          <div>
            <label htmlFor={notesId} className="block text-xs font-semibold text-slate-700 mb-1">
              Physical Stand / Location Note (Optional)
            </label>
            <div className="relative">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id={notesId}
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Table 4 Acrylic Stand, Counter Display, NFC Keychain"
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
              />
            </div>
          </div>

          {/* Social Links (Stay Connected) */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Social Links (Stay Connected)
              </span>
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                {whatsapp.trim() || instagram.trim() ? 'Button Visible' : 'Auto-Hidden'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={whatsappId} className="block text-[11px] font-semibold text-slate-700 mb-1">
                  WhatsApp Contact
                </label>
                <input
                  id={whatsappId}
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="e.g. +91 98765 43210 or wa.me/..."
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label htmlFor={instagramId} className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Instagram Handle / Profile
                </label>
                <input
                  id={instagramId}
                  type="text"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="e.g. @mercurysports or URL"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-500">
              When configured, customers scanning this stand see a "Let's Connect" button to chat on WhatsApp or follow on Instagram.
            </p>
          </div>

          {/* QR Subscription Period (Start Date & End Date) */}
          <div className="p-3.5 bg-indigo-50/60 border border-indigo-200/90 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold text-slate-900">
                  QR Subscription Period
                </span>
              </div>

              {/* Status Badge */}
              {(() => {
                const subStatus = getSubscriptionStatus({
                  subscriptionStartDate,
                  subscriptionEndDate,
                });
                return (
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      subStatus === 'active'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : subStatus === 'upcoming'
                        ? 'bg-blue-50 text-blue-800 border-blue-300'
                        : subStatus === 'expired'
                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {subStatus === 'active' && '● Active Subscription'}
                    {subStatus === 'upcoming' && '○ Upcoming Subscription'}
                    {subStatus === 'expired' && '✕ Expired Subscription'}
                    {subStatus === 'unconfigured' && '— Unconfigured (No Limits)'}
                  </span>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={startDateId} className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Subscription Start Date
                </label>
                <input
                  id={startDateId}
                  type="date"
                  value={subscriptionStartDate}
                  onChange={(e) => setSubscriptionStartDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label htmlFor={endDateId} className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Subscription End Date
                </label>
                <input
                  id={endDateId}
                  type="date"
                  value={subscriptionEndDate}
                  onChange={(e) => setSubscriptionEndDate(e.target.value)}
                  min={subscriptionStartDate || undefined}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            {/* Quick Duration Presets */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[10px] text-slate-400 font-medium mr-1">Quick Presets:</span>
              <button
                type="button"
                onClick={() => {
                  const p = getPresetDates(1, subscriptionStartDate);
                  setSubscriptionStartDate(p.startDate);
                  setSubscriptionEndDate(p.endDate);
                }}
                className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 transition-colors cursor-pointer"
              >
                +1 Month
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = getPresetDates(3, subscriptionStartDate);
                  setSubscriptionStartDate(p.startDate);
                  setSubscriptionEndDate(p.endDate);
                }}
                className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 transition-colors cursor-pointer"
              >
                +3 Months
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = getPresetDates(6, subscriptionStartDate);
                  setSubscriptionStartDate(p.startDate);
                  setSubscriptionEndDate(p.endDate);
                }}
                className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 transition-colors cursor-pointer"
              >
                +6 Months
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = getPresetDates(12, subscriptionStartDate);
                  setSubscriptionStartDate(p.startDate);
                  setSubscriptionEndDate(p.endDate);
                }}
                className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 transition-colors cursor-pointer"
              >
                +1 Year
              </button>
              {(subscriptionStartDate || subscriptionEndDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSubscriptionStartDate('');
                    setSubscriptionEndDate('');
                  }}
                  className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white hover:bg-red-50 border border-red-200 text-red-600 transition-colors cursor-pointer ml-auto"
                >
                  Clear Dates
                </button>
              )}
            </div>

            <p className="text-[10px] text-slate-500 leading-relaxed">
              Before start date: customers see <em>"This QR subscription is not active yet."</em><br />
              After end date: customers see <em>"This QR subscription has expired. Please contact the business for assistance."</em>
            </p>
          </div>

          {/* AI Review Assistant ON / OFF Toggle */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                    aiReviewEnabled ? 'bg-blue-100 text-[#1A73E8]' : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <span>AI Review Generator Feature</span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.2 rounded-full font-bold ${
                        aiReviewEnabled
                          ? 'bg-blue-50 text-[#1A73E8] border border-blue-200'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {aiReviewEnabled ? 'ACTIVE (ON)' : 'BYPASS (OFF)'}
                    </span>
                  </div>
                    <p className="text-[11px] text-slate-500">
                      {aiReviewEnabled
                        ? 'Scans open the AI review assistant first, customer copies draft, then continues to Google.'
                        : 'Scans redirect directly to Google Reviews, skipping the AI generator.'}
                      {!canToggleAi && ' (Locked by Master Admin)'}
                    </p>
                  </div>
                </div>

                {/* Toggle Switch Button */}
                <button
                  type="button"
                  disabled={!canToggleAi}
                  onClick={() => canToggleAi && setAiReviewEnabled(!aiReviewEnabled)}
                  title={!canToggleAi ? 'Locked by Master Admin' : 'Toggle AI Review Generator'}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    !canToggleAi ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  } ${aiReviewEnabled ? 'bg-[#1A73E8]' : 'bg-slate-300'}`}
                  role="switch"
                  aria-checked={aiReviewEnabled}
                >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    aiReviewEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Card Status */}
          <div>
            <label htmlFor={statusId} className="block text-xs font-semibold text-slate-700 mb-1">
              Card Status
            </label>
            <select
              id={statusId}
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
            >
              <option value="assigned">Assigned (Active for customers)</option>
              {isMaster && (
                <option value="available">Available (Unassigned / Physical stock)</option>
              )}
              <option value="disabled">Disabled (Temporarily inactive)</option>
            </select>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-sm transition-all active:scale-95 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving...' : isMaster ? 'Save Assignment' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

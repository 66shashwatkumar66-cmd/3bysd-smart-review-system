import { GoogleGenAI, ThinkingLevel } from '@google/genai';

/**
 * Best-effort per-instance rate limiting for the public AI endpoint.
 * Serverless instances are ephemeral, so this is a burst guard, not a global
 * quota. The durable quota belongs in the BFF (see PROJECT_INTELLIGENCE_REPORT).
 */
const AI_WINDOW_MS = 10 * 60_000;
const AI_MAX_PER_IP = 30;
const aiBuckets = new Map<string, { count: number; resetAt: number }>();

function checkAiRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (aiBuckets.size > 5000) {
    for (const [key, bucket] of aiBuckets) {
      if (bucket.resetAt <= now) aiBuckets.delete(key);
    }
  }
  const bucket = aiBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    aiBuckets.set(ip, { count: 1, resetAt: now + AI_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (bucket.count >= AI_MAX_PER_IP) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  bucket.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function sanitizeAiBody(body: any): any {
  if (!body || typeof body !== 'object') return {};
  const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
  const clean: any = { ...body, cardId };
  if (typeof clean.businessName === 'string') clean.businessName = clean.businessName.trim().slice(0, 160);
  if (typeof clean.category === 'string') clean.category = clean.category.trim().slice(0, 160);
  if (typeof clean.businessDescription === 'string') clean.businessDescription = clean.businessDescription.trim().slice(0, 1000);
  if (typeof clean.notes === 'string') clean.notes = clean.notes.trim().slice(0, 400);
  if (Array.isArray(clean.tags)) {
    clean.tags = clean.tags.filter((t: unknown) => typeof t === 'string').map((t: string) => t.trim()).filter(Boolean).slice(0, 25);
  }
  if (Array.isArray(clean.keywords)) {
    clean.keywords = clean.keywords.filter((t: unknown) => typeof t === 'string').map((t: string) => t.trim()).filter(Boolean).slice(0, 25);
  }
  if (Array.isArray(clean.recentDrafts)) {
    clean.recentDrafts = clean.recentDrafts.filter((t: unknown) => typeof t === 'string').slice(0, 5);
  }
  return clean;
}

type ReviewLanguage = 'en' | 'hinglish';
type ReviewTone = 'casual' | 'warm' | 'professional' | 'enthusiastic' | 'direct';

interface GenerateReviewInput {
  businessName?: string;
  category?: string;
  businessDescription?: string;
  rating?: number;
  tags?: string[];
  keywords?: string[];
  notes?: string;
  language?: ReviewLanguage | string;
  tone?: ReviewTone | string;
  recentDrafts?: string[];
  cardId?: string;
  aiReviewEnabled?: boolean;
}

interface GenerateReviewOutput {
  success: boolean;
  review?: string;
  reviewText?: string;
  source?: 'gemini';
  message?: string;
  error?: string;
  errorCode?: string;
  toneUsed?: ReviewTone;
  languageUsed?: ReviewLanguage;
}

function computeTextSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const tokenize = (str: string) =>
    new Set(
      str
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );

  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const word of setA) {
    if (setB.has(word)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union > 0 ? intersection / union : 0;
}

function getTonePromptDirective(tone: ReviewTone): string {
  switch (tone) {
    case 'warm':
      return `TONE REQUIREMENT: Warm & Appreciative.
- Style: Heartfelt, grateful, expressing genuine appreciation for thoughtful assistance and feeling cared for.
- Vocabulary: Thoughtful, welcoming phrasing (e.g. "warm hospitality", "genuinely cared", "thoughtful attention", "pleasure to visit").
- Strictly avoid cold corporate jargon or over-hyped advertising speak.`;

    case 'professional':
      return `TONE REQUIREMENT: Professional & Polished.
- Style: Clear, articulate, objective, well-structured, measured, and observant.
- Vocabulary: Professional phrasing (e.g. "impressed by prompt execution", "standards of consistency", "courteous and well-organized", "dependable establishment").
- Avoid slang, exclamation mark overuse, and informal chatter.`;

    case 'enthusiastic':
      return `TONE REQUIREMENT: Enthusiastic & Vibrant.
- Style: High energy, expressive, genuine delight and excitement.
- Vocabulary: Dynamic praise (e.g. "absolutely fantastic", "superb quality", "highlight of the week", "blown away").
- Natural excitement without all-caps screaming, emojis, or punctuation overload.`;

    case 'direct':
      return `TONE REQUIREMENT: Simple & Direct.
- Style: Concise, punchy, straight to the point. No fluff or flowery adjectives.
- Structure: 2 or 3 quick sentences covering what was good, what stood out, and the verdict.
- Word count: 30-50 words.`;

    case 'casual':
    default:
      return `TONE REQUIREMENT: Casual & Friendly.
- Style: Everyday conversational language, relaxed, approachable, natural contractions (it's, didn't, was really).
- Sounds like an authentic customer or regular recommending a spot to a friend.`;
  }
}

function getLanguagePromptDirective(language: ReviewLanguage): string {
  if (language === 'hinglish') {
    return `LANGUAGE REQUIREMENT: Hinglish (Roman-Script Hindi-English as spoken across India).
- Use natural conversational Roman-script Hindi-English (e.g., "Shopping karke achha experience raha", "Quality kaafi badhiya thi", "Staff bohot helpful tha", "Zaroor recommend karunga").
- STRICT: NEVER write in Devanagari script. Use Roman alphabet exclusively.
- Do NOT translate literally from bookish Hindi. It must sound like how real Indians casually speak and write reviews on Google Maps.
- Keep business names, brand names, product names, equipment names, and employee names in English.
- Naturally blend English nouns/adjectives with conversational Hindi verbs and connectors.`;
  }

  return `LANGUAGE REQUIREMENT: English.
- Natural, fluent English with native phrasing, correct grammar, and varied sentence lengths.
- Do not mix in foreign words unless explicitly provided in customer notes or business names.`;
}

function extractGeminiHttpStatus(err: any): number | null {
  const direct = Number(err?.status || err?.statusCode || err?.code || 0);
  if (Number.isFinite(direct) && direct >= 400 && direct <= 599) {
    return direct;
  }
  const msg = String(err?.message || '');
  const codeMatch = msg.match(/"code"\s*:\s*(\d{3})/) || msg.match(/\bHTTP[_\s]?(\d{3})\b/i);
  if (codeMatch) {
    const parsed = Number(codeMatch[1]);
    if (parsed >= 400 && parsed <= 599) return parsed;
  }
  return null;
}

function classifyGeminiError(err: any): {
  httpStatus: number | null;
  errorCategory: string;
  errorCode: string;
  transient: boolean;
  userMessage: string;
} {
  const httpStatus = extractGeminiHttpStatus(err);
  const rawMsg = String(err?.message || '');
  const lower = rawMsg.toLowerCase();

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('API_KEY_INVALID') ||
    lower.includes('api key not valid') ||
    lower.includes('api key is missing')
  ) {
    return {
      httpStatus: httpStatus || 403,
      errorCategory: 'auth_or_api_key',
      errorCode: rawMsg.includes('API_KEY') ? 'API_KEY_INVALID' : 'PERMISSION_DENIED',
      transient: false,
      userMessage:
        'AI review service is temporarily unavailable due to a server configuration issue. Please try again shortly or skip directly to Google.',
    };
  }

  if (httpStatus === 400 || rawMsg.includes('INVALID_ARGUMENT')) {
    return {
      httpStatus: 400,
      errorCategory: 'invalid_request',
      errorCode: 'INVALID_ARGUMENT',
      transient: false,
      userMessage: 'Unable to process the selected review options. Please adjust your selection and tap Try Again.',
    };
  }

  const isRateLimitStatus =
    httpStatus === 429 ||
    rawMsg.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests');
  const isPerMinuteBurstHint =
    lower.includes('per minute') ||
    lower.includes('per_minute') ||
    lower.includes('requestsperminute') ||
    lower.includes('please retry in');
  const isHardAccountQuota =
    isRateLimitStatus &&
    !isPerMinuteBurstHint &&
    (lower.includes('daily limit') ||
      lower.includes('per day') ||
      lower.includes('per_day') ||
      lower.includes('requestsperday') ||
      lower.includes('billing account') ||
      lower.includes('limit: 0'));

  if (isHardAccountQuota) {
    return {
      httpStatus: 429,
      errorCategory: 'quota_exhausted',
      errorCode: 'QUOTA_EXHAUSTED',
      transient: false,
      userMessage: 'The AI review service has temporarily reached its usage limit. Please try again later or skip directly to Google.',
    };
  }

  if (isRateLimitStatus) {
    return {
      httpStatus: 429,
      errorCategory: 'rate_limit',
      errorCode: 'RESOURCE_EXHAUSTED',
      transient: true,
      userMessage: 'The AI review service is busy right now. Please wait a few seconds and tap Try Again.',
    };
  }

  if (httpStatus === 504 || lower.includes('timed out') || rawMsg.includes('DEADLINE_EXCEEDED') || lower.includes('etimedout')) {
    return {
      httpStatus: httpStatus || 504,
      errorCategory: 'timeout',
      errorCode: 'TIMEOUT',
      transient: true,
      userMessage: 'Review generation timed out. Please tap Try Again.',
    };
  }

  if (lower.includes('empty response') || rawMsg.includes('EMPTY_RESPONSE')) {
    return {
      httpStatus,
      errorCategory: 'empty_response',
      errorCode: 'EMPTY_RESPONSE',
      transient: true,
      userMessage: 'The AI service returned an empty draft. Please tap Try Again.',
    };
  }

  if (httpStatus === 404 || rawMsg.includes('NOT_FOUND')) {
    return {
      httpStatus: 404,
      errorCategory: 'model_not_found',
      errorCode: 'MODEL_NOT_FOUND',
      transient: true,
      userMessage: 'The AI review service is temporarily unavailable. Please tap Try Again in a moment.',
    };
  }

  if (
    httpStatus === 503 ||
    httpStatus === 502 ||
    httpStatus === 500 ||
    rawMsg.includes('UNAVAILABLE') ||
    rawMsg.includes('INTERNAL') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('socket') ||
    lower.includes('network')
  ) {
    return {
      httpStatus: httpStatus || 503,
      errorCategory: httpStatus === 503 || rawMsg.includes('UNAVAILABLE') ? 'provider_unavailable' : 'upstream_5xx_or_network',
      errorCode: httpStatus ? `HTTP_${httpStatus}` : 'UPSTREAM_ERROR',
      transient: true,
      userMessage: 'The AI review service is temporarily unavailable. Please tap Try Again in a moment.',
    };
  }

  return {
    httpStatus,
    errorCategory: 'unknown_upstream_error',
    errorCode: httpStatus ? `HTTP_${httpStatus}` : 'UPSTREAM_ERROR',
    transient: false,
    userMessage: 'The AI review service is temporarily unavailable. Please tap Try Again in a moment.',
  };
}

function mapErrorCodeToStatus(errorCode?: string, errorMessage?: string): number {
  if (errorCode === 'MISSING_OPTIONS' || errorCode === 'INVALID_ARGUMENT') return 400;
  if (errorCode === 'AI_DISABLED' || errorMessage?.includes('disabled')) return 403;
  if (errorCode === 'RESOURCE_EXHAUSTED' || errorCode === 'QUOTA_EXHAUSTED') return 429;
  if (errorCode === 'API_KEY_MISSING' || errorCode === 'API_KEY_INVALID' || errorCode === 'PERMISSION_DENIED') {
    return 503;
  }
  if (errorCode === 'TIMEOUT') return 504;
  return 502;
}

async function generateReviewServerless(input: GenerateReviewInput): Promise<GenerateReviewOutput> {
  if (input.aiReviewEnabled === false) {
    const msg = 'AI Review Assistant is disabled for this business stand.';
    return { success: false, error: msg, message: msg, errorCode: 'AI_DISABLED' };
  }

  const ratingNum = Math.min(Math.max(Number(input.rating) || 5, 1), 5);
  const rawTags = Array.isArray(input.tags)
    ? input.tags
    : Array.isArray(input.keywords)
      ? input.keywords
      : [];
  const tagsList = rawTags
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter(Boolean)
    .slice(0, 25);

  const safeBusinessName = input.businessName ? String(input.businessName).trim().slice(0, 160) : 'this business';
  const safeNotes = input.notes ? String(input.notes).trim().slice(0, 400) : '';
  const safeCategory = input.category ? String(input.category).trim().slice(0, 160) : 'Local Business';
  const safeDescription = input.businessDescription
    ? String(input.businessDescription).trim().slice(0, 500)
    : '';

  const normalizedLangInput = typeof input.language === 'string' ? input.language.trim().toLowerCase() : '';
  const normalizedToneInput = typeof input.tone === 'string' ? input.tone.trim().toLowerCase() : '';

  if (!normalizedLangInput || !normalizedToneInput) {
    const msg = 'Select your preferred language and tone to generate your review.';
    return { success: false, error: msg, message: msg, errorCode: 'MISSING_OPTIONS' };
  }

  const targetLanguage: ReviewLanguage = normalizedLangInput === 'hinglish' ? 'hinglish' : 'en';
  // Admin presets use 'friendly'/'concise'; map them onto generator tones.
  const TONE_ALIASES: Record<string, ReviewTone> = { friendly: 'warm', concise: 'direct' };
  const resolvedToneInput = TONE_ALIASES[normalizedToneInput] || normalizedToneInput;
  const validTones: ReviewTone[] = ['casual', 'warm', 'professional', 'enthusiastic', 'direct'];
  const targetTone: ReviewTone = validTones.includes(resolvedToneInput as ReviewTone)
    ? (resolvedToneInput as ReviewTone)
    : 'casual';
  const recentDrafts = Array.isArray(input.recentDrafts)
    ? input.recentDrafts.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).slice(0, 4)
    : [];

  const requestId = `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const safeCardId = input.cardId ? String(input.cardId).trim().slice(0, 64) : 'unspecified';
  const startedAt = Date.now();

  const logFailureDiagnostic = (params: {
    model: string;
    httpStatus: number | null;
    errorCategory: string;
    retryCount: number;
  }) => {
    console.error(
      '[3DBYSD AI DIAGNOSTIC]',
      JSON.stringify({
        timestamp: new Date().toISOString(),
        requestId,
        cardId: safeCardId,
        provider: 'google-gemini',
        model: params.model,
        httpStatus: params.httpStatus,
        errorCategory: params.errorCategory,
        durationMs: Date.now() - startedAt,
        retryCount: params.retryCount,
      })
    );
  };

  const geminiApiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();

  if (!geminiApiKey) {
    logFailureDiagnostic({
      model: 'none',
      httpStatus: 503,
      errorCategory: 'api_key_missing',
      retryCount: 0,
    });
    const msg =
      'AI review service is temporarily unavailable due to a server configuration issue. Please try again shortly or skip directly to Google.';
    return { success: false, error: msg, message: msg, errorCode: 'API_KEY_MISSING' };
  }

  const toneDirective = getTonePromptDirective(targetTone);
  const languageDirective = getLanguagePromptDirective(targetLanguage);

  const openingAngles = [
    'Lead directly with a decisive, authentic customer impression about the visit.',
    'Begin by highlighting the specific experience keywords or product quality.',
    'Start with a personal perspective on why you were pleased or what stood out.',
    'Focus on the staff assistance, efficiency, and overall attention to detail.',
    'Open with a concise verdict on overall value and experience.',
  ];
  const chosenAngle = openingAngles[Math.floor(Math.random() * openingAngles.length)];
  const randomSeed = Math.floor(Math.random() * 100000);

  let antiDuplicationDirective = '';
  if (recentDrafts.length > 0) {
    antiDuplicationDirective = `\nPREVIOUS DRAFTS ALREADY SHOWN IN THIS SESSION (DO NOT DUPLICATE):
${recentDrafts.map((d, i) => `[Draft ${i + 1}]: "${d.replace(/\n+/g, ' ')}"`).join('\n')}
MANDATORY: Write a FRESH variation. Do NOT repeat the opening clause, exact phrasing, or structure of the previous drafts. Use distinct vocabulary and rhythm.`;
  }

  const systemPrompt = `You are an expert customer review copywriter crafting an authentic, credible Google Maps review for "${safeBusinessName}".

BUSINESS IDENTITY:
- Business Name: ${safeBusinessName}
- Business Category: ${safeCategory}
- Business Offerings / Description: ${safeDescription || 'Not specified'}

${languageDirective}

${toneDirective}

CRITICAL RULES:
1. BUSINESS CATEGORY AWARENESS:
   - Tailor all vocabulary, context, and focus strictly to the business category "${safeCategory}".
   - For a Sports Shop: focus on sports equipment, fitness gear, athletic wear, pricing, and product selection.
   - For a Salon: grooming, styling, haircut, cleanliness, and consultation.
   - For a Clinic: appointment experience, staff courtesy, and facility hygiene (NEVER invent medical diagnosis or health claims).
   - For a Cafe/Restaurant: food, beverages, taste, and dining atmosphere.
   - For Retail/Shop: product quality, variety, fair pricing, and assistance.
   - STRICT: NEVER mention food, drinks, coffee, or restaurant features if the business is NOT in food/hospitality!

2. PRIMARY CONTENT SIGNAL — SELECTED KEYWORDS:
${
  tagsList.length > 0
    ? `   - The customer specifically selected these experience keywords: [${tagsList.join(', ')}].
   - MANDATORY: These selected keywords are the PRIMARY content of the review. The review MUST naturally center around these specific topics.
   - Do NOT substitute unrelated topics for the selected keywords.
   - NEVER introduce unselected products or services unless the customer explicitly mentioned them in their personal notes.
   - Smoothly combine and integrate these keywords into natural human sentences. Avoid robotic grocery-list repetition.
   - Do NOT invent false transactional details unless stated.`
    : `   - No specific keywords were selected.
   - Generate a natural, general review reflecting the business category (${safeCategory}) and overall experience. Do not invent specific unmentioned products, menu items, or false claims.`
}

3. OPTIONAL CUSTOMER DETAILS:
${
  safeNotes
    ? `   - The customer specifically added this personal detail: "${safeNotes}". You MUST naturally incorporate this actual experience into the review.`
    : '   - No personal customer notes provided. Do NOT hallucinate employee names, specific transaction details, or false incidents.'
}

4. STAR RATING SENTIMENT ALIGNMENT (${ratingNum} out of 5 Stars):
   - 5 Stars: Strongly positive, enthusiastic or warm recommendation.
   - 4 Stars: Positive and solid, happy with the visit with a slightly measured touch.
   - 3 Stars: Balanced and moderate, noting decent points alongside areas with room for refinement.
   - 2 Stars: Mostly negative / critical, reflecting any selected negative/fair keywords or general letdown without inventing dramatic incidents.
   - 1 Star: Negative and dissatisfied, expressing disappointment in a measured, realistic customer voice without fabricating dramatic false events.

5. DIVERSITY & ANTI-CLICHÉ:
   - Diverse Opening: ${chosenAngle}
   - Ban Formulaic Openings: Do NOT start with "I recently visited...", "Look no further than...", "From the moment I walked in...", or "As someone who...".
   - Ban Predictable Endings: Do not end every review with "Highly recommend!" or "Will definitely be back!". Mix up closing thoughts naturally.
   - Sentence Variation: Mix short and medium sentences.
   - Word Count: 35 to 80 words (roughly 2 to 4 sentences).
   - Clean Output: Output ONLY the plain text of the review. No quotes, no markdown, no emojis, no introductory commentary.${antiDuplicationDirective}`;

  const userPrompt = `Draft an authentic, natural ${ratingNum}-star ${targetTone} customer review in ${targetLanguage === 'hinglish' ? 'conversational Hinglish (Roman script)' : 'English'} for "${safeBusinessName}" (${safeCategory}).
${safeDescription ? `Business Context: ${safeDescription}` : ''}
${tagsList.length > 0 ? `Selected Highlights to include: ${tagsList.join(', ')}` : 'Selected Highlights: None (general experience review)'}
${safeNotes ? `Customer Personal Detail: "${safeNotes}"` : ''}
Random variation seed: ${randomSeed}.`;

  let lastAttemptedModel = 'gemini-3.1-flash-lite';
  let retryCount = 0;

  try {
    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const TOTAL_BUDGET_MS = 24000;
    const getRemainingBudgetMs = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);
    const computeJitterDelay = (baseMs: number, spreadMs: number) =>
      Math.round(baseMs + Math.random() * spreadMs);

    const callGeminiModel = async (modelName: string, timeoutMs: number): Promise<string> => {
      lastAttemptedModel = modelName;
      const config: Record<string, any> = {
        systemInstruction: systemPrompt,
      };
      if (modelName === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const geminiPromise = ai.models.generateContent({
          model: modelName,
          contents: userPrompt,
          config,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('AI review generation timed out. Please try again.')),
            timeoutMs
          );
        });
        const response = await Promise.race([geminiPromise, timeoutPromise]);
        const rawText = typeof response?.text === 'string' ? response.text : '';
        const cleaned = rawText.trim().replace(/^["'`]+|["'`]+$/g, '').trim();
        if (!cleaned) {
          throw new Error(`Empty response from ${modelName}`);
        }
        return cleaned;
      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
      }
    };

    const callWithResilience = async (fastOnly: boolean = false): Promise<string> => {
      if (fastOnly) {
        const remaining = getRemainingBudgetMs();
        if (remaining < 3500) return '';
        return await callGeminiModel('gemini-3.1-flash-lite', Math.min(7500, remaining));
      }

      const raceHedged = (): Promise<string> =>
        new Promise((resolve, reject) => {
          let settled = false;
          let hedgeStarted = false;
          let completedCount = 0;
          let totalLaunched = 1;
          let lastError: any = null;
          let hedgeTimer: ReturnType<typeof setTimeout> | undefined;

          const cleanup = () => {
            if (hedgeTimer !== undefined) {
              clearTimeout(hedgeTimer);
              hedgeTimer = undefined;
            }
          };

          const finishSuccess = (text: string) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(text);
          };

          const onAttemptError = (err: any) => {
            completedCount++;
            lastError = err;
            const classified = classifyGeminiError(err);

            if (!classified.transient) {
              if (!settled) {
                settled = true;
                cleanup();
                reject(err);
              }
              return;
            }

            if (!hedgeStarted && !settled) {
              retryCount++;
              startHedge();
              return;
            }

            if (!settled && completedCount >= totalLaunched && hedgeStarted) {
              settled = true;
              cleanup();
              reject(lastError);
            }
          };

          const startHedge = () => {
            if (hedgeStarted || settled) return;
            hedgeStarted = true;
            totalLaunched = 2;
            cleanup();
            callGeminiModel('gemini-4-hydrogen', 9500)
              .then((text) => finishSuccess(text))
              .catch((err) => onAttemptError(err));
          };

          hedgeTimer = setTimeout(startHedge, 3500);

          callGeminiModel('gemini-3.1-flash-lite', 7500)
            .then((text) => finishSuccess(text))
            .catch((err) => onAttemptError(err));
        });

      let lastErr: any = null;
      try {
        const text = await raceHedged();
        if (text) return text;
      } catch (err: any) {
        lastErr = err;
        const classified = classifyGeminiError(err);
        if (!classified.transient) {
          throw err;
        }
      }

      const retrySchedule = [
        { model: 'gemini-3.1-flash-lite', baseDelayMs: 600, jitterMs: 500, maxTimeoutMs: 7000, minBudgetRequiredMs: 5000 },
        { model: 'gemini-4-hydrogen', baseDelayMs: 1200, jitterMs: 800, maxTimeoutMs: 8500, minBudgetRequiredMs: 5000 },
        { model: 'gemini-3.1-flash-lite', baseDelayMs: 2000, jitterMs: 1000, maxTimeoutMs: 7000, minBudgetRequiredMs: 4500 },
        { model: 'gemini-4-hydrogen', baseDelayMs: 2600, jitterMs: 1200, maxTimeoutMs: 7500, minBudgetRequiredMs: 5500 },
      ];

      for (const step of retrySchedule) {
        const prevClass = classifyGeminiError(lastErr);
        const delayMs =
          prevClass.errorCategory === 'rate_limit'
            ? computeJitterDelay(step.baseDelayMs * 1.6, step.jitterMs)
            : computeJitterDelay(step.baseDelayMs, step.jitterMs);

        const remainingBeforeDelay = getRemainingBudgetMs();
        if (remainingBeforeDelay - delayMs < step.minBudgetRequiredMs) {
          break;
        }

        await new Promise((r) => setTimeout(r, delayMs));
        retryCount++;

        const remainingForCall = getRemainingBudgetMs();
        if (remainingForCall < 3500) {
          break;
        }

        try {
          const text = await callGeminiModel(step.model, Math.min(step.maxTimeoutMs, remainingForCall - 250));
          if (text) return text;
        } catch (err: any) {
          lastErr = err;
          const classified = classifyGeminiError(err);
          if (!classified.transient) {
            throw err;
          }
        }
      }

      if (lastErr) throw lastErr;
      return '';
    };

    let candidateReview = await callWithResilience(false);

    if (candidateReview && recentDrafts.length > 0 && Date.now() - startedAt < 9000) {
      const isTooSimilar = recentDrafts.some((draft) => computeTextSimilarity(candidateReview, draft) > 0.72);
      if (isTooSimilar) {
        try {
          const alt = await callWithResilience(true);
          if (alt) candidateReview = alt;
        } catch {
          // Keep valid first candidate
        }
      }
    }

    if (candidateReview) {
      return {
        success: true,
        review: candidateReview,
        reviewText: candidateReview,
        source: 'gemini',
        toneUsed: targetTone,
        languageUsed: targetLanguage,
      };
    }

    logFailureDiagnostic({
      model: lastAttemptedModel,
      httpStatus: 502,
      errorCategory: 'empty_response',
      retryCount,
    });
    const emptyMsg = 'The AI service returned an empty draft. Please tap Try Again.';
    return { success: false, error: emptyMsg, message: emptyMsg, errorCode: 'EMPTY_RESPONSE' };
  } catch (geminiError: any) {
    const classified = classifyGeminiError(geminiError);
    logFailureDiagnostic({
      model: lastAttemptedModel,
      httpStatus: classified.httpStatus,
      errorCategory: classified.errorCategory,
      retryCount,
    });

    return {
      success: false,
      error: classified.userMessage,
      message: classified.userMessage,
      errorCode: classified.errorCode,
    };
  }
}

/**
 * Self-contained Vercel Serverless Function handler for POST /api/generate-review.
 * Uses zero cross-directory relative imports so Node.js ESM ("type": "module") never fails
 * with ERR_MODULE_NOT_FOUND on serverless cold starts.
 */
export default async function handler(req: any, res: any) {
  // Same-origin only: the SPA never needs cross-origin access to this function.
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    const msg = `Method ${req.method} Not Allowed. Please send a POST request.`;
    return res.status(405).json({
      success: false,
      error: msg,
      message: msg,
      errorCode: 'METHOD_NOT_ALLOWED',
    });
  }

  const forwardedFor = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown');
  const clientIp = forwardedFor.split(',')[0].trim() || 'unknown';
  const limit = checkAiRateLimit(clientIp);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return res.status(429).json({
      success: false,
      error: 'Too many review requests. Please wait a few minutes and try again.',
      message: 'Too many review requests. Please wait a few minutes and try again.',
      errorCode: 'RATE_LIMITED',
    });
  }

  try {
    let body: any = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        const msg = 'Invalid JSON request body.';
        return res.status(400).json({
          success: false,
          error: msg,
          message: msg,
          errorCode: 'INVALID_JSON',
        });
      }
    }

    const sanitized = sanitizeAiBody(body);
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(sanitized.cardId)) {
      return res.status(400).json({
        success: false,
        error: 'A valid card ID is required to generate a review.',
        message: 'A valid card ID is required to generate a review.',
        errorCode: 'CARD_ID_REQUIRED',
      });
    }

    const result = await generateReviewServerless(sanitized);
    if (!result.success) {
      const statusCode = mapErrorCodeToStatus(result.errorCode, result.error);
      return res.status(statusCode).json(result);
    }

    return res.status(200).json(result);
  } catch (error: any) {
    console.error('[3DBYSD AI Serverless] Unhandled error in /api/generate-review:', error?.message || error);
    const msg = 'The AI review service encountered a temporary error. Please tap Try Again.';
    return res.status(502).json({
      success: false,
      error: msg,
      message: msg,
      errorCode: 'SERVER_ERROR',
    });
  }
}

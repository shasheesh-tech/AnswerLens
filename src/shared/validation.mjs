export const MAX_ANSWER_LENGTH = 8000;
export const MIN_ANSWER_LENGTH = 1;

/**
 * Validate and measure pasted AI-generated answer text.
 * Preserves the raw text while returning trimmed content for submission.
 */
export function validateAnswerText(rawText) {
  const value = typeof rawText === 'string' ? rawText : '';
  const trimmed = value.trim();
  const length = value.length;

  if (trimmed.length < MIN_ANSWER_LENGTH) {
    return {
      valid: false,
      trimmed,
      length,
      maxLength: MAX_ANSWER_LENGTH,
      error: 'Paste an AI-generated answer before starting an analysis.',
    };
  }

  if (length > MAX_ANSWER_LENGTH) {
    return {
      valid: false,
      trimmed,
      length,
      maxLength: MAX_ANSWER_LENGTH,
      error: `Answer text is ${length.toLocaleString()} characters. Shorten it to ${MAX_ANSWER_LENGTH.toLocaleString()} characters or fewer.`,
    };
  }

  return {
    valid: true,
    trimmed,
    length,
    maxLength: MAX_ANSWER_LENGTH,
    error: null,
  };
}

/**
 * Validate and normalize an HTTP or HTTPS source URL.
 * Does not guess missing schemes so incomplete input is surfaced clearly.
 */
export function normalizeHttpUrl(rawInput) {
  const raw = typeof rawInput === 'string' ? rawInput : '';
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      valid: false,
      rawInput: trimmed,
      normalizedUrl: null,
      hostname: null,
      error: 'Enter a source URL (starting with http:// or https://), or remove this row.',
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      rawInput: trimmed,
      normalizedUrl: null,
      hostname: null,
      error: 'Remove spaces from this URL.',
    };
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      rawInput: trimmed,
      normalizedUrl: null,
      hostname: null,
      error: 'Enter a full URL starting with http:// or https://.',
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      rawInput: trimmed,
      normalizedUrl: null,
      hostname: null,
      error: 'This does not look like a valid web address. Check the URL format.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      rawInput: trimmed,
      normalizedUrl: null,
      hostname: null,
      error: 'Only http:// and https:// source URLs are supported.',
    };
  }

  const hostname = parsed.hostname;
  const hasDotOrLocalhost = hostname === 'localhost' || (hostname.includes('.') && !hostname.startsWith('.') && !hostname.endsWith('.'));
  if (!hostname || !hasDotOrLocalhost) {
    return {
      valid: false,
      rawInput: trimmed,
      normalizedUrl: null,
      hostname: null,
      error: 'Include a complete domain name (for example, https://example.org/page).',
    };
  }

  return {
    valid: true,
    rawInput: trimmed,
    normalizedUrl: parsed.href,
    hostname,
    error: null,
  };
}

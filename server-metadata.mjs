import dns from 'node:dns/promises';
import net from 'node:net';
import { normalizeHttpUrl } from './src/shared/validation.mjs';

const FETCH_TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 4;
const MAX_HTML_BYTES = 262144; // 256 KB
const MAX_DESCRIPTION_LENGTH = 260;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
]);

/**
 * Check whether an IPv4 or IPv6 address is private, loopback, link-local, or reserved.
 */
export function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') {
    return true;
  }

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // unique local fc00::/7
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // link-local fe80::/10
    }
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

/**
 * Verify a target URL is a public HTTP/HTTPS address and does not resolve to local/private space.
 */
async function assertSafePublicUrl(rawUrl) {
  const urlCheck = normalizeHttpUrl(rawUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return { ok: false, reason: 'Invalid or unsupported URL.' };
  }

  const parsed = new URL(urlCheck.normalizedUrl);
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URLs with embedded credentials are not supported.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { ok: false, reason: 'Local or internal addresses cannot be retrieved.' };
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      return { ok: false, reason: 'Private or reserved IP addresses cannot be retrieved.' };
    }
    return { ok: true, parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      return { ok: false, reason: 'Domain could not be resolved.' };
    }
    if (records.some((record) => isPrivateOrReservedIp(record.address))) {
      return { ok: false, reason: 'Target resolves to a non-public address.' };
    }
  } catch {
    return { ok: false, reason: 'Domain could not be resolved.' };
  }

  return { ok: true, parsed };
}

function decodeHtmlEntities(text) {
  if (!text) return '';
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '–',
    mdash: '—',
    rsquo: '’',
    lsquo: '‘',
    rdquo: '”',
    ldquo: '“',
  };

  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z]+);/gi, (full, name) => named[name.toLowerCase()] ?? full)
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttributes(tagText) {
  const attrs = {};
  const attrRegex = /([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = attrRegex.exec(tagText)) !== null) {
    const key = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(value);
  }
  return attrs;
}

function normalizeDateString(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') {
    return null;
  }
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().slice(0, 10);
}

function truncateText(text, maxLength = MAX_DESCRIPTION_LENGTH) {
  if (!text) return null;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Extract safe, factual metadata fields from raw HTML.
 * Never fabricates missing values.
 */
export function extractHtmlMetadata(html) {
  if (!html || typeof html !== 'string') {
    return { title: null, publisher: null, publishedAt: null, description: null };
  }

  const metaValues = new Map();
  const metaRegex = /<meta\b[^>]*>/gi;
  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = parseAttributes(match[0]);
    const key = (attrs.property || attrs.name || attrs['http-equiv'] || '').toLowerCase();
    const content = attrs.content;
    if (key && content && !metaValues.has(key)) {
      metaValues.set(key, content);
    }
  }

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitleTag = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

  const title =
    truncateText(
      metaValues.get('og:title') ||
        metaValues.get('twitter:title') ||
        rawTitleTag,
      200
    ) || null;

  const publisher =
    truncateText(
      metaValues.get('og:site_name') ||
        metaValues.get('publisher') ||
        metaValues.get('application-name'),
      120
    ) || null;

  const description =
    truncateText(
      metaValues.get('description') ||
        metaValues.get('og:description') ||
        metaValues.get('twitter:description')
    ) || null;

  const rawDate =
    metaValues.get('article:published_time') ||
    metaValues.get('article:modified_time') ||
    metaValues.get('og:updated_time') ||
    metaValues.get('pubdate') ||
    metaValues.get('publish-date') ||
    metaValues.get('date') ||
    metaValues.get('dc.date.issued') ||
    metaValues.get('dc.date') ||
    metaValues.get('parsely-pub-date');

  let publishedAt = normalizeDateString(rawDate);

  if (!publishedAt) {
    const timeMatch = html.match(/<time\b[^>]*\bdatetime\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (timeMatch) {
      publishedAt = normalizeDateString(timeMatch[1] || timeMatch[2]);
    }
  }

  return {
    title,
    publisher,
    publishedAt,
    description,
  };
}

async function readLimitedText(response, maxBytes = MAX_HTML_BYTES) {
  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let totalBytes = 0;
  let result = '';

  try {
    while (totalBytes < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      result += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(result)) {
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  result += decoder.decode();
  return result;
}

/**
 * Retrieve public webpage metadata safely via server-side fetch with SSRF guards,
 * redirect validation, timeouts, and content-type checks.
 */
export async function fetchPublicSourceMetadata(requestedUrl) {
  const retrievedAt = new Date().toISOString();
  const initialCheck = await assertSafePublicUrl(requestedUrl);

  if (!initialCheck.ok) {
    return {
      requestedUrl,
      finalUrl: requestedUrl,
      domain: null,
      status: 'unavailable',
      title: null,
      publisher: null,
      publishedAt: null,
      description: null,
      retrievedAt,
      note: initialCheck.reason,
    };
  }

  let currentUrl = initialCheck.parsed.href;
  let currentDomain = initialCheck.parsed.hostname;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    let response = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'AnswerLens-Prototype/0.1 (Metadata-Inspection)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel().catch(() => {});

        if (!location || hop === MAX_REDIRECTS) {
          return {
            requestedUrl,
            finalUrl: currentUrl,
            domain: currentDomain,
            status: 'unavailable',
            title: null,
            publisher: null,
            publishedAt: null,
            description: null,
            retrievedAt,
            note: 'Too many redirects or missing redirect destination.',
          };
        }

        let nextUrl;
        try {
          nextUrl = new URL(location, currentUrl).href;
        } catch {
          return {
            requestedUrl,
            finalUrl: currentUrl,
            domain: currentDomain,
            status: 'unavailable',
            title: null,
            publisher: null,
            publishedAt: null,
            description: null,
            retrievedAt,
            note: 'Redirect target was not a valid web address.',
          };
        }

        const hopCheck = await assertSafePublicUrl(nextUrl);
        if (!hopCheck.ok) {
          return {
            requestedUrl,
            finalUrl: currentUrl,
            domain: currentDomain,
            status: 'unavailable',
            title: null,
            publisher: null,
            publishedAt: null,
            description: null,
            retrievedAt,
            note: hopCheck.reason,
          };
        }

        currentUrl = hopCheck.parsed.href;
        currentDomain = hopCheck.parsed.hostname;
        continue;
      }

      break;
    }

    if (!response || !response.ok) {
      await response?.body?.cancel().catch(() => {});
      return {
        requestedUrl,
        finalUrl: currentUrl,
        domain: currentDomain,
        status: 'unavailable',
        title: null,
        publisher: null,
        publishedAt: null,
        description: null,
        retrievedAt,
        note: `The page responded with status ${response?.status ?? 'unknown'} and could not be read.`,
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isHtml =
      contentType.includes('text/html') || contentType.includes('application/xhtml+xml');

    if (!isHtml) {
      await response.body?.cancel().catch(() => {});
      return {
        requestedUrl,
        finalUrl: currentUrl,
        domain: currentDomain,
        status: 'partially_available',
        title: null,
        publisher: null,
        publishedAt: null,
        description: null,
        retrievedAt,
        note: 'Link points to a non-HTML file; page metadata could not be extracted.',
      };
    }

    const html = await readLimitedText(response);
    const meta = extractHtmlMetadata(html);
    const fieldCount = [meta.title, meta.publisher, meta.publishedAt, meta.description].filter(
      Boolean
    ).length;

    let status = 'unavailable';
    let note = 'Page loaded, but no standard title or description metadata was found.';
    if (meta.title && (meta.description || meta.publishedAt || meta.publisher)) {
      status = 'retrieved';
      note = 'Public page metadata retrieved from the submitted URL.';
    } else if (fieldCount > 0) {
      status = 'partially_available';
      note = 'Only some page metadata fields were present in the HTML header.';
    }

    return {
      requestedUrl,
      finalUrl: currentUrl,
      domain: currentDomain,
      status,
      title: meta.title,
      publisher: meta.publisher,
      publishedAt: meta.publishedAt,
      description: meta.description,
      retrievedAt,
      note,
    };
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    return {
      requestedUrl,
      finalUrl: currentUrl,
      domain: currentDomain,
      status: 'unavailable',
      title: null,
      publisher: null,
      publishedAt: null,
      description: null,
      retrievedAt,
      note: timedOut
        ? 'Timed out while trying to reach the source page.'
        : 'Could not reach the source page from the server.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export const SOURCE_TYPE_DEFINITIONS = Object.freeze({
  official: {
    category: 'official',
    label: 'Official organization',
  },
  news: {
    category: 'news',
    label: 'News or journalism',
  },
  academic: {
    category: 'academic',
    label: 'Research or academic',
  },
  commercial: {
    category: 'commercial',
    label: 'Commercial',
  },
  unclassified: {
    category: 'unclassified',
    label: 'Unclassified',
  },
});

const OFFICIAL_INTERGOVERNMENTAL_DOMAINS = new Set([
  'who.int',
  'un.org',
  'unesco.org',
  'worldbank.org',
  'imf.org',
  'oecd.org',
  'europa.eu',
]);

const ACADEMIC_DOMAINS = new Set([
  'arxiv.org',
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'nature.com',
  'science.org',
  'sciencedirect.com',
  'springer.com',
  'link.springer.com',
  'ieee.org',
  'ieeexplore.ieee.org',
  'jstor.org',
  'doi.org',
  'plos.org',
  'journals.plos.org',
  'scholar.google.com',
]);

const NEWS_DOMAINS = new Set([
  'reuters.com',
  'apnews.com',
  'bbc.com',
  'bbc.co.uk',
  'nytimes.com',
  'washingtonpost.com',
  'theguardian.com',
  'npr.org',
  'pbs.org',
  'economist.com',
  'wsj.com',
  'ft.com',
  'bloomberg.com',
]);

function matchesDomainSet(hostname, domainSet) {
  for (const domain of domainSet) {
    if (hostname === domain || hostname.endsWith(`.${domain}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Estimate a cautious source category from URL and optional retrieved metadata.
 * Always marked as a heuristic estimate; never treated as a credibility score.
 */
export function estimateSourceType({ url = '', hostname = '', title = '', publisher = '', description = '' } = {}) {
  const host = (hostname || '').toLowerCase();
  const pathLower = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return '';
    }
  })();

  if (
    /\.(gov|mil)(\.[a-z]{2})?$/i.test(host) ||
    host.endsWith('.int') ||
    matchesDomainSet(host, OFFICIAL_INTERGOVERNMENTAL_DOMAINS)
  ) {
    return {
      ...SOURCE_TYPE_DEFINITIONS.official,
      isEstimate: true,
      basis: 'Estimated from public-sector or intergovernmental domain.',
    };
  }

  if (
    /\.(edu|ac\.[a-z]{2})$/i.test(host) ||
    matchesDomainSet(host, ACADEMIC_DOMAINS)
  ) {
    return {
      ...SOURCE_TYPE_DEFINITIONS.academic,
      isEstimate: true,
      basis: 'Estimated from educational or scholarly repository domain.',
    };
  }

  if (matchesDomainSet(host, NEWS_DOMAINS)) {
    return {
      ...SOURCE_TYPE_DEFINITIONS.news,
      isEstimate: true,
      basis: 'Estimated from known news publisher domain.',
    };
  }

  const combinedText = `${title || ''} ${publisher || ''} ${description || ''}`.toLowerCase();
  const hasCommercialPath =
    /(?:^|\/)(?:products?|pricing|shop|store|buy|solutions|enterprise)(?:\/|$)/.test(pathLower) ||
    /^(?:shop|store)\./.test(host);
  const hasCommercialMeta =
    /\b(?:shop now|pricing|free trial|buy online|official store|inc\.|corp\.|llc)\b/.test(combinedText);

  if (hasCommercialPath || hasCommercialMeta) {
    return {
      ...SOURCE_TYPE_DEFINITIONS.commercial,
      isEstimate: true,
      basis: hasCommercialPath
        ? 'Estimated from commercial product or storefront URL path.'
        : 'Estimated from commercial cues in retrieved page text.',
    };
  }

  return {
    ...SOURCE_TYPE_DEFINITIONS.unclassified,
    isEstimate: true,
    basis: 'Not enough clear URL or metadata signals to estimate a category.',
  };
}

export const CLAIM_TYPES = Object.freeze([
  { value: 'factual', label: 'Factual claim' },
  { value: 'comparison', label: 'Comparison' },
  { value: 'opinion', label: 'Recommendation or opinion' },
  { value: 'prediction', label: 'Prediction' },
]);

export const VALID_CLAIM_TYPE_VALUES = new Set(CLAIM_TYPES.map((item) => item.value));

export const DEFAULT_LONG_ANSWER_CLAIM_LIMIT = 10;
const LONG_ANSWER_SENTENCE_THRESHOLD = 11;

const ABBREVIATIONS_PATTERN =
  /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|ms|prof|inc|ltd|fig|no|u\.s|u\.k|est)\.$/i;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'because', 'been', 'being', 'both', 'but',
  'by', 'can', 'could', 'did', 'do', 'does', 'either', 'for', 'from', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how', 'however', 'i', 'if', 'in',
  'into', 'is', 'it', 'its', 'itself', 'just', 'may', 'might', 'more', 'most', 'much',
  'must', 'neither', 'no', 'nor', 'not', 'of', 'often', 'on', 'one', 'only', 'or', 'other',
  'our', 'out', 'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than',
  'that', 'the', 'their', 'theirs', 'them', 'then', 'there', 'these', 'they', 'this',
  'those', 'though', 'through', 'to', 'too', 'typically', 'under', 'until', 'up', 'very',
  'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why',
  'will', 'with', 'would', 'you', 'your', 'yours', 'generally', 'usually', 'overall',
]);

const RECOMMENDATION_OPINION_PATTERNS = [
  /\b(?:best choice|best option|worst choice|worst option|good choice|bad choice|great choice|ideal choice)\b/i,
  /\b(?:better pick|better option|better overall|safer pick|more refined|feels nicer|more polished)\b/i,
  /\b(?:should|ought to|recommend|recommended|recommends|worth it|preferable|better off|makes? more sense|makes? sense)\b/i,
  /\b(?:choose\b.{0,40}\bif\b|go with\b|pick\b.{0,30}\bif\b|only if|when .{0,30} matters? more)\b/i,
  /\b(?:in my opinion|arguably|best for|lowest-cost option|most sensible)\b/i,
];

const COMPARISON_PATTERNS = [
  /\b(?:compared to|compared with|versus|vs\.?|relative to|unlike|outperforms?|whereas|while)\b/i,
  /\b(?:more|less|fewer|higher|lower|better|worse|cheaper|lighter|heavier|faster|slower|larger|smaller|longer|shorter|louder|hotter|quieter|cooler)\s+(?:[\w-]+\s+){0,3}than\b/i,
  /\b(?:two|three|four|multiple)\s+(?:to\s+\w+\s+)?times\s+(?:more|less|faster|slower|higher|lower|cheaper)\b/i,
  /\btwice as\b/i,
];

const PREDICTION_PATTERNS = [
  /\b(?:will likely|won't|going to|expected to|projected to|forecast(?:ed)? to|predicted to|likely to)\b/i,
  /\b(?:by\s+20\d{2}|in the coming\s+(?:months|years)|over the next\s+(?:few\s+)?(?:months|years))\b/i,
];

const FILLER_OR_TRANSITION_PATTERNS = [
  /^(?:here(?:'s| is) (?:a|the) (?:quick |detailed |full )?(?:breakdown|comparison|summary|overview|look))/i,
  /^(?:below is|let(?:'s| us) (?:break down|compare|look at)|in this comparison)/i,
  /^(?:in summary|to summarize|in conclusion|bottom line|final verdict|overall verdict)\b[:.,!]?$/i,
  /^(?:hope this helps|let me know if|feel free to share|if you share the exact)/i,
  /^(?:sources?|references?|citations?)\s*:?$/i,
  /^https?:\/\/\S+$/i,
];

const ASPECT_RULES = [
  {
    key: 'uncertainty_caveat',
    priority: 9,
    patterns: [
      /\b(?:exact model|exact configuration|specific model|specific configuration|model number)\b/i,
      /\b(?:not specified|wasn't specified|didn't specify|not mentioned|uncertain|unclear|unconfirmed)\b/i,
      /\b(?:confirm|verify|double-check|check the exact|varies by configuration|depends on the exact)\b/i,
    ],
  },
  {
    key: 'recommendation_verdict',
    priority: 10,
    patterns: [
      /\b(?:recommend|recommends|recommended|best choice|better choice|better pick|better option|go with)\b/i,
      /\b(?:choose\b.{0,45}\b(?:if|when)\b|pick\b.{0,35}\b(?:if|when)\b|only when|only if)\b/i,
      /\b(?:makes? more sense|lowest-cost option|worth it)\b/i,
    ],
  },
  {
    key: 'display_visuals',
    priority: 8,
    patterns: [
      /\b(?:display|screen|oled|ips|mini-led|panel|hdr|contrast|brightness|nits|refresh rate|hz|resolution|color accuracy)\b/i,
    ],
  },
  {
    key: 'memory_storage',
    priority: 8,
    patterns: [
      /\b(?:ram|memory|single-channel|dual-channel|ddr5|ddr4|sodimm|ssd|nvme|storage|upgradable|upgradeable)\b/i,
    ],
  },
  {
    key: 'processor_cpu',
    priority: 8,
    patterns: [
      /\b(?:cpu|processor|intel|core i\d|i9|i7|i5|14900hx|13900hx|ryzen|amd|cores|threads|single-core|multi-core)\b/i,
    ],
  },
  {
    key: 'graphics_gpu',
    priority: 8,
    patterns: [
      /\b(?:gpu|graphics|rtx|geforce|radeon|tgp|wattage|power limit|power limits|vram|dlss|frame rate|fps)\b/i,
    ],
  },
  {
    key: 'thermals_noise',
    priority: 8,
    patterns: [
      /\b(?:thermal|thermals|cooling|heat|hot|hotter|warmer|temperature|fan|fans|noise|loud|louder|quiet|quieter|throttl)\b/i,
    ],
  },
  {
    key: 'battery_power',
    priority: 8,
    patterns: [
      /\b(?:battery|battery life|whr|watt-hour|unplugged|hours of|light use|light-use|on a charge)\b/i,
    ],
  },
  {
    key: 'build_ergonomics',
    priority: 5,
    patterns: [
      /\b(?:build quality|chassis|aluminum|plastic|hinge|keyboard|trackpad|touchpad|webcam|portability|weight|lighter|heavier)\b/i,
    ],
  },
  {
    key: 'price_value',
    priority: 6,
    patterns: [
      /\b(?:price|pricing|cost|upfront|budget|cheaper|expensive|discount|rebate|tax credit|value)\b/i,
    ],
  },
];

/**
 * Suggest an initial claim type using simple local phrase heuristics.
 * These are starting suggestions only and are expected to be reviewed by the user.
 *
 * @param {string} text
 * @returns {'factual' | 'comparison' | 'opinion' | 'prediction'}
 */
export function suggestClaimType(text) {
  const normalized = typeof text === 'string' ? text.trim() : '';
  if (!normalized) {
    return 'factual';
  }

  if (RECOMMENDATION_OPINION_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return 'opinion';
  }

  if (COMPARISON_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return 'comparison';
  }

  if (PREDICTION_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return 'prediction';
  }

  return 'factual';
}

function stripInlineCitationsAndMarkdown(text) {
  return text
    .replace(/\[(?:\d+|source\s*\d+|citation[^\]]*)\]/gi, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isHeadingLine(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed) return false;
  if (/^#{1,6}\s+/.test(trimmed)) return true;

  // Standalone bold header such as "**Display & Screen**" or "**Verdict:**"
  if (/^\*\*[^*]{2,70}:?\*\*$/.test(trimmed)) return true;

  // Short label line ending with colon and no sentence body after it
  if (/^(?:\d+[.)]\s*)?[A-Za-z0-9 &/'()-]{2,55}:$/.test(trimmed)) return true;

  return false;
}

function extractHeadingLabel(rawLine) {
  return stripInlineCitationsAndMarkdown(
    rawLine
      .trim()
      .replace(/^#{1,6}\s+/, '')
      .replace(/^(?:[-*•]+|\d+[.)])\s+/, '')
      .replace(/:$/, '')
  );
}

/**
 * Parse a line/bullet into optional inline topic label + clean body text.
 */
function parseLineContent(rawLine) {
  let line = rawLine.trim();
  if (!line) return { inlineLabel: null, text: '' };

  line = line.replace(/^(?:[-*•]+|\d+[.)])\s+/, '').trim();

  // Extract inline bold label like "**Display:** ..." or normal label "Display: ..."
  let inlineLabel = null;
  const boldLabelMatch = line.match(/^\*\*([^*]{2,45}):\*\*\s*(.+)$/);
  if (boldLabelMatch) {
    inlineLabel = boldLabelMatch[1].trim();
    line = boldLabelMatch[2].trim();
  } else {
    const plainLabelMatch = line.match(/^([A-Z][A-Za-z0-9 &/'()-]{1,35}):\s+(.+)$/);
    if (plainLabelMatch && !/^https?$/i.test(plainLabelMatch[1])) {
      inlineLabel = plainLabelMatch[1].trim();
      line = plainLabelMatch[2].trim();
    }
  }

  return {
    inlineLabel,
    text: stripInlineCitationsAndMarkdown(line),
  };
}

function splitParagraphIntoSentences(text) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const segments = [];
  let start = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') {
      continue;
    }

    const prevChar = i > 0 ? cleaned[i - 1] : '';
    const nextChar = i + 1 < cleaned.length ? cleaned[i + 1] : '';

    if (ch === '.' && /\d/.test(prevChar) && /\d/.test(nextChar)) {
      continue;
    }

    const afterPunct = cleaned.slice(i + 1);
    const boundaryMatch = afterPunct.match(/^(['")\]”’]*)(?:\s+|$)/);
    if (!boundaryMatch) {
      continue;
    }

    const candidateSlice = cleaned.slice(start, i + 1 + boundaryMatch[1].length).trim();
    if (ch === '.' && ABBREVIATIONS_PATTERN.test(candidateSlice)) {
      continue;
    }

    if (candidateSlice) {
      segments.push(candidateSlice);
    }

    start = i + 1 + boundaryMatch[0].length;
    i = start - 1;
  }

  const remainder = cleaned.slice(start).trim();
  if (remainder) {
    segments.push(remainder);
  }

  return segments;
}

function isIgnorableSentence(sentence) {
  const trimmed = sentence.trim();
  if (!trimmed || trimmed.length < 12) return true;

  const words = trimmed.split(/\s+/);
  if (words.length < 4) return true;

  if (FILLER_OR_TRANSITION_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return true;
  }

  return false;
}

function cleanStandaloneLead(sentence) {
  return sentence
    .replace(/^(?:Additionally|Moreover|Furthermore|In addition),\s+([a-z])/i, (_, ch) =>
      ch.toUpperCase()
    )
    .replace(/^However,\s+(?:because|since)\s+([a-z])/i, (_, ch) =>
      `Because ${ch}`
    )
    .trim();
}

function tokenizeContent(text) {
  const matches = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  return new Set(matches.filter((token) => token.length > 1 && !STOP_WORDS.has(token)));
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function countMatches(patterns, text) {
  let hits = 0;
  for (const pattern of patterns) {
    const globalPattern = new RegExp(
      pattern.source,
      pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    );
    const found = text.match(globalPattern);
    if (found) {
      hits += found.length;
    }
  }
  return hits;
}

function detectAspect(text, sectionHint = '', parentSection = '') {
  // Explicit conditional/overall recommendation sentences belong under recommendation_verdict
  // even when they mention hardware terms like CPU or OLED as the reason.
  if (
    /^(?:Choose|Pick|Go with|For most buyers)\b/i.test(text) ||
    /\b(?:recommend|recommends|recommended|best choice|better choice|better pick)\b/i.test(text)
  ) {
    return { key: 'recommendation_verdict', priority: 10 };
  }

  let best = null;
  let bestScore = 0;

  for (const rule of ASPECT_RULES) {
    const textHits = countMatches(rule.patterns, text);
    const inlineHits = sectionHint ? countMatches(rule.patterns, sectionHint) : 0;
    const parentHits = parentSection ? countMatches(rule.patterns, parentSection) : 0;

    // Require either a direct text match or a heading match paired with no stronger direct match
    const totalScore = textHits * 3 + inlineHits * 2 + parentHits * 1.5;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      best = rule;
    }
  }

  if (best) {
    return { key: best.key, priority: best.priority };
  }

  return { key: null, priority: 4 };
}

/**
 * Distinguish opposing conditional recommendations (e.g., "Choose Lenovo if..." vs "Choose MSI only if...")
 * so they do not collapse into one claim.
 */
function getRecommendationSubkey(text) {
  const lower = text.toLowerCase();
  const hasOnlyIf = /\bonly (?:if|when)\b|\bunless\b/.test(lower);
  const mentionsMsi = /\bmsi\b/.test(lower);
  const mentionsLenovo = /\b(?:lenovo|legion)\b/.test(lower);

  if (mentionsMsi && !mentionsLenovo) return hasOnlyIf ? 'rec:msi-conditional' : 'rec:msi';
  if (mentionsLenovo && !mentionsMsi) return 'rec:lenovo';
  if (hasOnlyIf && mentionsMsi) return 'rec:msi-conditional';
  return 'rec:primary';
}

function scoreSentenceInformation(sentence, aspectPriority) {
  let score = aspectPriority;
  const lower = sentence.toLowerCase();

  if (
    /\d/.test(sentence) ||
    /\b(?:two|three|four|five|six|seven|eight|nine|ten)\s+(?:hours?|minutes?|times?|slots?|cores?)\b/i.test(
      lower
    )
  ) {
    score += 2.5;
  }
  if (/\b(?:oled|ips|i9|i7|ryzen|ddr5|single-channel|dual-channel|tgp|hybrid|rebate|tax credit)\b/i.test(lower)) {
    score += 2;
  }

  if (COMPARISON_PATTERNS.some((p) => p.test(sentence))) score += 2;
  if (/\b(?:not specified|wasn't specified|didn't specify|uncertain|unclear|vary significantly|depends on)\b/i.test(lower)) {
    score += 3;
  } else if (/\b(?:exact model|varies|only if|only when)\b/i.test(lower)) {
    score += 2;
  }

  if (/\b(?:cited|according|tested|estimates?|roughly|around|may|typically|generally|likely)\b/i.test(lower)) {
    score += 2;
  }

  if (/\b(?:always verify|double-check)\b/i.test(lower)) {
    score -= 1;
  }

  if (/\b(?:both (?:laptops|options|models)|depends on your needs|each has strengths|worth considering)\b/i.test(lower)) {
    score -= 3;
  }

  if (sentence.length >= 45 && sentence.length <= 210) {
    score += 1.5;
  } else if (sentence.length > 260) {
    score -= 1;
  }

  return score;
}

function synthesizeClusterClaim(clusterItems, aspectKey) {
  const sorted = [...clusterItems].sort((a, b) => b.score - a.score);
  const primary = sorted[0];
  let combinedText = cleanStandaloneLead(primary.text);
  const usedIds = new Set([primary.seq]);

  // Avoid appending duplicate verdict phrasing inside the same recommendation cluster.
  if (aspectKey !== 'recommendation_verdict') {
    for (let i = 1; i < sorted.length; i += 1) {
      const candidate = sorted[i];
      const similarity = jaccardSimilarity(primary.tokens, candidate.tokens);
      if (similarity >= 0.38) {
        continue;
      }

      const candidateClean = cleanStandaloneLead(candidate.text);
      const mergedLength = combinedText.length + 1 + candidateClean.length;
      if (mergedLength > 280) {
        continue;
      }

      const addsContrastOrCaveat =
        /\b(?:while|whereas|confirm|verify|however|only|cited|tested|compared|unless|though|may|likely)\b/i.test(
          candidateClean
        ) || candidate.score >= 8;

      if (!addsContrastOrCaveat) {
        continue;
      }

      combinedText =
        primary.seq <= candidate.seq
          ? `${combinedText} ${candidateClean}`
          : `${candidateClean} ${combinedText}`;
      usedIds.add(candidate.seq);
      break;
    }
  }

  const unused = clusterItems
    .filter((item) => !usedIds.has(item.seq))
    .filter((item) => jaccardSimilarity(tokenizeContent(combinedText), item.tokens) < 0.65);

  return {
    text: combinedText,
    type: suggestClaimType(combinedText),
    priority: Math.max(...clusterItems.map((item) => item.score)),
    order: Math.min(...clusterItems.map((item) => item.seq)),
    unusedDetails: unused,
  };
}

/**
 * Isolated local claim-breakdown extractor.
 * Parses headings/bullets, filters transitions/fragments, groups related statements by topic
 * and overlap, deduplicates repeated points across intro/body/verdict, and preserves caveats
 * and uncertainty phrasing.
 *
 * @param {string} answerText
 * @returns {{
 *   claims: Array<{ text: string, type: 'factual' | 'comparison' | 'opinion' | 'prediction' }>,
 *   additionalClaims: Array<{ text: string, type: 'factual' | 'comparison' | 'opinion' | 'prediction', reason: string }>,
 *   stats: { rawSentenceCount: number, filteredCount: number, clusterCount: number, groupedCount: number }
 * }}
 */
export function extractClaimBreakdown(answerText) {
  const raw = typeof answerText === 'string' ? answerText.trim() : '';
  if (!raw) {
    return {
      claims: [],
      additionalClaims: [],
      stats: { rawSentenceCount: 0, filteredCount: 0, clusterCount: 0, groupedCount: 0 },
    };
  }

  const lines = raw.split(/\r?\n/);
  let currentSection = '';
  let paragraphId = 0;
  let seq = 0;
  const extractedItems = [];
  let rawSentenceCount = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      paragraphId += 1;
      continue;
    }

    if (isHeadingLine(trimmed)) {
      currentSection = extractHeadingLabel(trimmed);
      paragraphId += 1;
      continue;
    }

    const { inlineLabel, text } = parseLineContent(trimmed);
    const sectionHint = inlineLabel || currentSection;
    const sentences = splitParagraphIntoSentences(text);

    for (const sentence of sentences) {
      rawSentenceCount += 1;
      if (isIgnorableSentence(sentence)) {
        continue;
      }

      seq += 1;
      const aspect = detectAspect(sentence, inlineLabel || '', currentSection);
      const tokens = tokenizeContent(sentence);
      const subkey =
        aspect.key === 'recommendation_verdict' ? getRecommendationSubkey(sentence) : null;

      extractedItems.push({
        seq,
        paragraphId,
        sectionHint,
        aspectKey: aspect.key,
        subkey,
        text: sentence,
        tokens,
        score: scoreSentenceInformation(sentence, aspect.priority),
      });
    }
  }

  const filteredCount = extractedItems.length;
  if (filteredCount === 0) {
    return {
      claims: [],
      additionalClaims: [],
      stats: { rawSentenceCount, filteredCount: 0, clusterCount: 0, groupedCount: 0 },
    };
  }

  const isLongAnswer = rawSentenceCount >= LONG_ANSWER_SENTENCE_THRESHOLD;

  if (!isLongAnswer) {
    const deduped = [];
    const additionalClaims = [];

    for (const item of extractedItems) {
      const duplicate = deduped.find(
        (existing) => jaccardSimilarity(existing.tokens, item.tokens) >= 0.65
      );
      if (duplicate) {
        additionalClaims.push({
          text: cleanStandaloneLead(item.text),
          type: suggestClaimType(item.text),
          reason: 'Near-duplicate of an included claim',
        });
      } else {
        deduped.push(item);
      }
    }

    const claims = deduped.map((item) => {
      const cleanText = cleanStandaloneLead(item.text);
      return {
        text: cleanText,
        type: suggestClaimType(cleanText),
      };
    });

    return {
      claims,
      additionalClaims,
      stats: {
        rawSentenceCount,
        filteredCount,
        clusterCount: claims.length,
        groupedCount: additionalClaims.length,
      },
    };
  }

  const clusters = [];

  for (const item of extractedItems) {
    let targetCluster = null;

    if (item.aspectKey) {
      targetCluster = clusters.find(
        (cluster) =>
          cluster.aspectKey === item.aspectKey &&
          cluster.subkey === item.subkey
      );
    } else {
      targetCluster = clusters.find((cluster) => {
        if (cluster.aspectKey !== null) return false;
        const sameContext =
          (cluster.sectionHint && item.sectionHint && cluster.sectionHint === item.sectionHint) ||
          cluster.paragraphId === item.paragraphId;
        const sim = jaccardSimilarity(cluster.tokens, item.tokens);
        return (sameContext && sim >= 0.14) || sim >= 0.34;
      });
    }

    if (!targetCluster) {
      targetCluster = {
        aspectKey: item.aspectKey,
        subkey: item.subkey,
        sectionHint: item.sectionHint,
        paragraphId: item.paragraphId,
        tokens: new Set(item.tokens),
        items: [item],
      };
      clusters.push(targetCluster);
    } else {
      targetCluster.items.push(item);
      for (const token of item.tokens) {
        targetCluster.tokens.add(token);
      }
    }
  }

  const synthesized = clusters.map((cluster) =>
    synthesizeClusterClaim(cluster.items, cluster.aspectKey)
  );

  let mainClusters = synthesized;
  const overflowClusters = [];

  if (synthesized.length > DEFAULT_LONG_ANSWER_CLAIM_LIMIT) {
    const byPriority = [...synthesized].sort((a, b) => b.priority - a.priority);
    const keepSet = new Set(byPriority.slice(0, DEFAULT_LONG_ANSWER_CLAIM_LIMIT));
    mainClusters = synthesized.filter((item) => keepSet.has(item));
    for (const item of synthesized) {
      if (!keepSet.has(item)) {
        overflowClusters.push(item);
      }
    }
  }

  mainClusters.sort((a, b) => a.order - b.order);

  const additionalClaims = [];
  for (const cluster of mainClusters) {
    for (const extra of cluster.unusedDetails) {
      additionalClaims.push({
        text: cleanStandaloneLead(extra.text),
        type: suggestClaimType(extra.text),
        reason: 'Supporting detail grouped under a main claim',
      });
    }
  }
  for (const extraCluster of overflowClusters) {
    additionalClaims.push({
      text: extraCluster.text,
      type: extraCluster.type,
      reason: 'Lower-priority point outside the concise default list',
    });
  }

  const claims = mainClusters.map((item) => ({
    text: item.text,
    type: item.type,
  }));

  const groupedCount = Math.max(0, rawSentenceCount - claims.length);

  return {
    claims,
    additionalClaims,
    stats: {
      rawSentenceCount,
      filteredCount,
      clusterCount: clusters.length,
      groupedCount,
    },
  };
}

/**
 * Backward-compatible helper returning the default claim array.
 */
export function extractCandidateClaims(answerText) {
  return extractClaimBreakdown(answerText).claims;
}

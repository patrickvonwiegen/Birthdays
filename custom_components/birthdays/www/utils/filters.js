const VALID_TOKENS = new Set([
  'today',
  'upcoming',
  'gift',
  'vip',
  'special',
  'all',
]);

/**
 * Convert card config (`filter_by`, `filters`, or `default_filters`) into normalized filter string.
 * @param {object} config - Card configuration object.
 * @returns {string} Comma-separated filter string.
 */
export function getFilterString(config) {
  if (typeof config?.filter_by === 'string') {
    return config.filter_by;
  }
  if (Array.isArray(config?.filter_by)) {
    return config.filter_by.join(', ');
  }
  if (typeof config?.filters === 'string') {
    return config.filters;
  }
  if (Array.isArray(config?.filters) && config.filters.length > 0) {
    return config.filters.join(', ');
  }
  if (Array.isArray(config?.default_filters) && config.default_filters.length > 0) {
    return config.default_filters.join(', ');
  }
  return 'today, upcoming';
}

/**
 * Parse a single filter term (including optional `!` prefix) into a criterion object.
 * Supports filter keywords (`today`, `upcoming`, `gift`, `vip`, `special`, `all`) and `days[N]`.
 * @param {string} rawTerm - Single raw filter term.
 * @returns {{ negated: boolean, type: string, days?: number } | null}
 */
function parseFilterTerm(rawTerm) {
  const token = String(rawTerm ?? '').trim();
  if (!token) return null;

  const negated = token.startsWith('!');
  const clean = (negated ? token.slice(1) : token).trim().toLowerCase();
  if (!clean) return null;

  const daysMatch = /^days\[\s*(\d+)\s*\]$/.exec(clean);
  if (daysMatch) {
    return {
      negated,
      type: 'days',
      days: parseInt(daysMatch[1], 10),
    };
  }

  if (!VALID_TOKENS.has(clean)) return null;

  return { negated, type: clean };
}

/**
 * Parse comma-separated filter clauses (`OR`) with optional `+` intersections (`AND`) and `!` negations.
 * Standalone `!term` clauses act as global exclusions across all positive clauses.
 * @param {string|string[]} raw - Filter string or token array.
 * @returns {{ positiveClauses: Array<Array<{ negated: boolean, type: string, days?: number }>>, negative: Array<{ negated: boolean, type: string, days?: number }> }}
 */
export function parseFilterTokens(raw) {
  const clauses = Array.isArray(raw)
    ? raw.map((item) => String(item).trim())
    : String(raw ?? '')
        .split(',')
        .map((item) => item.trim());

  const positiveClauses = [];
  const negative = [];

  for (const clause of clauses) {
    if (!clause) continue;

    if (!clause.includes('+')) {
      const term = parseFilterTerm(clause);
      if (!term) continue;
      if (term.negated) {
        negative.push(term);
      } else {
        positiveClauses.push([term]);
      }
      continue;
    }

    const andTerms = clause
      .split('+')
      .map((part) => parseFilterTerm(part))
      .filter(Boolean);

    if (andTerms.length > 0) {
      positiveClauses.push(andTerms);
    }
  }

  return { positiveClauses, negative };
}

function matchesSingleCriterion(birthday, criterion, upcomingThreshold) {
  const type = typeof criterion === 'string' ? criterion : criterion?.type;
  switch (type) {
    case 'today':
      return Boolean(birthday.is_today);
    case 'upcoming':
      return !birthday.is_today && birthday.days_until > 0 && (Number(upcomingThreshold) <= 0 || birthday.days_until <= upcomingThreshold);
    case 'days':
      return typeof birthday.days_until === 'number' && birthday.days_until >= 0 && birthday.days_until <= criterion.days;
    case 'gift':
      return Boolean(birthday.gift_needed);
    case 'vip':
      return Boolean(birthday.is_important);
    case 'special':
      return Boolean(birthday.is_special);
    case 'all':
      return true;
    default:
      return false;
  }
}

/**
 * Filter a birthday entry using TaskOrganizer-style text filter rules.
 * Comma `,` combines clauses with OR, `+` combines terms within a clause with AND, and `!` negates.
 * @param {object} birthday - Enriched birthday object.
 * @param {object} config - Card configuration object.
 * @param {number} upcomingThreshold - Day threshold for `upcoming`.
 * @returns {boolean} True if entry should be displayed.
 */
export function matchesCardFilter(birthday, config, upcomingThreshold) {
  const filterText = getFilterString(config).trim();
  if (!filterText || filterText.toLowerCase() === 'none') {
    return true;
  }

  const { positiveClauses, negative } = parseFilterTokens(filterText);

  for (const neg of negative) {
    if (matchesSingleCriterion(birthday, neg, upcomingThreshold)) {
      return false;
    }
  }

  if (
    positiveClauses.length === 0 ||
    positiveClauses.some((clause) => clause.length === 1 && !clause[0].negated && clause[0].type === 'all')
  ) {
    return true;
  }

  return positiveClauses.some((clause) =>
    clause.every((term) => {
      const matched = matchesSingleCriterion(birthday, term, upcomingThreshold);
      return term.negated ? !matched : matched;
    })
  );
}

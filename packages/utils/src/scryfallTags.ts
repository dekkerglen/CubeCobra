/**
 * Converts a Scryfall Tagger label to its slug, following the rule Scryfall uses for tag slugs:
 * accents are dropped, `+` and `-` in front of a digit become `p` and `m` (so `+1/+1 counters`
 * is `p1-p1-counters`), and every other run of non-alphanumeric characters becomes a single
 * hyphen. Scryfall publishes tag aliases only in label form ("graveyard hate"), while its search
 * accepts them in slug form (`otag:graveyard-hate`), so the card pipeline stores aliases as slugs.
 * Returns an empty string for a label with no Latin letters or digits.
 */
export const tagLabelToSlug = (label: string): string =>
  label
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\+(?=\d)/g, 'p')
    .replace(/(^|[^a-z0-9])-(?=\d)/g, '$1m')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

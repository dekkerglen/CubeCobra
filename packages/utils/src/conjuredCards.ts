/*
 * Alchemy cards can conjure a card: make one out of nothing, straight into a zone. Most conjure a fixed card
 * by name ("conjure a card named Storm Crow onto the battlefield"), which a cube needs on hand much like a
 * token. Scryfall doesn't link those cards reliably, so they are read from the rules text. Duplicates, random
 * cards and spellbooks aren't fixed cards, and are left out.
 */

// Conjured cards the rules text names as a group rather than one by one.
const CONJURED_GROUPS: Record<string, string[]> = {
  'the power nine': [
    'Black Lotus',
    'Mox Pearl',
    'Mox Sapphire',
    'Mox Jet',
    'Mox Ruby',
    'Mox Emerald',
    'Ancestral Recall',
    'Time Walk',
    'Timetwister',
  ],
};

// Characters that can end a card name in running text.
const NAME_END = /[\s,.;:)]/;

/** Where the sentence holding `index` starts: after the last line break or full stop before it. */
const sentenceStart = (text: string, index: number): number => {
  const before = text.slice(0, index);
  return Math.max(before.lastIndexOf('\n'), before.lastIndexOf('. ')) + 1;
};

/**
 * The longest card name `text` starts with, so "Ragavan, Nimble Pilferer onto the battlefield" gives
 * "Ragavan, Nimble Pilferer" and not "Ragavan". Null when it starts with none.
 */
const leadingCardName = (text: string, isCardName: (name: string) => boolean): string | null => {
  let found: string | null = null;
  for (let end = 1; end <= text.length; end++) {
    if (end === text.length || NAME_END.test(text[end]!)) {
      const candidate = text.slice(0, end);
      if (isCardName(candidate)) {
        found = candidate;
      }
    }
  }
  return found;
};

/**
 * The names of the cards a card's rules text conjures, as the text spells them, in order and without repeats.
 * `isCardName` says whether a string is the name of a card.
 */
export const conjuredCardNames = (oracleText: string, isCardName: (name: string) => boolean): string[] => {
  const names: string[] = [];
  const add = (name: string) => {
    if (!names.includes(name)) {
      names.push(name);
    }
  };

  for (const match of oracleText.matchAll(/\bnamed /gi)) {
    const index = match.index ?? 0;
    if (!/\bconjures?\b/i.test(oracleText.slice(sentenceStart(oracleText, index), index))) {
      continue;
    }
    const name = leadingCardName(oracleText.slice(index + match[0].length), isCardName);
    if (name) {
      add(name);
    }
  }

  for (const [group, members] of Object.entries(CONJURED_GROUPS)) {
    if (new RegExp(`\\bconjures? ${group}\\b`, 'i').test(oracleText)) {
      members.forEach(add);
    }
  }

  return names;
};

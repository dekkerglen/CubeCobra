import { tagLabelToSlug } from '@utils/scryfallTags';

describe('tagLabelToSlug', () => {
  it('hyphenates the label form Scryfall uses for aliases', () => {
    expect(tagLabelToSlug('graveyard hate')).toBe('graveyard-hate');
    expect(tagLabelToSlug('army in a can')).toBe('army-in-a-can');
  });

  it('leaves aliases already in slug form alone', () => {
    expect(tagLabelToSlug('tribal-fish')).toBe('tribal-fish');
    expect(tagLabelToSlug('modal-1/3')).toBe('modal-1-3');
    expect(tagLabelToSlug('8-ball (marvel)')).toBe('8-ball-marvel');
  });

  it('collapses punctuation to single hyphens, as Scryfall slugs do', () => {
    expect(tagLabelToSlug("kolaghan's clan")).toBe('kolaghan-s-clan');
    expect(tagLabelToSlug('d&d item')).toBe('d-d-item');
    expect(tagLabelToSlug('avatar: the last airbender')).toBe('avatar-the-last-airbender');
    expect(tagLabelToSlug('miles "tails" prower')).toBe('miles-tails-prower');
  });

  it('spells signed numbers the way Scryfall slugs +1/+1 and -1/-1 tags', () => {
    expect(tagLabelToSlug('+1/+1 counters matter')).toBe('p1-p1-counters-matter');
    expect(tagLabelToSlug('gains -1/-1 counters')).toBe('gains-m1-m1-counters');
    expect(tagLabelToSlug('-1/-1 counters matter')).toBe('m1-m1-counters-matter');
  });

  it('drops accents', () => {
    expect(tagLabelToSlug('anya corazón')).toBe('anya-corazon');
    expect(tagLabelToSlug('mjölnir (marvel)')).toBe('mjolnir-marvel');
  });

  it('returns an empty string when nothing is left', () => {
    expect(tagLabelToSlug('絶対領域')).toBe('');
    expect(tagLabelToSlug('  ')).toBe('');
  });
});

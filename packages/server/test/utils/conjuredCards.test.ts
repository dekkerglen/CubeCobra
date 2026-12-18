import { conjuredCardNames } from '@utils/conjuredCards';

const CARD_NAMES = new Set(
  [
    'Midnight Clock',
    'Ragavan',
    'Ragavan, Nimble Pilferer',
    'Darksteel Ingot',
    'Darksteel Plate',
    "Arguel's Blood Fast",
    'Temple of Aclazotz',
    'Storm Crow',
    'Spotlight Falcon',
  ].map((name) => name.toLowerCase()),
);
const isCardName = (name: string) => CARD_NAMES.has(name.toLowerCase());

describe('conjuredCardNames', () => {
  it('reads a card conjured by name', () => {
    const text =
      'When Rusko, Clockmaker enters the battlefield, conjure a card named Midnight Clock onto the battlefield.\n' +
      'Whenever you cast a noncreature spell, put an hour counter on each permanent you control named Midnight Clock.';
    expect(conjuredCardNames(text, isCardName)).toEqual(['Midnight Clock']);
  });

  it('takes the whole name when a shorter card name starts it', () => {
    const text =
      "Whenever Kari Zev attacks while you don't control a legendary Monkey, conjure a card named Ragavan, Nimble Pilferer onto the battlefield tapped and attacking.";
    expect(conjuredCardNames(text, isCardName)).toEqual(['Ragavan, Nimble Pilferer']);
  });

  it('reads every card one sentence conjures', () => {
    const text =
      'When Darksteel Hydra enters, conjure a card named Darksteel Ingot and a card named Darksteel Plate into your hand.';
    expect(conjuredCardNames(text, isCardName)).toEqual(['Darksteel Ingot', 'Darksteel Plate']);
  });

  it('ignores names in sentences that conjure nothing', () => {
    const text =
      "When High Marshal Arguel dies, conjure a card named Arguel's Blood Fast onto the battlefield and you may transform it. " +
      "If you control an enchantment named Arguel's Blood Fast and a land named Temple of Aclazotz, instead create two tokens.";
    expect(conjuredCardNames(text, isCardName)).toEqual(["Arguel's Blood Fast"]);
  });

  it('includes a card that conjures itself, once', () => {
    const text =
      'When Spotlight Falcon enters, if evidence was collected, conjure a card named Spotlight Falcon into your hand.';
    expect(conjuredCardNames(text, isCardName)).toEqual(['Spotlight Falcon']);
  });

  it('reads the Power Nine', () => {
    const text =
      'When Oracle of the Alpha enters the battlefield, conjure the Power Nine into your library, then shuffle.';
    expect(conjuredCardNames(text, () => false)).toEqual([
      'Black Lotus',
      'Mox Pearl',
      'Mox Sapphire',
      'Mox Jet',
      'Mox Ruby',
      'Mox Emerald',
      'Ancestral Recall',
      'Time Walk',
      'Timetwister',
    ]);
  });

  it('leaves out duplicates, random cards, spellbooks and unknown names', () => {
    expect(
      conjuredCardNames(
        'Double team (When this creature attacks, conjure a duplicate into your hand.)\n' +
          '{1}{R}: Creatures you control named Genasi Rabble-Rouser get +1/+0 until end of turn.',
        isCardName,
      ),
    ).toEqual([]);
    expect(
      conjuredCardNames("Conjure a random card from Tome of the Infinite's spellbook into your hand.", isCardName),
    ).toEqual([]);
    expect(conjuredCardNames('Mage Hand — {T}: Untap target permanent not named Clever Conjurer.', isCardName)).toEqual(
      [],
    );
    expect(conjuredCardNames('Conjure a card named Not A Real Card into your hand.', isCardName)).toEqual([]);
  });
});

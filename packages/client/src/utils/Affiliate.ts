import Card from '@utils/datatypes/Card';
import slugify from 'slugify';

import { cardCollectorNumber, cardMtgoId, cardName, cardSet, cardSetName } from '../../../utils/src/cardutil';

// rel for links that earn a commission (TCGPlayer, Card Kingdom, Mana Pool). Search engines ask
// for paid links to be marked sponsored.
export const AFFILIATE_REL = 'sponsored noopener noreferrer';

// Sent as mass entry's affiliateurl.
export const tcgplayerAffiliate = 'https://tcgplayer.pxf.io/c/5760114/1830156/21018';
// The same Impact link on TCGplayer's own domain, for single-card links.
const tcgplayerCardAffiliate = 'https://partner.tcgplayer.com/c/5760114/1830156/21018';
export const tcgMassEntryUrl = 'https://store.tcgplayer.com/massentry';

export function getTCGLink(card: Card): string {
  if (card.details === undefined) return '#';

  const { name, isToken } = card.details;
  const tcgplayerId = card.details.tcgplayer_id;
  // Link www.tcgplayer.com directly: shop.tcgplayer.com redirects there and drops the query
  // string, Impact's click id included.
  let tcgplayerLink;
  if (tcgplayerId) {
    tcgplayerLink = `https://www.tcgplayer.com/product/${tcgplayerId}`;
  } else {
    const tcgplayerName = isToken ? `${name} Token` : name;
    tcgplayerLink = `https://www.tcgplayer.com/search/magic/product?productLineName=magic&q=${encodeURIComponent(
      tcgplayerName,
    )}`;
  }

  return `${tcgplayerCardAffiliate}?u=${encodeURIComponent(tcgplayerLink)}`;
}

export const getCardMarketLink = (card: Card): string =>
  `https://www.cardmarket.com/en/Magic/Products/Singles/${cardSetName(card)
    .replace(/ /g, '-')
    .replace(/[:,."']/g, '')}/${cardName(card).replace(/ /g, '-').replace(/:/g, '').replace(/\./g, '')}`;

// Cardhoarder sells MTGO cards: link the printing by its MTGO id, or search by name for a printing
// that isn't on MTGO.
export const getCardHoarderLink = (card: Card): string => {
  const mtgoId = cardMtgoId(card);
  const tracking = 'utm_source=cubecobra&utm_medium=card';
  if (mtgoId > 0) {
    return `https://www.cardhoarder.com/cards/${mtgoId}?${tracking}`;
  }
  return `https://www.cardhoarder.com/cards?cardname=${encodeURIComponent(cardName(card))}&${tracking}`;
};

export const nameToDashedUrlComponent = (str: string): string =>
  str
    .replace(' - ', '-')
    .replace(/ /g, '-')
    .replace(/[:,."']/g, '')
    .toLowerCase();

const cardKingdomAffiliateParams = 'partner=CubeCobra&utm_source=CubeCobra&utm_medium=affiliate&utm_campaign=CubeCobra';

// Card Kingdom's product URLs don't follow from the card's set and name, so link the path from
// their pricelist, and fall back to a name search for printings they don't list.
export const getCardKingdomLink = (card: Card): string => {
  const path = card.details?.cardkingdom_path;
  if (path) {
    return `https://www.cardkingdom.com/${path}?${cardKingdomAffiliateParams}`;
  }
  return `https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=${encodeURIComponent(
    cardName(card),
  )}&${cardKingdomAffiliateParams}`;
};

export const cardKingdomBulkLink = `https://www.cardkingdom.com/builder?partner=CubeCobra&partner_args=CubeCobra%2Cdecklist&utm_source=CubeCobra&utm_medium=deck&utm_campaign=CubeCobra`;

export const getManaPoolLink = (card: Card): string =>
  `https://manapool.com/card/${cardSet(card).toLowerCase()}/${cardCollectorNumber(card)}/${slugify(cardName(card), {
    lower: true,
  })}?ref=cubecobra`;

export const getBulkManaPoolLink = (cards: Card[]): string => {
  const cardString = cards
    .map((card) => `${cardName(card)} [${cardSet(card)}] ${cardCollectorNumber(card)}`)
    .join('\n');

  /* base64 encode the card string
   * Because the collector number may contain non-latin characters like ★ and btoa only works with latin1 character set,
   * we use the solution in https://stackoverflow.com/a/70714541 to encode before btoa in order to have valid characters.
   * Even though unescape is deprecated, it works in all browsers at this time
   */
  const encodedCardString = btoa(unescape(encodeURIComponent(cardString)));
  return `https://manapool.com/add-deck?ref=cubecobra&deck=${encodedCardString}`;
};

export default { getTCGLink, tcgMassEntryUrl, tcgplayerAffiliate };

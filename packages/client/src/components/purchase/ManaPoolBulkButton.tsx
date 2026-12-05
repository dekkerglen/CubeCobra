import React, { useMemo } from 'react';

import { cardPriceManaPool } from '@utils/cardutil';
import Card from '@utils/datatypes/Card';

import { Flexbox } from 'components/base/Layout';
import { AFFILIATE_REL, getBulkManaPoolLink } from 'utils/Affiliate';
import { trackEvent } from 'utils/analytics';

import Button from '../base/Button';
import Text from '../base/Text';

interface MassBuyButtonProps {
  cards: Card[];
  block?: boolean;
}

const ManaPoolBulkButton: React.FC<MassBuyButtonProps> = ({ cards, block = true }) => {
  const price = useMemo(() => cards.reduce((acc, card) => acc + (cardPriceManaPool(card) ?? 0), 0), [cards]);

  return (
    <Button
      type="link"
      block={block}
      outline
      color="accent"
      href={getBulkManaPoolLink(cards)}
      rel={AFFILIATE_REL}
      onClick={() => trackEvent('affiliate_click', { vendor: 'manapool', scope: 'bulk', cards_value: price })}
    >
      <Flexbox direction="row" justify="between" gap="2" className="w-full">
        <Text semibold>Mana Pool</Text>
        {price > 0 && <Text semibold>{`$${price.toFixed(2)}`}</Text>}
      </Flexbox>
    </Button>
  );
};

export default ManaPoolBulkButton;

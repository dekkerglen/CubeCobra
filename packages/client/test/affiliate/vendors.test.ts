import { createCardDetails } from '../../../server/test/test-utils/data';
import { purchaseOptions } from '../../src/components/purchase/vendors';

describe('purchaseOptions', () => {
  it('marks only the vendors with an affiliate program as affiliate links', () => {
    const options = purchaseOptions(createCardDetails({ name: 'Lightning Bolt' }));

    const affiliate = Object.fromEntries(options.map((option) => [option.vendor, option.affiliate]));
    expect(affiliate).toEqual({
      tcgplayer: true,
      cardkingdom: true,
      manapool: true,
      cardmarket: false,
      cardhoarder: false,
    });
  });
});

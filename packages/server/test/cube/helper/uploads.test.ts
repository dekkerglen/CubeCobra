import { IMPORT_TOO_LARGE_MESSAGE, MAX_IMPORT_CARDS, MAX_IMPORT_LINE_COUNT } from '@utils/importParsing';
import * as carddb from 'serverutils/carddb';
import { bulkUpload } from 'serverutils/cube';
import * as cubefn from 'serverutils/cubefn';
import * as render from 'serverutils/render';

import { blogDao, changelogDao, cubeDao } from '../../../src/dynamo/daos';
import { createCardDetails, createCube, createUser } from '../../test-utils/data';

jest.mock('../../../src/dynamo/models/cube');
jest.mock('../../../src/dynamo/daos', () => ({
  blogDao: {
    createBlog: jest.fn(),
  },
  changelogDao: {
    createChangelog: jest.fn(),
  },
  cubeDao: {
    getCards: jest.fn(),
    updateCards: jest.fn(),
  },
  feedDao: {
    batchPutUnhydrated: jest.fn(),
  },
}));
jest.mock('serverutils/carddb');
jest.mock('serverutils/cubefn');
jest.mock('serverutils/render');
jest.mock('serverutils/cube', () => ({
  ...jest.requireActual('serverutils/cube'),
}));

describe('Bulk Upload', () => {
  const flashMock = jest.fn();

  const setupBasicMocks = (
    existingCards: { mainboard: any[]; maybeboard: any[] } = { mainboard: [], maybeboard: [] },
  ) => {
    (cubeDao.getCards as jest.Mock).mockResolvedValue(existingCards);
    (changelogDao.createChangelog as jest.Mock).mockResolvedValue('changelog-id');
    (blogDao.createBlog as jest.Mock).mockResolvedValue('blog-id');
  };

  const createMockCardFromCSV = (details: any) => ({
    tags: [],
    status: 'Owned',
    colors: details.color_identity,
    cmc: details.cmc,
    cardID: details.scryfall_id,
    type_line: details.type,
    addedTmsp: new Date().valueOf().toString(),
    finish: 'Non-foil',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('CSV Upload', () => {
    it('should handle CSV upload with valid cards and render confirmation page', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });

      const csvContent = 'name,CMC,Type,Color,Rarity\nLightning Bolt,1,Instant,R,C';

      const mockCard = createMockCardFromCSV(
        createCardDetails({
          name: 'Lightning Bolt',
          scryfall_id: 'abcdefg-hijklmn',
        }),
      );

      setupBasicMocks();
      (cubefn.CSVtoCards as jest.Mock).mockReturnValue({
        newCards: [mockCard],
        newMaybe: [],
        cardsByBoard: { mainboard: [mockCard] },
        missing: [],
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        csvContent,
        cube,
      );

      // bulkUpload now always renders the confirmation page
      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          added: ['abcdefg-hijklmn'],
          addedByBoard: { mainboard: [mockCard] },
          missing: [],
        }),
      );
    });

    it('should handle CSV upload with board column grouping cards by board', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });

      const csvContent =
        'name,CMC,Type,Color,board,Rarity\nLightning Bolt,1,Instant,R,mainboard,C\nHealingSalve,1,Instant,W,maybeboard,C';

      const mockCard1 = createMockCardFromCSV(createCardDetails({ name: 'Lightning Bolt', scryfall_id: 'bolt-id' }));
      const mockCard2 = createMockCardFromCSV(createCardDetails({ name: 'Healing Salve', scryfall_id: 'salve-id' }));

      setupBasicMocks();
      (cubefn.CSVtoCards as jest.Mock).mockReturnValue({
        newCards: [mockCard1],
        newMaybe: [mockCard2],
        cardsByBoard: { mainboard: [mockCard1], maybeboard: [mockCard2] },
        missing: [],
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        csvContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: { mainboard: [mockCard1], maybeboard: [mockCard2] },
          missing: [],
        }),
      );
    });

    it('should handle CSV upload with missing cards', async () => {
      const owner = createUser();
      const cube = createCube({ owner });
      const csvContent = 'name,CMC,Type,Color,Rarity\nNotARealCard,1,Instant,R,C';

      setupBasicMocks();
      (cubefn.CSVtoCards as jest.Mock).mockReturnValue({
        newCards: [],
        newMaybe: [],
        cardsByBoard: {},
        missing: ['NotARealCard'],
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        csvContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          added: [],
          missing: expect.arrayContaining(['NotARealCard']),
        }),
      );
    });

    it('should route a single-column (name-only) CSV through the CSV parser', async () => {
      // The first line ("name") has no commas, so the old comma-counting heuristic mis-classified
      // this as plain text and never handed it to Papaparse, breaking quoted names with commas.
      const owner = createUser();
      const cube = createCube({ owner });
      const csvContent = 'name\n"Adeline, Resplendent Cathar"\nBalance';

      const mockCard = createMockCardFromCSV(
        createCardDetails({ name: 'Adeline, Resplendent Cathar', scryfall_id: 'adeline-id' }),
      );

      setupBasicMocks();
      (cubefn.CSVtoCards as jest.Mock).mockReturnValue({
        newCards: [mockCard],
        newMaybe: [],
        cardsByBoard: { mainboard: [mockCard] },
        missing: [],
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        csvContent,
        cube,
      );

      // The whole CSV string (not a line-parsed subset) must reach CSVtoCards.
      expect(cubefn.CSVtoCards).toHaveBeenCalledWith(csvContent, 'mainboard');
      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          added: ['adeline-id'],
          addedByBoard: { mainboard: [mockCard] },
          missing: [],
        }),
      );
    });

    it('should pass the selected board to CSVtoCards as the default board', async () => {
      const owner = createUser();
      const cube = createCube({ owner });
      const csvContent = 'name\nLightning Bolt';

      setupBasicMocks();
      (cubefn.CSVtoCards as jest.Mock).mockReturnValue({ newCards: [], newMaybe: [], cardsByBoard: {}, missing: [] });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'tokens' } } as any,
        {} as any,
        csvContent,
        cube,
      );

      expect(cubefn.CSVtoCards).toHaveBeenCalledWith(csvContent, 'tokens');
    });

    it('should handle CSV upload with added and missing cards', async () => {
      const owner = createUser();
      const cube = createCube({ owner });
      const csvContent = 'name,CMC,Type,Color,Rarity\nNotARealCard,1,Instant,R,C\nLightning Bolt,1,Instant,R,C';

      const mockCard = createMockCardFromCSV(
        createCardDetails({
          name: 'Lightning Bolt',
          scryfall_id: 'abcdefg-hijklmn',
        }),
      );

      setupBasicMocks();
      (cubefn.CSVtoCards as jest.Mock).mockReturnValue({
        newCards: [mockCard],
        newMaybe: [],
        cardsByBoard: { mainboard: [mockCard] },
        missing: ['NotARealCard'],
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        csvContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          added: ['abcdefg-hijklmn'],
          missing: expect.arrayContaining(['NotARealCard']),
        }),
      );
    });
  });

  describe('Text Upload', () => {
    it('should handle text upload with valid cards and render confirmation page', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = '2x Lightning Bolt\nDark Ritual';

      const cards = ['Lightning Bolt', 'Dark Ritual'].map((name) =>
        createCardDetails({ name, scryfall_id: `${name.toLowerCase().replace(' ', '-')}-id` }),
      );

      setupBasicMocks();

      // Mock getMostReasonable for each card
      (carddb.getMostReasonable as jest.Mock).mockReturnValueOnce(cards[0]).mockReturnValueOnce(cards[1]);

      // Mock cardFromId for detail lookups
      (carddb.cardFromId as jest.Mock)
        .mockReturnValueOnce(cards[0])
        .mockReturnValueOnce(cards[0])
        .mockReturnValueOnce(cards[1]);

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'mainboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      // bulkUpload now always renders the confirmation page
      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: expect.objectContaining({
            mainboard: expect.any(Array),
          }),
        }),
      );
    });

    it('should handle text upload with set specifications', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = 'Lightning Bolt (LEA) 123';

      setupBasicMocks();
      (carddb.getIdsFromName as jest.Mock).mockReturnValue(['bolt-id']);
      (carddb.cardFromId as jest.Mock).mockReturnValue({
        set: 'lea',
        collector_number: '123',
        name: 'Lightning Bolt',
        scryfall_id: 'bolt-id',
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'mainboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: expect.objectContaining({
            mainboard: ['bolt-id'],
          }),
        }),
      );
    });

    it('should handle text upload with a square-bracket set (Delver Lens / ManaPools style)', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = '1 Agent of the Fates [THS]';

      setupBasicMocks();
      (carddb.getIdsFromName as jest.Mock).mockReturnValue(['ths-id', 'other-id']);
      (carddb.cardFromId as jest.Mock).mockImplementation((id: string) => {
        if (id === 'ths-id') {
          return { set: 'ths', collector_number: '85', name: 'Agent of the Fates', scryfall_id: 'ths-id' };
        }
        return { set: 'other', collector_number: '1', name: 'Agent of the Fates', scryfall_id: 'other-id' };
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'mainboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: expect.objectContaining({
            mainboard: ['ths-id'],
          }),
        }),
      );
    });

    it('should prefer the printing matching both set and collector number', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      // Two printings from the same set, different collector numbers.
      const textContent = '1 Nightmare [M14] 111';

      setupBasicMocks();
      (carddb.getIdsFromName as jest.Mock).mockReturnValue(['m14-108', 'm14-111']);
      (carddb.cardFromId as jest.Mock).mockImplementation((id: string) => {
        if (id === 'm14-111') {
          return { set: 'm14', collector_number: '111', name: 'Nightmare', scryfall_id: 'm14-111' };
        }
        return { set: 'm14', collector_number: '108', name: 'Nightmare', scryfall_id: 'm14-108' };
      });

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'mainboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: expect.objectContaining({
            mainboard: ['m14-111'],
          }),
        }),
      );
    });

    it('should fall back to the first printing when the requested set does not exist', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = '1 Nightmare [ZZZ]';

      setupBasicMocks();
      (carddb.getIdsFromName as jest.Mock).mockReturnValue(['first-id', 'second-id']);
      (carddb.cardFromId as jest.Mock).mockImplementation((id: string) => ({
        set: 'm14',
        collector_number: id === 'first-id' ? '108' : '109',
        name: 'Nightmare',
        scryfall_id: id,
      }));

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'mainboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: expect.objectContaining({
            mainboard: ['first-id'],
          }),
        }),
      );
    });

    it('should handle text upload with missing cards', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = 'NotARealCard\nAlsoNotReal';

      setupBasicMocks();
      (carddb.getMostReasonable as jest.Mock).mockReturnValue(null);

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          missing: expect.arrayContaining(['NotARealCard', 'AlsoNotReal']),
        }),
      );
    });

    it('should handle text upload with added and missing cards', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = 'Healing Salve\nAlsoNotReal';

      const hsDetails = createCardDetails({
        name: 'Healing Salve',
        scryfall_id: 'healing-salve',
        error: false,
      });

      setupBasicMocks();

      // Mock getMostReasonable to return hsDetails for 'Healing Salve' and null for 'AlsoNotReal'
      (carddb.getMostReasonable as jest.Mock).mockReturnValueOnce(hsDetails).mockReturnValueOnce(null);

      // Mock cardFromId to always return hsDetails when called (since only healing-salve will be looked up)
      (carddb.cardFromId as jest.Mock).mockReturnValue(hsDetails);

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'mainboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          added: ['healing-salve'],
          addedByBoard: { mainboard: ['healing-salve'] },
          missing: expect.arrayContaining(['AlsoNotReal']),
        }),
      );
    });

    it('should use custom board from request body for text upload', async () => {
      const owner = createUser({ following: ['user1'] });
      const cube = createCube({ owner });
      const textContent = 'Lightning Bolt';

      const boltDetails = createCardDetails({
        name: 'Lightning Bolt',
        scryfall_id: 'bolt-id',
        error: false,
      });

      setupBasicMocks();
      (carddb.getMostReasonable as jest.Mock).mockReturnValue(boltDetails);
      (carddb.cardFromId as jest.Mock).mockReturnValue(boltDetails);

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: { board: 'maybeboard' } } as any,
        {} as any,
        textContent,
        cube,
      );

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'BulkUploadPage',
        expect.objectContaining({
          addedByBoard: { maybeboard: ['bolt-id'] },
        }),
      );
    });

    it('caps the copies a single line can add', async () => {
      const owner = createUser();
      const cube = createCube({ owner });
      const plains = createCardDetails({ name: 'Plains', scryfall_id: 'plains-id', error: false });

      setupBasicMocks();
      (carddb.getMostReasonable as jest.Mock).mockReturnValue(plains);
      (carddb.cardFromId as jest.Mock).mockReturnValue(plains);

      await bulkUpload(
        { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
        {} as any,
        '9999 Plains',
        cube,
      );

      const props = (render.render as jest.Mock).mock.calls[0][3];
      expect(props.added).toHaveLength(MAX_IMPORT_LINE_COUNT);
    });

    it('refuses a text import that would add more cards than a cube can hold', async () => {
      const owner = createUser();
      const cube = createCube({ owner });
      const plains = createCardDetails({ name: 'Plains', scryfall_id: 'plains-id', error: false });

      setupBasicMocks();
      (carddb.getMostReasonable as jest.Mock).mockReturnValue(plains);
      (carddb.cardFromId as jest.Mock).mockReturnValue(plains);

      const lines = Array(MAX_IMPORT_CARDS / MAX_IMPORT_LINE_COUNT + 1).fill(`${MAX_IMPORT_LINE_COUNT} Plains`);
      await expect(
        bulkUpload(
          { user: owner, flash: flashMock, params: { id: cube.id }, body: {} } as any,
          {} as any,
          lines.join('\n'),
          cube,
        ),
      ).rejects.toThrow(IMPORT_TOO_LARGE_MESSAGE);
      expect(render.render).not.toHaveBeenCalled();
    });
  });
});

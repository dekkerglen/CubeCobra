jest.mock('serverutils/carddb', () => ({
  cardFromId: jest.fn(),
  getPlaceholderCard: jest.fn(),
}));

jest.mock('serverutils/cloudwatch', () => ({
  __esModule: true,
  default: { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
}));

jest.mock('serverutils/imageutil', () => ({
  getImageData: jest.fn(() => ({ uri: 'img', artist: 'a', id: 'i', imageName: 'n' })),
}));

jest.mock('../../src/dynamo/s3client', () => ({
  getObject: jest.fn(),
  putObject: jest.fn(),
  deleteObject: jest.fn(),
  getObjectVersion: jest.fn(),
  listObjectVersions: jest.fn(),
}));

import { GetCommand, PutCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

import { CubeDynamoDao } from '../../src/dynamo/dao/CubeDynamoDao';
import { getObject } from '../../src/dynamo/s3client';
import { createCube, createUser } from '../test-utils/data';

const TABLE = 'TEST_TABLE';
const owner = createUser();

// Follows and unfollows move likeCount by an atomic ADD that leaves DynamoVersion alone, so
// optimistic locking cannot catch one. Every full save of the cube row must keep the stored count.
describe('CubeDynamoDao like count', () => {
  let send: jest.Mock;
  let dao: CubeDynamoDao;
  let storedLikeCount: number;
  let likeLandsAfterFirstRead: boolean;
  let reads: number;

  const storedCube = createCube({ id: 'cube-1', owner, likeCount: 4, cardCount: 0, version: 3 });
  const { owner: _owner, image: _image, ...row } = storedCube;

  const prepareChangelog = jest.fn(async () => ({
    id: 'log-1',
    transactItem: { Put: { TableName: TABLE, Item: { PK: 'CHANGELOG#log-1', SK: 'CHANGELOG' } } },
  }));

  beforeEach(() => {
    jest.clearAllMocks();
    storedLikeCount = 4;
    likeLandsAfterFirstRead = false;
    reads = 0;
    send = jest.fn(async (command: any) => {
      if (command instanceof GetCommand) {
        reads += 1;
        const item = { ...row, owner: owner.id, likeCount: storedLikeCount };
        if (likeLandsAfterFirstRead && reads === 1) {
          storedLikeCount += 1;
        }
        return { Item: { PK: 'CUBE#cube-1', SK: 'CUBE', DynamoVersion: 7, item } };
      }
      return {};
    });
    (getObject as jest.Mock).mockResolvedValue({ mainboard: [], maybeboard: [] });
    const userDao = { getById: jest.fn(async () => owner), batchGet: jest.fn(async () => [owner]) };
    dao = new CubeDynamoDao({ send } as any, userDao as any, TABLE, { prepareChangelog } as any);
  });

  const commands = () => send.mock.calls.map(([command]) => command);

  it('update() keeps the stored count when saving a copy read before a like', async () => {
    await dao.update({ ...storedCube, likeCount: 2, name: 'Renamed' }, { skipTimestampUpdate: true });

    const put = commands().find((command: any) => command instanceof PutCommand) as PutCommand;
    expect(put.input.Item!.item).toEqual(expect.objectContaining({ name: 'Renamed', likeCount: 4 }));
  });

  it('update() picks up a like that lands while it is saving', async () => {
    likeLandsAfterFirstRead = true;

    await dao.update({ ...storedCube }, { skipTimestampUpdate: true });

    const put = commands().find((command: any) => command instanceof PutCommand) as PutCommand;
    expect(put.input.Item!.item.likeCount).toBe(5);
  });

  it('commitCards() keeps a like that lands after it loads the cube', async () => {
    likeLandsAfterFirstRead = true;

    await dao.commitCards('cube-1', { mainboard: [], maybeboard: [] } as any, {} as any, 3);

    const transact = commands().find((command: any) => command instanceof TransactWriteCommand) as TransactWriteCommand;
    const cubePut = transact.input.TransactItems!.find((item) => item.Put?.Item?.PK === 'CUBE#cube-1')!.Put!;
    expect(cubePut.Item!.item).toEqual(expect.objectContaining({ likeCount: 5, version: 4 }));
    expect(cubePut.ExpressionAttributeValues).toEqual(expect.objectContaining({ ':expectedVersion': 7 }));
  });
});

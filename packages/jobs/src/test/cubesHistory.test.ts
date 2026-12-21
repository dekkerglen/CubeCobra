import { decodeCubesHistory } from '../utils/cubesHistory';

describe('decodeCubesHistory', () => {
  it('maps oracle indexes back to oracle ids', () => {
    const cubes = decodeCubesHistory({
      cubes: { a: [0, 1], b: [1] },
      indexToOracleMap: { 0: 'oracle-0', 1: 'oracle-1' },
    });

    expect(cubes).toEqual({ a: ['oracle-0', 'oracle-1'], b: ['oracle-1'] });
  });

  // update_cube_history leaves empty cubes out of every play rate denominator, so the
  // catalog's popularity must too, or the card page's newest point disagrees with its history.
  it('drops empty cubes so they do not count toward popularity', () => {
    const cubes = decodeCubesHistory({
      cubes: { a: [0], empty: [] },
      indexToOracleMap: { 0: 'oracle-0' },
    });

    expect(Object.keys(cubes)).toEqual(['a']);
  });
});

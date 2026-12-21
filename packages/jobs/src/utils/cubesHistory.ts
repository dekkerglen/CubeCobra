export type CubeDict = Record<string, string[]>;

/** The cubes_history snapshot update_cube_history writes, with oracles stored as indexes. */
export interface CubesHistory {
  cubes: Record<string, number[]>;
  indexToOracleMap: Record<number, string>;
}

/**
 * Empty cubes are dropped, since every cube kept here counts toward the popularity
 * denominator. update_cube_history excludes them from the weekly play rates the same
 * way, and the card page plots the catalog's figure as the newest point of that series.
 */
export const decodeCubesHistory = (data: CubesHistory): CubeDict => {
  const cubes: CubeDict = {};

  for (const [cubeId, cube] of Object.entries(data.cubes)) {
    if (cube.length === 0) {
      continue;
    }

    cubes[cubeId] = cube
      .map((index) => data.indexToOracleMap[index])
      .filter((oracle): oracle is string => oracle !== undefined);
  }

  return cubes;
};

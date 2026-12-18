import React from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import CardType from '@utils/datatypes/Card';

import CubeContext from 'contexts/CubeContext';

import Tokens from '../../src/analytics/Tokens';

jest.mock('components/Markdown', () => ({
  __esModule: true,
  default: ({ markdown }: { markdown: string }) => <div>{markdown}</div>,
}));

const token = (overrides: Record<string, unknown> = {}) =>
  ({
    cardID: 'token-1',
    details: {
      name: 'Angel',
      oracle_id: 'oracle-angel',
      image_normal: 'https://img.example/angel.png',
      set: 'tsnc',
      collector_number: '2',
      colors: [],
      color_identity: [],
      prices: {},
      type: 'Token Creature — Angel',
      ...(overrides as Record<string, unknown>),
    },
  }) as unknown as CardType;

const sourceCard = () =>
  ({
    cardID: 'source-1',
    index: 0,
    board: 'mainboard',
    details: { name: 'Elspeth', colors: [], type: 'Planeswalker', tokens: ['token-1'] },
  }) as unknown as CardType;

const renderTokens = (tokenCard: CardType) =>
  render(
    <CubeContext.Provider
      value={{ cube: { id: 'cube-1', name: 'Test Cube' }, changedCards: { mainboard: [sourceCard()] } } as any}
    >
      <Tokens tokenMap={{ 'token-1': tokenCard }} />
    </CubeContext.Provider>,
  );

describe('Tokens analysis view', () => {
  it('renders the token image with the shared card border', () => {
    const { container } = renderTokens(token());
    const img = container.querySelector('img[alt="Angel"]');
    expect(img).toBeInTheDocument();
    expect(img).toHaveClass('card-border');
  });

  it('uses the rounder Alpha corners for an Alpha printing', () => {
    const { container } = renderTokens(token({ set: 'lea' }));
    expect(container.querySelector('img[alt="Angel"]')).toHaveClass('card-border-alpha');
  });

  it('does not use the Alpha corners for a normal printing', () => {
    const { container } = renderTokens(token());
    expect(container.querySelector('img[alt="Angel"]')).not.toHaveClass('card-border-alpha');
  });
});

describe('Tokens analysis view printing choice', () => {
  const myr = (id: string, set: string, released_at: string, name = 'Myr', extra: Record<string, unknown> = {}) =>
    ({
      cardID: id,
      details: {
        scryfall_id: id,
        name,
        oracle_id: 'oracle-myr',
        image_normal: `https://img.example/${id}.png`,
        set,
        released_at,
        collector_number: '1',
        language: 'en',
        isToken: true,
        colors: [],
        color_identity: [],
        prices: {},
        type: 'Token Artifact Creature — Myr',
        ...extra,
      },
    }) as unknown as CardType;

  const creator = (name: string, set: string, released_at: string, tokens: string[]) =>
    ({
      cardID: name,
      board: 'mainboard',
      details: { name, scryfall_id: name, set, released_at, colors: [], type: 'Artifact', tokens },
    }) as unknown as CardType;

  // As the server sends it: the linked printings, the creators' own sets' printings and the fallback.
  const tokenMap = {
    'egg-pawn': myr('egg-pawn', 'sld', '2025-07-14', 'Egg Pawn', { promo_types: ['universesbeyond'] }),
    tnph: myr('tnph', 'tnph', '2011-05-13'),
    tsom: myr('tsom', 'tsom', '2010-10-01'),
    ttdc: myr('ttdc', 'ttdc', '2025-04-11'),
  };

  const renderWith = (mainboard: CardType[]) =>
    render(
      <CubeContext.Provider value={{ cube: { id: 'cube-1', name: 'Test Cube' }, changedCards: { mainboard } } as any}>
        <Tokens tokenMap={tokenMap} />
      </CubeContext.Provider>,
    );

  const myrMatrix = creator('Myr Matrix', 'dst', '2004-02-06', ['egg-pawn']);
  const myrBattlesphere = creator('Myr Battlesphere', 'som', '2010-10-01', ['tnph']);

  // The image is a loading placeholder under jsdom, so read the printing from the export instead.
  const copiedList = async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByText('Copy to clipboard'));
    await screen.findByText('Copied to clipboard successfully.');
    return writeText.mock.calls[0][0];
  };

  it("shows one printing per token, from a creator's own set", async () => {
    renderWith([myrMatrix, myrBattlesphere]);
    expect(screen.getByText('Tokens (1)')).toBeInTheDocument();
    expect(await copiedList()).toBe('1 Myr (TSOM) 1');
  });

  it('shows a plain printing instead of a reskin no card in the cube comes from', async () => {
    const { container } = renderWith([myrMatrix]);
    expect(container.querySelector('img[alt="Egg Pawn"]')).not.toBeInTheDocument();
    expect(await copiedList()).toBe('1 Myr (TTDC) 1');
  });

  it('shows a Secret Lair token for a card from the same drop', async () => {
    renderWith([creator('Egg Hammer', 'sld', '2025-07-14', ['egg-pawn'])]);
    expect(await copiedList()).toBe('1 Egg Pawn (SLD) 1');
  });
});

describe('Tokens analysis view conjured cards', () => {
  const conjurer = (name: string, conjures: string[]) =>
    ({
      cardID: name,
      board: 'mainboard',
      details: { name, scryfall_id: name, set: 'ybro', colors: [], type: 'Creature', tokens: [], conjures },
    }) as unknown as CardType;

  const conjuredMap = {
    'oracle-clock': {
      cardID: 'clock-id',
      details: { name: 'Midnight Clock', scryfall_id: 'clock-id', oracle_id: 'oracle-clock', colors: [], prices: {} },
    } as unknown as CardType,
  };

  const renderWith = (mainboard: CardType[], map: Record<string, CardType> = conjuredMap) =>
    render(
      <CubeContext.Provider value={{ cube: { id: 'cube-1', name: 'Test Cube' }, changedCards: { mainboard } } as any}>
        <Tokens tokenMap={{}} conjuredMap={map} />
      </CubeContext.Provider>,
    );

  it('lists each conjured card once with the cards that conjure it', () => {
    const { container } = renderWith([
      conjurer('Rusko, Clockmaker', ['oracle-clock']),
      conjurer('Clock Fan', ['oracle-clock']),
    ]);
    expect(screen.getByText('Conjured cards (1)')).toBeInTheDocument();
    expect(container.querySelector('a[href="/tool/card/clock-id"] img[alt="Midnight Clock"]')).toBeInTheDocument();
    expect(screen.getByText('[[Clock Fan|Clock Fan]] [[Rusko, Clockmaker|Rusko, Clockmaker]]')).toBeInTheDocument();
  });

  it('has no conjured section when nothing is conjured', () => {
    renderWith([conjurer('Rusko, Clockmaker', ['oracle-clock'])], {});
    expect(screen.queryByText(/Conjured cards/)).not.toBeInTheDocument();
  });
});

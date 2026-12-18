import React from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import { DEFAULT_CUBE_DISPLAY_OPTIONS } from '@utils/datatypes/Cube';

import CubeHero from 'components/cube/CubeHero';
import { CSRFContext } from 'contexts/CSRFContext';
import CubeContext from 'contexts/CubeContext';
import { DisplayContextProvider } from 'contexts/DisplayContext';
import FilterContext from 'contexts/FilterContext';
import UserContext from 'contexts/UserContext';

import { createCube, createUser } from '../../../server/test/test-utils/data';

jest.mock('components/Markdown', () => ({
  __esModule: true,
  SafeMarkdown: () => <div />,
  default: () => <div />,
}));
jest.mock('components/modals/PrintAndPlayExportModal', () => ({ __esModule: true, default: () => <div /> }));
jest.mock('components/modals/ArenaExportModal', () => ({ __esModule: true, default: () => <div /> }));

const owner = createUser({ id: 'owner-1' });
const viewer = createUser({ id: 'viewer-1' });

const renderHero = (csrfFetch: jest.Mock, likeCount: number, likedByCurrentUser: boolean) => {
  const cube = createCube({ id: 'cube-1', owner, likeCount, likedByCurrentUser } as any);
  return render(
    <CSRFContext.Provider value={{ csrfToken: 't', csrfFetch, callApi: jest.fn() } as any}>
      <UserContext.Provider value={viewer as any}>
        <DisplayContextProvider cubeID={cube.id} savedDisplayOptions={DEFAULT_CUBE_DISPLAY_OPTIONS}>
          <FilterContext.Provider value={{ filterInput: '', cardFilter: { filter: null } } as any}>
            <CubeContext.Provider value={{ cube, unfilteredChangedCards: { mainboard: [] } } as any}>
              {/* With nothing in localStorage, `minified` renders the full banner, which holds the count. */}
              <CubeHero cube={cube} minified />
            </CubeContext.Provider>
          </FilterContext.Provider>
        </DisplayContextProvider>
      </UserContext.Provider>
    </CSRFContext.Provider>,
  );
};

const clickToggle = async (name: 'Like cube' | 'Unlike cube') => {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name })[0]!);
  });
};

describe('CubeHero like count', () => {
  it('goes up when the viewer likes the cube and back down when they unlike it', async () => {
    const csrfFetch = jest.fn().mockResolvedValue({ ok: true });
    renderHero(csrfFetch, 0, false);

    expect(screen.getByText('0 likes')).toBeInTheDocument();

    await clickToggle('Like cube');
    expect(csrfFetch).toHaveBeenCalledWith('/cube/follow/cube-1', expect.anything());
    expect(screen.getByText('1 like')).toBeInTheDocument();

    await clickToggle('Unlike cube');
    expect(csrfFetch).toHaveBeenCalledWith('/cube/unfollow/cube-1', expect.anything());
    expect(screen.getByText('0 likes')).toBeInTheDocument();
  });

  it('counts down from a server count that already includes the viewer', async () => {
    const csrfFetch = jest.fn().mockResolvedValue({ ok: true });
    renderHero(csrfFetch, 5, true);

    expect(screen.getByText('5 likes')).toBeInTheDocument();

    await clickToggle('Unlike cube');
    expect(screen.getByText('4 likes')).toBeInTheDocument();
  });

  it('puts the count back when the like request fails', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const csrfFetch = jest.fn().mockResolvedValue({ ok: false });
    renderHero(csrfFetch, 2, false);

    await clickToggle('Like cube');

    expect(screen.getByText('2 likes')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Like cube' }).length).toBeGreaterThan(0);
    errorSpy.mockRestore();
  });
});

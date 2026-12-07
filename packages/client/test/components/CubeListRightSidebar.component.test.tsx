import React from 'react';

import { render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import { UserRoles } from '@utils/datatypes/User';

import { SidebarPanel } from 'components/cube/CubeListRightSidebar';
import UserContext from 'contexts/UserContext';

// The sidebars' real contents pull in ESM-only dependencies and aren't under test here.
jest.mock('components/cube/CubeListEditSidebar', () => ({ __esModule: true, default: () => null }));
jest.mock('components/cube/CubeListSortSidebar', () => ({ __esModule: true, default: () => null }));

// jsdom has no ResizeObserver; the panel's scroll-shadow container constructs one on mount.
beforeAll(() => {
  (global as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const renderPanel = ({ roles }: { roles: UserRoles[] }) =>
  render(
    <UserContext.Provider value={{ id: 'user', roles } as any}>
      <SidebarPanel title="Display" onClose={jest.fn()} actions={null}>
        <p>content</p>
      </SidebarPanel>
    </UserContext.Provider>,
  );

describe('SidebarPanel', () => {
  it('reserves room below the controls for fixed bottom ads', () => {
    renderPanel({ roles: [] });

    expect(screen.getByText('content').parentElement).toHaveClass('pb-[100px]', 'lg:pb-[200px]');
  });

  it('reserves no room for ad-free users', () => {
    renderPanel({ roles: [UserRoles.PATRON] });

    expect(screen.getByText('content').parentElement).not.toHaveClass('pb-[100px]');
  });
});

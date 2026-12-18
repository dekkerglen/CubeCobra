import React from 'react';

import { render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import Cube from '@utils/datatypes/Cube';
import { UserRoles } from '@utils/datatypes/User';

import CubeBottomNav from 'components/cube/CubeBottomNav';
import UserContext from 'contexts/UserContext';
import { AD_ANCHOR_CLEARANCE } from 'utils/adAnchorSpace';

// jsdom has no ResizeObserver; the bar observes itself to publish its height.
beforeAll(() => {
  (global as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const cube = { id: 'cube-id', shortId: 'short' } as Cube;

const renderNav = ({ roles }: { roles: UserRoles[] }) =>
  render(
    <UserContext.Provider value={{ id: 'user', roles } as any}>
      <CubeBottomNav cube={cube} activeLink="list" />
    </UserContext.Provider>,
  );

describe('CubeBottomNav', () => {
  it('pads past the anchor ad by its measured height, for users who see ads', () => {
    renderNav({ roles: [] });

    // The handheld anchor is 63px, taller than its 320x50 ad, so a flat 50px left the labels under it.
    expect(screen.getByRole('navigation').style.paddingBottom).toBe(AD_ANCHOR_CLEARANCE);
    expect(screen.getByText('Remove ads for $1/month on Patreon')).toBeInTheDocument();
  });

  it('reserves no room for ad-free users', () => {
    renderNav({ roles: [UserRoles.PATRON] });

    expect(screen.getByRole('navigation').style.paddingBottom).toBe('0px');
    expect(screen.queryByText('Remove ads for $1/month on Patreon')).not.toBeInTheDocument();
  });
});

import React, { useContext } from 'react';

import { isAdFree } from '@utils/adsUtil';

import UserContext from '../contexts/UserContext';
import Advertisment from './Advertisment';

// Tailwind's 2xl. Below it a 300-wide rail crowds the content, so the rail keeps to 160x600.
const WIDE_RAIL_QUERY = '(min-width: 1536px)';

interface SideBannerProps {
  placementId: string;
}

const SideBanner: React.FC<SideBannerProps> = ({ placementId }) => {
  const user = useContext(UserContext);

  if (isAdFree(user?.roles)) return null;
  // Read once: the sizes only reach the ad network when the slot mounts, and nothing about them
  // is rendered, so the server and client markup still match.
  const wide = typeof window !== 'undefined' && !!window.matchMedia?.(WIDE_RAIL_QUERY).matches;
  return (
    <Advertisment placementId={placementId} size={wide ? 'wideSide' : 'side'} media="desktop" format="sticky-stack" />
  );
};

export default SideBanner;

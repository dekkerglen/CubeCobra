import React, { useContext } from 'react';

import { isAdFree } from '@utils/adsUtil';

import UserContext from '../contexts/UserContext';
import Advertisment from './Advertisment';

interface DesktopAnchorProps {
  placementId: string;
}

// A 728x90 footer pinned to the bottom of the screen; the desktop counterpart of MobileBanner.
const DesktopAnchor: React.FC<DesktopAnchorProps> = ({ placementId }) => {
  const user = useContext(UserContext);

  if (isAdFree(user?.roles)) return <></>;
  return <Advertisment placementId={placementId} size="leaderboard" media="desktop" format="anchor" />;
};

export default DesktopAnchor;

import React, { useContext } from 'react';

import { isAdFree } from '@utils/adsUtil';

import UserContext from '../contexts/UserContext';
import Advertisment from './Advertisment';
import { Flexbox } from './base/Layout';
import ResponsiveDiv from './base/ResponsiveDiv';

interface MobileRectangleProps {
  placementId: string;
  className?: string;
}

// An in-content 300x250 for phones, where the only other unit is the bottom anchor.
const MobileRectangle: React.FC<MobileRectangleProps> = ({ placementId, className }) => {
  const user = useContext(UserContext);

  if (isAdFree(user?.roles)) return null;
  return (
    <ResponsiveDiv baseVisible md className={className}>
      <Flexbox direction="row" justify="center">
        <Advertisment placementId={placementId} size="rectangle" media="mobile" />
      </Flexbox>
    </ResponsiveDiv>
  );
};

export default MobileRectangle;

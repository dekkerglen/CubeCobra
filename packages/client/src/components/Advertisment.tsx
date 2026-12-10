import React, { useContext } from 'react';

import AdsContext from '../contexts/AdsContext';
import useMount from '../hooks/UseMount';
import { watchAdAnchor } from '../utils/adAnchorSpace';

interface MediaTypes {
  desktop: string;
  mobile: string;
  tablet: string;
  handheld: string;
}

interface SizeTypes {
  banner: [number, number][];
  side: [number, number][];
  wideSide: [number, number][];
  mobile: [number, number][];
  leaderboard: [number, number][];
  rectangle: [number, number][];
  video: [number, number][];
}

export interface AdvertismentProps {
  placementId: string;
  refreshLimit?: number;
  refreshTime?: number;
  position?: string;
  wording?: string;
  enabled?: boolean;
  media: keyof MediaTypes;
  size: keyof SizeTypes;
  format?: 'display' | 'sticky-stack' | 'rail' | 'anchor' | 'floating';
  stickyStackLimit?: number;
  stickyStackSpace?: number;
  stickyStackOffset?: number;
  rail?: string;
  railOffsetTop?: number;
  railOffsetBottom?: number;
  railCollisionWhitelist?: string[];
  anchorClose?: boolean;
}

// Desktop starts at Tailwind's lg (1024px), where the ResponsiveDiv wrappers show the desktop
// slots, so no width falls between the desktop units and the handheld anchor.
const mediaTypes: MediaTypes = {
  desktop: '(min-width: 1024px)',
  mobile: '(min-width: 320px) and (max-width: 767px)',
  tablet: '(min-width: 768px) and (max-width: 1023px)',
  handheld: '(min-width: 320px) and (max-width: 1023px)',
};

const sizeTypes: SizeTypes = {
  banner: [
    [970, 250],
    [970, 90],
    [728, 90],
  ],
  side: [[160, 600]],
  wideSide: [
    [300, 600],
    [160, 600],
    [300, 250],
  ],
  mobile: [
    [320, 50],
    [300, 50],
  ],
  leaderboard: [[728, 90]],
  rectangle: [[300, 250]],
  video: [[300, 250]],
};

const Advertisment: React.FC<AdvertismentProps> = ({
  placementId,
  // Refreshes only run while the slot is in view, so the cap only bites on long visits like drafts.
  // Not 0: NitroPay's docs don't say what 0 means. 240 is two hours at the 30 second refresh time.
  refreshLimit = 240,
  refreshTime = 30,
  position = 'fixed-bottom-left',
  wording = 'Report Ad',
  enabled = true,
  media,
  size,
  format = 'display',
  stickyStackLimit = 1,
  stickyStackSpace = 2.5,
  stickyStackOffset = 25,
  rail = 'left',
  railOffsetTop = 200,
  railOffsetBottom = 0,
  railCollisionWhitelist = ['*'],
  anchorClose = true,
}) => {
  const adsEnabled = useContext(AdsContext);

  useMount(() => {
    if (window.nitroAds) {
      if (format === 'sticky-stack') {
        window.nitroAds.createAd(placementId, {
          format,
          demo: !adsEnabled,
          refreshLimit,
          refreshTime,
          mediaQuery: mediaTypes[media],
          sizes: sizeTypes[size],
          report: {
            enabled,
            wording,
            position,
          },
          stickyStackLimit,
          stickyStackSpace,
          stickyStackOffset,
        });
      } else if (format === 'rail') {
        window.nitroAds.createAd(placementId, {
          format,
          rail,
          railOffsetTop,
          railOffsetBottom,
          railCollisionWhitelist,
          demo: !adsEnabled,
          refreshLimit,
          refreshTime,
          mediaQuery: mediaTypes[media],
          sizes: sizeTypes[size],
          report: {
            enabled,
            wording,
            position,
          },
        });
      } else if (format === 'anchor') {
        window.nitroAds.createAd(placementId, {
          format,
          demo: !adsEnabled,
          refreshLimit,
          refreshTime,
          mediaQuery: mediaTypes[media],
          sizes: sizeTypes[size],
          report: {
            enabled,
            wording,
            position,
          },
          anchorClose,
          // NitroPay's lazy loading (on in its site settings) judged the slot by where it sits in
          // the page, after the footer, and deferred the anchor as out of view. Pinned to the
          // screen, an anchor is always in view.
          renderVisibleOnly: false,
        });
        watchAdAnchor(placementId);
      } else if (format === 'floating') {
        window.nitroAds.createAd(placementId, {
          format,
          demo: !adsEnabled,
          refreshLimit,
          refreshTime,
          mediaQuery: mediaTypes[media],
          report: {
            enabled,
            wording,
            position,
          },
        });
      } else {
        // format === display
        window.nitroAds.createAd(placementId, {
          format: 'display',
          demo: !adsEnabled,
          refreshLimit,
          refreshTime,
          mediaQuery: mediaTypes[media],
          sizes: sizeTypes[size],
          report: {
            enabled,
            wording,
            position,
          },
        });
      }
    }
  });

  if (format === 'floating') {
    return '';
  }

  return <div className="advertisement-div mb-8" id={placementId} />;
};

export default Advertisment;

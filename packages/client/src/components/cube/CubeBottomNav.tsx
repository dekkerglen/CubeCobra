import React, { useContext, useLayoutEffect, useRef } from 'react';

import { BookIcon, GearIcon, GraphIcon, ListUnorderedIcon, PlayIcon, TrophyIcon } from '@primer/octicons-react';
import { isAdFree } from '@utils/adsUtil';
import Cube from '@utils/datatypes/Cube';
import { getCubeId } from '@utils/Util';
import classNames from 'classnames';

import Link from '../base/Link';
import CubeContext from '../../contexts/CubeContext';
import UserContext from '../../contexts/UserContext';
import { AD_ANCHOR_CLEARANCE } from '../../utils/adAnchorSpace';

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<any>;
}

interface CubeBottomNavProps {
  cube: Cube;
  activeLink: string;
}

const CubeBottomNav: React.FC<CubeBottomNavProps> = ({ cube, activeLink }) => {
  const user = useContext(UserContext);
  const { canEdit } = useContext(CubeContext);
  const navRef = useRef<HTMLElement>(null);

  // Publish the bar's height (zero where it's hidden) so views that fill the
  // screen, like the draft table, can stop above it.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--bottom-nav-height', `${nav.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    // The border box, as the bar also grows by its padding when the anchor ad under it does.
    observer.observe(nav, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style.removeProperty('--bottom-nav-height');
    };
  }, []);

  const navItems: NavItem[] = [
    {
      key: 'list',
      label: 'List',
      href: `/cube/list/${encodeURIComponent(getCubeId(cube))}`,
      icon: ListUnorderedIcon,
    },
    {
      key: 'about',
      label: 'About',
      href: `/cube/about/${encodeURIComponent(getCubeId(cube))}`,
      icon: BookIcon,
    },
    {
      key: 'playtest',
      label: 'Playtest',
      href: `/cube/playtest/${encodeURIComponent(getCubeId(cube))}`,
      icon: PlayIcon,
    },
    {
      key: 'records',
      label: 'Records',
      href: `/cube/records/${encodeURIComponent(getCubeId(cube))}`,
      icon: TrophyIcon,
    },
    {
      key: 'analysis',
      label: 'Analysis',
      href: `/cube/analysis/${encodeURIComponent(getCubeId(cube))}`,
      icon: GraphIcon,
    },
  ];

  // Add Settings for cube owners and collaborators
  if (canEdit) {
    navItems.push({
      key: 'settings',
      label: 'Settings',
      href: `/cube/settings/${encodeURIComponent(getCubeId(cube))}`,
      icon: GearIcon,
    });
  }

  // Check if activeLink matches any parent category
  const isActiveCategory = (key: string) => {
    if (key === 'about') {
      return ['about', 'primer', 'blog', 'changelog'].includes(activeLink);
    }
    if (key === 'playtest') {
      return ['playtest', 'sample-pack', 'practice-draft', 'decks', 'draft-simulator'].includes(activeLink);
    }
    if (key === 'records') {
      return ['records', 'draft-reports', 'trophy-archive', 'winrate-analytics'].includes(activeLink);
    }
    if (key === 'analysis') {
      return [
        'analysis',
        'at-a-glance',
        'averages',
        'table',
        'asfans',
        'chart',
        'recommender',
        'playtest-data',
        'tokens',
        'keywords',
        'combos',
        'archetypes',
        'prices',
      ].includes(activeLink);
    }
    if (key === 'settings') {
      return [
        'settings',
        'overview',
        'options',
        'collaborators',
        'boards-and-views',
        'custom-sorts',
        'draft-formats',
        'restore',
      ].includes(activeLink);
    }
    return activeLink === key;
  };

  // Check if user is a patron to determine if ads will be shown
  const shouldShowAds = !isAdFree(user?.roles);

  return (
    <>
      {/* Bottom Navigation Bar */}
      <nav
        ref={navRef}
        className={classNames(
          'sm:hidden',
          'fixed bottom-0 left-0 right-0 z-30',
          'bg-bg border-t border-border',
          'flex justify-around items-center',
          'shadow-[0_-2px_10px_rgba(0,0,0,0.1)]',
        )}
        // The anchor ad is pinned over the bottom of the screen, above this bar, so the bar pads up past it.
        style={{
          paddingBottom: shouldShowAds ? AD_ANCHOR_CLEARANCE : '0',
        }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = isActiveCategory(item.key);

          return (
            <a
              key={item.key}
              href={item.href}
              className={classNames(
                'flex flex-col items-center justify-center',
                'py-2 px-2 flex-1',
                'transition-all duration-200',
                'relative',
                {
                  'text-green-500': isActive,
                  'text-text-secondary hover:text-text': !isActive,
                },
              )}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              {isActive && <div className="absolute top-0 left-0 right-0 h-0.5 bg-green-500" />}
              <Icon size={22} />
              <span
                className={classNames('text-xs mt-1', {
                  'font-semibold': isActive,
                  'font-normal': !isActive,
                })}
              >
                {item.label}
              </span>
            </a>
          );
        })}
        {shouldShowAds && (
          <div className="absolute bottom-0 left-0 right-0 h-[50px] flex items-center justify-center text-xs">
            <Link href="https://www.patreon.com/cubecobra" target="_blank" rel="noopener noreferrer">
              Remove ads for $1/month on Patreon
            </Link>
          </div>
        )}
      </nav>
    </>
  );
};

export default CubeBottomNav;

import React, { ReactNode, useContext, useMemo } from 'react';

import Card, { BoardType } from '@utils/datatypes/Card';
import Cube, { getCubeDisplayOptions, getViewDefinitions, viewNameToSlug } from '@utils/datatypes/Cube';
import { bannerThemeClass } from '@utils/bannerTheme';
import classNames from 'classnames';

import Banner from '../components/Banner';
import ResponsiveDiv from '../components/base/ResponsiveDiv';
import CubeBottomNav from '../components/cube/CubeBottomNav';
import CubeHero from '../components/cube/CubeHero';
import CubeSidebar from '../components/cube/CubeSidebar';
import MobileSubNav from '../components/cube/MobileSubNav';
import ErrorBoundary from '../components/ErrorBoundary';
import MobileRectangle from '../components/MobileRectangle';
import SideBanner from '../components/SideBanner';
import { ChangesContextProvider } from '../contexts/ChangesContext';
import CubeContext, { CubeContextProvider } from '../contexts/CubeContext';
import { DisplayContextProvider } from '../contexts/DisplayContext';
import { FilterContextProvider } from '../contexts/FilterContext';
import TagColorContext from '../contexts/TagColorContext';

interface CubeLayoutInnerProps {
  children: ReactNode;
}

const CubeLayoutInner: React.FC<CubeLayoutInnerProps> = ({ children }) => {
  const { tagColors } = useContext(CubeContext)!;

  return (
    <TagColorContext.Provider value={tagColors}>
      <ErrorBoundary>{children}</ErrorBoundary>
    </TagColorContext.Provider>
  );
};

interface CubeLayoutProps {
  cube: Cube;
  cards?: Record<BoardType, Card[]>;
  activeLink: string;
  children?: React.ReactNode;
  loadVersionDict?: boolean;
  useChangedCards?: boolean;
  controls?: React.ReactNode;
  rightSidebar?: React.ReactNode;
  // The page is a full-screen view that already stops above the phone's bottom
  // nav (the draft table), so it skips the space otherwise kept clear for it.
  fullScreen?: boolean;
  // Forwarded to the hoisted DisplayContextProvider. Pages that used to wrap
  // their own provider (e.g. CubeListPage) pass these through here instead.
  defaultEditSidebarOpen?: boolean;
}

const CubeLayout: React.FC<CubeLayoutProps> = ({
  cube,
  cards = { mainboard: [], maybeboard: [] },
  activeLink,
  children,
  loadVersionDict = false,
  useChangedCards = false,
  controls,
  rightSidebar,
  fullScreen = false,
  defaultEditSidebarOpen,
}) => {
  // Only show full hero on list, primer, blog, and changelog pages
  const showFullHero = ['list', 'primer', 'blog', 'changelog'].includes(activeLink);

  const viewSlugs = useMemo(
    // The `view` param is shared across cube sections: the list page uses it to pick a
    // cube view, while About/Analysis/Playtest/Settings use it for their own section
    // (?view=averages, ?view=blog). Only claim it — and only police unknown values — on
    // the list page, so the other sections' params survive untouched.
    () => (activeLink === 'list' ? getViewDefinitions(cube).map((view) => viewNameToSlug(view.name)) : undefined),
    [cube, activeLink],
  );

  const bannerTheme = useMemo(() => bannerThemeClass(cube.bannerTheme), [cube.bannerTheme]);

  const displayViewDefaults = useMemo(
    () =>
      activeLink === 'list'
        ? Object.fromEntries(
            getViewDefinitions(cube).map((view) => [viewNameToSlug(view.name), view.displayView || 'table']),
          )
        : undefined,
    [cube, activeLink],
  );

  return (
    <DisplayContextProvider
      cubeID={cube.id}
      viewSlugs={viewSlugs}
      displayViewDefaults={displayViewDefaults}
      defaultEditSidebarOpen={defaultEditSidebarOpen}
      savedDisplayOptions={getCubeDisplayOptions(cube)}
    >
      <FilterContextProvider>
        <ChangesContextProvider cube={cube} cards={cards as any}>
          <CubeContextProvider
            initialCube={cube}
            cards={cards as any}
            loadVersionDict={loadVersionDict}
            useChangedCards={useChangedCards}
          >
            <div className={classNames('flex flex-grow', { 'pb-20 sm:pb-0': !fullScreen })}>
              <CubeSidebar cube={cube} activeLink={activeLink} controls={controls} />
              {/* The theme class sits here, on the common ancestor of the hero and the mobile
                  sub-nav, so both pick up the theme's custom properties through the cascade. */}
              <div className={classNames('flex-1 flex flex-col min-w-0', bannerTheme)}>
                <CubeHero cube={cube} minified={!showFullHero} activeLink={activeLink} />
                <MobileSubNav cube={cube} activeLink={activeLink} />
                {/* The rail starts under the hero, beside the page content. */}
                <div className="flex flex-grow">
                  <div className="flex-1 min-w-0">
                    <Banner />
                    {/* Above the draft it only pushes the pack down. */}
                    {!fullScreen && <MobileRectangle placementId="cube-mobile-rect" className="pt-2 px-2" />}
                    <div className="px-2">
                      <CubeLayoutInner>{children}</CubeLayoutInner>
                    </div>
                  </div>
                  <ResponsiveDiv xxl className="px-2 py-2 min-w-fit">
                    <SideBanner placementId="cube-right-rail" />
                  </ResponsiveDiv>
                </div>
              </div>
              {rightSidebar}
            </div>
            <CubeBottomNav cube={cube} activeLink={activeLink} />
          </CubeContextProvider>
        </ChangesContextProvider>
      </FilterContextProvider>
    </DisplayContextProvider>
  );
};

export default CubeLayout;

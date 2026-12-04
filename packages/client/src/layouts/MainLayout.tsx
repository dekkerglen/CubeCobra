import React, { useContext, useMemo } from 'react';

import { isAdFree } from '@utils/adsUtil';
import classNames from 'classnames';

import Container from 'components/base/Container';
import DesktopAnchor from 'components/DesktopAnchor';
import { Flexbox } from 'components/base/Layout';
import ResponsiveDiv from 'components/base/ResponsiveDiv';
import ErrorBoundary from 'components/ErrorBoundary';
import MobileBanner from 'components/MobileBanner';
import ConsentToHashedEmailsModal from 'components/modals/ConsentToHashedEmailsModal';
import Navbar from 'components/nav/Navbar';
import SideBanner from 'components/SideBanner';
import VideoBanner from 'components/VideoBanner';
import UserContext from 'contexts/UserContext';
import Footer from 'layouts/Footer';

interface MainLayoutProps {
  children: React.ReactNode;
  useContainer?: boolean;
  transparentNav?: boolean;
  noAds?: boolean;
}

const MainLayout: React.FC<MainLayoutProps> = ({
  children,
  useContainer = true,
  transparentNav = false,
  noAds = false,
}) => {
  const user = useContext(UserContext);

  const requestConsentForHashEmails = useMemo(() => {
    if (!user) return false;

    // consentToHashedEmail is an optional boolean prop
    // if it hasn't been set, we will ask for consent
    if (!Object.prototype.hasOwnProperty.call(user, 'consentToHashedEmail')) {
      // only ask for consent if the user has ads enabled
      return !isAdFree(user.roles);
    } else if (user.consentToHashedEmail === true) {
      // main.pug's stub queues the token until the SDK loads; without ads there is no stub.
      if (window.nitroAds) {
        window.nitroAds.addUserToken(user.email_token, 'SHA-256');
      }
    }
    return false;
  }, [user]);

  return (
    <Flexbox className="min-h-screen text-text relative" direction="col">
      {transparentNav ? (
        <div className="absolute top-0 left-0 right-0 z-20">
          <Navbar transparent />
        </div>
      ) : (
        <Navbar />
      )}
      <div className={classNames('bg-bg flex-grow', { 'flex flex-col': !useContainer })}>
        {useContainer ? (
          <Container xxxl>
            <Flexbox className="flex-grow max-w-full" direction="row" gap="4">
              {!noAds && (
                <ResponsiveDiv xxl className="pl-2 py-2 min-w-fit">
                  <SideBanner placementId="left-rail" />
                </ResponsiveDiv>
              )}
              <div className="flex-grow px-2 max-w-full">
                <ErrorBoundary>{children}</ErrorBoundary>
                <ConsentToHashedEmailsModal isOpen={requestConsentForHashEmails} />
              </div>
              {!noAds && (
                <ResponsiveDiv lg className="pr-2 py-2 min-w-fit">
                  <SideBanner placementId="right-rail" />
                </ResponsiveDiv>
              )}
              {!noAds && (
                <ResponsiveDiv md>
                  <VideoBanner placementId="video" />
                </ResponsiveDiv>
              )}
            </Flexbox>
          </Container>
        ) : (
          <>
            <ErrorBoundary>{children}</ErrorBoundary>
            {!noAds && (
              <ResponsiveDiv md>
                <VideoBanner placementId="video" />
              </ResponsiveDiv>
            )}
          </>
        )}
      </div>
      <Footer />
      {!noAds && (
        <ResponsiveDiv baseVisible lg>
          <MobileBanner placementId="mobile-banner" />
        </ResponsiveDiv>
      )}
      {!noAds && (
        <ResponsiveDiv lg>
          <DesktopAnchor placementId="desktop-anchor" />
        </ResponsiveDiv>
      )}
    </Flexbox>
  );
};

MainLayout.displayName = 'MainLayout';

export default MainLayout;

import React, { ComponentType, ReactElement } from 'react';

import { isAdFree } from '@utils/adsUtil';

import { createRoot } from 'react-dom/client';

// Global stylesheets. Imported here (RenderToRoot is on every page's entry graph) so Vite
// bundles, hashes, and lists them in its manifest — the server reads that to emit the <link>
// tags. Order matters for the cascade: the Tailwind stylesheet is imported last so its
// utilities win over the legacy plain-CSS files.
import '../css/autocomplete.css';
import '../css/editcube.css';
import '../css/tags.css';
import '../css/stylesheet.css';

import AdsContext from '../contexts/AdsContext';
import { AutocardContextProvider } from '../contexts/AutocardContext';
import BaseUrlContext, { BaseUrlContextValue } from '../contexts/BaseUrlContext';
import CaptchaContext from '../contexts/CaptchaContext';
import { CSRFContextProvider } from '../contexts/CSRFContext';
import UserContext, { UserContextValue } from '../contexts/UserContext';
import { initAdTelemetry } from '../utils/adTelemetry';
import { initErrorReporting } from '../utils/errorReporting';
import ErrorBoundary from './ErrorBoundary';

declare global {
  interface Window {
    reactProps: any;
  }
}

export interface UniversalReactProps {
  nitroPayEnabled: boolean;
  pageName: string;
  baseUrl: BaseUrlContextValue;
  cdnBaseUrl: string;
  user: UserContextValue;
  theme: string;
  captchaSiteKey: string;
  csrfToken: string;
}

// Returns its input to enable our usual pattern of export default RenderToRoot(XPage).
const RenderToRoot = <P,>(Element: ComponentType<P>): ComponentType<P> => {
  const reactProps: P & UniversalReactProps = typeof window !== 'undefined' ? window.reactProps : {};
  const element: ReactElement = (
    <ErrorBoundary className="mt-3">
      <CSRFContextProvider csrfToken={reactProps.csrfToken}>
        <CaptchaContext.Provider value={reactProps.captchaSiteKey}>
          <AutocardContextProvider>
            <AdsContext.Provider value={reactProps.nitroPayEnabled}>
              <BaseUrlContext.Provider value={reactProps.baseUrl}>
                <UserContext.Provider value={reactProps.user || null}>
                  <Element {...reactProps} />
                </UserContext.Provider>
              </BaseUrlContext.Provider>
            </AdsContext.Provider>
          </AutocardContextProvider>
        </CaptchaContext.Provider>
      </CSRFContextProvider>
    </ErrorBoundary>
  );

  if (typeof document !== 'undefined') {
    // Install global error handlers (window.onerror / unhandledrejection) before we
    // render so we capture failures during the initial mount too.
    initErrorReporting();
    if (reactProps.nitroPayEnabled && !isAdFree(reactProps.user?.roles)) {
      initAdTelemetry(reactProps.pageName);
    }

    // Mount once per page. In dev, Fast Refresh appends a self-import stamped with the module's
    // last hot-update time (`Page.tsx?t=...`), which the browser treats as a different module from
    // the unstamped entry <script>, so the page module (and this call) can run twice. A second
    // createRoot on the same container would remount the whole page; later hot updates are
    // applied by Fast Refresh instead.
    const wrapper = document.getElementById('react-root');
    if (wrapper && !wrapper.dataset.reactMounted) {
      wrapper.dataset.reactMounted = 'true';
      const root = createRoot(wrapper); // createRoot(wrapper!) if you use TypeScript
      root.render(element);
    }
  }

  return Element;
};

export default RenderToRoot;

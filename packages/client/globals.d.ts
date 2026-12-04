/// <reference types="react" />
/// <reference types="react-dom" />

export {};

declare global {
  interface Window {
    nitroAds: {
      createAd(id: string, options: NitroAdOptions): NitroAd | Promise<NitroAd> | Promise<NitroAd[]> | null;
      addUserToken(token: string, type: 'PLAIN' | 'SHA-256'): void;
      // Set by the SDK once it has decided whether the visitor blocks ads.
      adBlock?: boolean;
    };
    // The ad network's page-level events (nitroAds.loaded, nitroAds.adBlock, np.detect), buffered
    // by main.pug from before the page's bundle loads. Read by utils/adTelemetry.
    adSignals?: { type: string; detail?: { geo?: string; blocking?: boolean } }[];
    // Injected by the GA4 gtag.js snippet in main.pug. Absent in dev, on beta,
    // and when blocked by a privacy extension — callers must treat it as optional.
    gtag?: (command: 'event', eventName: string, params?: Record<string, unknown>) => void;
  }
}

interface NitroAd extends object {}

interface NitroAdOptions {
  acceptable?: boolean;
  anchor?: AnchorPositionOptions;
  anchorBgColor?: string;
  anchorClose?: boolean;
  anchorPersistClose?: boolean;
  className?: string;
  contentRating?: string;
  delayLoading?: boolean;
  demo?: boolean;
  floating?: FloatingOptions;
  format: FormatOptions;
  frequencyCap?: number;
  geoAllow?: string[];
  geoDeny?: string[];
  group?: string;
  interstitial?: InterstitialOptions;
  keywords?: string;
  mediaQuery?: string;
  outstream?: OutstreamOptions;
  pageInterval?: number;
  rail?: string;
  railCollisionWhitelist?: string[];
  railDistance?: number;
  railOffsetBottom?: number;
  railOffsetTop?: number;
  railSpacing?: number;
  railStack?: boolean;
  refreshDisabled?: string[];
  refreshLimit?: number;
  refreshTime?: number;
  refreshVisibleOnly?: boolean;
  renderVisibleOnly?: boolean;
  report?: ReportOptions;
  rewarded?: RewardedOptions;
  sizes?: [number, number][];
  skipBidders?: string[];
  stickyStackLimit?: number;
  stickyStackOffset?: number;
  stickyStackResizable?: boolean;
  stickyStackSpace?: number;
  targeting?: PlacementTargeting;
  title?: string;
  video?: VideoOptions;
  visibleMargin?: number;
}

interface AnchorPositionOptions extends object {}

interface FloatingOptions extends object {}

interface FormatOptions extends object {}

interface InterstitialOptions {
  triggers?: {
    unhideWindow?: boolean;
  };
}

interface OutstreamOptions extends object {}

interface ReportOptions extends object {}

interface RewardedOptions extends object {}

interface PlacementTargeting {
  [key: string]: string | number | (string | number)[];
}

interface VideoOptions extends object {}

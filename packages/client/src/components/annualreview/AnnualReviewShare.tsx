import React, { useCallback, useEffect, useState } from 'react';

import type { AnnualReviewPageData } from '@utils/datatypes/AnnualReview';

import Button from 'components/base/Button';
import Spinner from 'components/base/Spinner';

import { availableImages, renderAnnualReviewImage, type AnnualReviewImageKind } from './annualReviewImages';

type CopyState = 'idle' | 'copied' | 'downloaded' | 'failed';

const IMAGE_ALT: Record<AnnualReviewImageKind, string> = {
  summary: 'Year summary',
  activity: 'Cube edits',
  cards: 'Top cards',
  habits: 'Drafting habits',
  colors: 'Draft colors',
  cube: 'Most drafted cube',
};

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

const ShareImage: React.FC<{ kind: AnnualReviewImageKind; data: AnnualReviewPageData; username: string }> = ({
  kind,
  data,
  username,
}) => {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const filename = `cubecobra-year-in-cube-${data.review.year}-${kind}.png`;

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    renderAnnualReviewImage(kind, data, username)
      .then((rendered) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(rendered);
        setBlob(rendered);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [kind, data, username]);

  const flash = (state: CopyState) => {
    setCopyState(state);
    setTimeout(() => setCopyState('idle'), 2000);
  };

  // Image clipboards are flaky across browsers (no ClipboardItem, focus requirements,
  // permission prompts) — fall back to downloading the PNG.
  const copy = useCallback(async () => {
    if (!blob) return;
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('image clipboard unsupported');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flash('copied');
    } catch {
      try {
        downloadBlob(blob, filename);
        flash('downloaded');
      } catch {
        flash('failed');
      }
    }
  }, [blob, filename]);

  if (failed) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-md border border-border bg-bg-secondary">
        {url ? (
          <img src={url} alt={IMAGE_ALT[kind]} className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Spinner lg />
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button color="primary" onClick={copy} disabled={!blob} className="text-sm">
          <span aria-live="polite">
            {copyState === 'copied'
              ? 'Copied!'
              : copyState === 'downloaded'
                ? 'Downloaded!'
                : copyState === 'failed'
                  ? "Couldn't copy"
                  : 'Copy image'}
          </span>
        </Button>
        <Button
          color="secondary"
          onClick={() => blob && downloadBlob(blob, filename)}
          disabled={!blob}
          className="text-sm"
        >
          Download
        </Button>
      </div>
    </div>
  );
};

const AnnualReviewShare: React.FC<{ data: AnnualReviewPageData; username: string }> = ({ data, username }) => {
  const kinds = availableImages(data);
  return (
    <div className="grid w-full grid-cols-1 gap-4 text-left sm:grid-cols-2 lg:grid-cols-3">
      {kinds.map((kind) => (
        <ShareImage key={kind} kind={kind} data={data} username={username} />
      ))}
    </div>
  );
};

export default AnnualReviewShare;

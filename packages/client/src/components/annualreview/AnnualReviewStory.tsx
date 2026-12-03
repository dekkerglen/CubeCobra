import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { ChevronLeftIcon, ChevronRightIcon } from '@primer/octicons-react';
import type { AnnualReviewPageData } from '@utils/datatypes/AnnualReview';
import classNames from 'classnames';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';

import Button from 'components/base/Button';
import UserContext from 'contexts/UserContext';

import { buildSlides } from './annualReviewSlides';

const SWIPE_DISTANCE = 50;

const slideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 40 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction * -40 }),
};

const AnnualReviewStory: React.FC<{ data: AnnualReviewPageData; username: string }> = ({ data, username }) => {
  const user = useContext(UserContext);
  const slides = useMemo(() => buildSlides(data, username), [data, username]);
  const [[index, direction], setPosition] = useState<[number, number]>([0, 1]);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const goTo = useCallback(
    (target: number) => {
      const next = Math.max(0, Math.min(slides.length - 1, target));
      setPosition(([current]) => (next === current ? [current, 1] : [next, next > current ? 1 : -1]));
    },
    [slides.length],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowRight') goTo(index + 1);
      if (event.key === 'ArrowLeft') goTo(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, index]);

  const onTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current;
    const touch = event.changedTouches[0];
    touchStart.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
      goTo(index + (dx < 0 ? 1 : -1));
    }
  };

  const isLast = index === slides.length - 1;

  return (
    <MotionConfig reducedMotion={user?.disableAnimations ? 'always' : 'user'}>
      <div
        className="flex h-[calc(100svh-11rem)] min-h-[520px] flex-col overflow-hidden rounded-lg border border-border bg-bg-accent shadow md:h-[680px]"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="flex gap-1 px-4 pt-4" role="tablist">
          {slides.map((slide, slideIndex) => (
            <button
              key={slide.key}
              type="button"
              role="tab"
              aria-selected={slideIndex === index}
              aria-label={`Slide ${slideIndex + 1}`}
              className="group flex-1 py-1.5"
              onClick={() => goTo(slideIndex)}
            >
              <span className="block h-1 overflow-hidden rounded-full bg-border">
                <span
                  className={classNames(
                    'block h-full rounded-full bg-button-primary transition-[width] duration-300 ease-out',
                    slideIndex <= index ? 'w-full' : 'w-0',
                  )}
                />
              </span>
            </button>
          ))}
        </div>

        <div className="relative flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 md:px-10 md:py-10">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={slides[index]!.key}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="m-auto flex w-full justify-center"
            >
              {slides[index]!.content}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
          <Button color="secondary" outline onClick={() => goTo(index - 1)} disabled={index === 0}>
            <span className="flex items-center gap-1">
              <ChevronLeftIcon size={16} />
              Back
            </span>
          </Button>
          <span className="text-sm text-text-secondary tabular-nums">
            {index + 1} / {slides.length}
          </span>
          <Button color="primary" onClick={() => goTo(isLast ? 0 : index + 1)}>
            <span className="flex items-center gap-1">
              {isLast ? 'Start over' : 'Next'}
              {!isLast && <ChevronRightIcon size={16} />}
            </span>
          </Button>
        </div>
      </div>
    </MotionConfig>
  );
};

export default AnnualReviewStory;

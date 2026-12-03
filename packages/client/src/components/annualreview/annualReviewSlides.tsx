import React from 'react';

import type { AnnualReviewPageData, AnnualReviewPickRate } from '@utils/datatypes/AnnualReview';

import {
  Accent,
  Badge,
  BigNumber,
  CardRow,
  ActivityHeatmap,
  ColorBreakdown,
  CountList,
  CubeHero,
  CubeList,
  Headline,
  Kicker,
  Reveal,
  SingleCard,
  Subtitle,
  UserLink,
} from './AnnualReviewBlocks';
import AnnualReviewShare from './AnnualReviewShare';
import { formatNumber, percent, plural } from './annualReviewFormat';

export interface AnnualReviewSlide {
  key: string;
  content: React.ReactNode;
}

const Slide: React.FC<{ kicker: string; children: React.ReactNode }> = ({ kicker, children }) => (
  <div className="flex w-full max-w-3xl flex-col items-center gap-5 text-center md:gap-7">
    <Reveal>
      <Kicker>{kicker}</Kicker>
    </Reveal>
    {children}
  </div>
);

const formatStay = (days: number): string => (days >= 365 ? `${(days / 365).toFixed(1)} years` : plural(days, 'day'));

const rateCaption = (rate: AnnualReviewPickRate) => (
  <>
    You: {percent(rate.userRate)}
    <br />
    Everyone: {percent(rate.communityRate)}
  </>
);

/** The slides this year in cube has data for, in order. The share slide is always last. */
export const buildSlides = (data: AnnualReviewPageData, username: string): AnnualReviewSlide[] => {
  const { review, cards, cubes, users } = data;
  const { tinkering, drafting, cubeOwner } = review;
  const cubeName = (id: string) => cubes[id]?.name ?? '';
  const slides: AnnualReviewSlide[] = [];

  slides.push({
    key: 'intro',
    content: (
      <Slide kicker="Your Year in Cube">
        <Reveal index={1}>
          <div className="text-7xl md:text-9xl font-extrabold tracking-tight text-button-primary">{review.year}</div>
        </Reveal>
        <Reveal index={2}>
          <Headline>{username}</Headline>
        </Reveal>
      </Slide>
    ),
  });

  if (tinkering) {
    const kicker = 'Tinkering';
    slides.push({
      key: 'changes',
      content: (
        <Slide kicker={kicker}>
          <Reveal index={1}>
            <Headline>You made</Headline>
          </Reveal>
          <Reveal index={2}>
            <BigNumber value={tinkering.changes} />
          </Reveal>
          <Reveal index={3}>
            <Headline>
              {tinkering.changes === 1 ? 'change' : 'changes'} to {plural(tinkering.cubes, 'cube')} this year.
            </Headline>
          </Reveal>
        </Slide>
      ),
    });
    slides.push({
      key: 'tinkerer-percentile',
      content: (
        <Slide kicker={kicker}>
          <Reveal index={1}>
            <Headline>You are in the top</Headline>
          </Reveal>
          <Reveal index={2}>
            <BigNumber value={tinkering.topPercent} suffix="%" />
          </Reveal>
          <Reveal index={3}>
            <Headline>of tinkerers!</Headline>
          </Reveal>
        </Slide>
      ),
    });
    slides.push({
      key: 'added-removed',
      content: (
        <Slide kicker={kicker}>
          <div className="grid w-full grid-cols-2 gap-4">
            <Reveal index={1} className="flex flex-col items-center gap-2">
              <Headline>You added</Headline>
              <BigNumber value={tinkering.added} />
              <Headline>{tinkering.added === 1 ? 'card' : 'cards'}</Headline>
            </Reveal>
            <Reveal index={2} className="flex flex-col items-center gap-2">
              <Headline>and removed</Headline>
              <BigNumber value={tinkering.removed} className="!text-text-secondary" />
              <Headline>{tinkering.removed === 1 ? 'card' : 'cards'}</Headline>
            </Reveal>
          </div>
        </Slide>
      ),
    });
    const activeDays = tinkering.activity.filter((count) => count > 0).length;
    if (activeDays > 0) {
      slides.push({
        key: 'activity',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>{tinkering.activity.length} days of Cube</Headline>
            </Reveal>
            <Reveal index={2} className="w-full">
              <ActivityHeatmap year={review.year} activity={tinkering.activity} />
            </Reveal>
            <Reveal index={3}>
              <div className="text-lg text-text">
                You edited your cubes on <span className="font-bold">{plural(activeDays, 'day')}</span> this year.
              </div>
            </Reveal>
          </Slide>
        ),
      });
    }
    if (tinkering.topCubes.length > 0) {
      slides.push({
        key: 'tinkered-cubes',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>These were the cubes you tinkered on the most:</Headline>
            </Reveal>
            <CubeList
              cubes={cubes}
              entries={tinkering.topCubes.map((entry) => ({
                cube: entry.cube,
                detail: plural(entry.count, 'change'),
              }))}
            />
          </Slide>
        ),
      });
    }
    const impact = tinkering.newSets[0];
    if (impact) {
      slides.push({
        key: 'set-release',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>
                <Accent>{impact.name}</Accent> was your most impactful set release
              </Headline>
            </Reveal>
            <Reveal index={2}>
              <BigNumber value={impact.count} />
            </Reveal>
            <Reveal index={3}>
              <Headline>{impact.count === 1 ? 'card' : 'cards'} added to your cubes</Headline>
            </Reveal>
            {tinkering.newSets.length > 1 && (
              <CountList
                entries={tinkering.newSets.slice(0, 6).map((entry) => ({
                  key: entry.set,
                  label: entry.name,
                  detail: plural(entry.count, 'card'),
                }))}
              />
            )}
          </Slide>
        ),
      });
    }
    if (tinkering.topAdded.length > 0) {
      slides.push({
        key: 'added-cards',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>You loved to add these cards to your cubes:</Headline>
            </Reveal>
            <CardRow
              cards={cards}
              entries={tinkering.topAdded.map((entry) => ({
                oracle: entry.oracle,
                caption: entry.count > 1 ? `Added ${formatNumber(entry.count)} times` : null,
              }))}
            />
          </Slide>
        ),
      });
    }
    if (tinkering.deepCuts.length > 0) {
      slides.push({
        key: 'deep-cuts',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>Your deep cuts</Headline>
              <Subtitle>The cards you added that the fewest other people did:</Subtitle>
            </Reveal>
            <CardRow
              cards={cards}
              entries={tinkering.deepCuts.map((entry) => ({
                oracle: entry.oracle,
                caption: entry.others === 0 ? 'Only you' : `You and ${plural(entry.others, 'other')}`,
              }))}
            />
          </Slide>
        ),
      });
    }
    if (tinkering.topSets.length > 0) {
      slides.push({
        key: 'sets',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>These were your favorite sets:</Headline>
            </Reveal>
            <CountList
              entries={tinkering.topSets.map((entry) => ({
                key: entry.set,
                label: (
                  <>
                    {entry.name} <span className="font-normal text-text-secondary">{entry.set.toUpperCase()}</span>
                  </>
                ),
                detail: plural(entry.count, 'card'),
              }))}
            />
          </Slide>
        ),
      });
    }
    if (tinkering.longestCuts.length > 0) {
      slides.push({
        key: 'cuts',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>End of an era</Headline>
              <Subtitle>These cards spent the longest in your cubes before getting the cut:</Subtitle>
            </Reveal>
            <CardRow
              cards={cards}
              entries={tinkering.longestCuts.map((cut) => ({
                oracle: cut.oracle,
                caption: (
                  <>
                    {formatStay(cut.days)} in {cubeName(cut.cube)}
                  </>
                ),
              }))}
            />
          </Slide>
        ),
      });
    }
  }

  if (tinkering?.twin) {
    const twin = tinkering.twin;
    slides.push({
      key: 'design-twin',
      content: (
        <Slide kicker="Tinkering">
          <Reveal index={1}>
            <Headline>
              Your cube design twin was <UserLink id={twin.user} users={users} />
            </Headline>
            <Subtitle>You both added {plural(twin.shared, 'of the same card', 'of the same cards')}:</Subtitle>
          </Reveal>
          <CardRow cards={cards} entries={twin.cards.map((oracle) => ({ oracle, caption: null }))} />
        </Slide>
      ),
    });
  }

  if (drafting) {
    const kicker = 'Drafting';
    slides.push({
      key: 'drafts',
      content: (
        <Slide kicker={kicker}>
          <Reveal index={1}>
            <Headline>
              You drafted <Accent>{plural(drafting.cubes, 'unique cube')}</Accent> for a total of
            </Headline>
          </Reveal>
          <Reveal index={2}>
            <BigNumber value={drafting.drafts} />
          </Reveal>
          <Reveal index={3}>
            <Headline>{drafting.drafts === 1 ? 'draft' : 'drafts'}.</Headline>
          </Reveal>
          <Reveal index={4}>
            <Badge>You are in the top {drafting.topPercent}% of drafters</Badge>
          </Reveal>
        </Slide>
      ),
    });
    const favorite = drafting.topCubes[0];
    if (favorite) {
      slides.push({
        key: 'favorite-cube',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>
                Your favorite cube is <Accent>{cubeName(favorite.cube)}</Accent>, you drafted it{' '}
                {plural(favorite.count, 'time')}!
              </Headline>
            </Reveal>
            <Reveal index={2} className="flex w-full justify-center">
              <CubeHero cube={cubes[favorite.cube]} />
            </Reveal>
          </Slide>
        ),
      });
    }
    if (drafting.topCubes.length > 1) {
      slides.push({
        key: 'drafted-cubes',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>You drafted these cubes the most:</Headline>
            </Reveal>
            <CubeList
              cubes={cubes}
              entries={drafting.topCubes.map((entry) => ({ cube: entry.cube, detail: plural(entry.count, 'draft') }))}
            />
          </Slide>
        ),
      });
    }
    if (drafting.favoriteDesigner) {
      const designer = drafting.favoriteDesigner;
      slides.push({
        key: 'designer',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>
                Your favorite cube designer was <UserLink id={designer.user} users={users} />, you drafted{' '}
                {designer.cubes === 1 ? 'their cube' : `${formatNumber(designer.cubes)} of their cubes`}
              </Headline>
            </Reveal>
            <Reveal index={2}>
              <BigNumber value={designer.drafts} />
            </Reveal>
            <Reveal index={3}>
              <Headline>{designer.drafts === 1 ? 'time' : 'times'}.</Headline>
            </Reveal>
          </Slide>
        ),
      });
    }
    if (drafting.topPicks.length > 0) {
      slides.push({
        key: 'picks',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>You drafted these cards the most:</Headline>
            </Reveal>
            <CardRow
              cards={cards}
              entries={drafting.topPicks.map((entry) => ({
                oracle: entry.oracle,
                caption: `Drafted ${plural(entry.count, 'time')}`,
              }))}
            />
          </Slide>
        ),
      });
    }
    if (drafting.topPasses.length > 0) {
      slides.push({
        key: 'passes',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>You passed these cards the most:</Headline>
            </Reveal>
            <CardRow
              cards={cards}
              entries={drafting.topPasses.map((entry) => ({
                oracle: entry.oracle,
                caption: `Passed ${plural(entry.count, 'time')}`,
              }))}
            />
          </Slide>
        ),
      });
    }
    if (drafting.preferred.length > 0) {
      slides.push({
        key: 'preferred',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>Compared to the community, you disproportionately prefer drafting these cards:</Headline>
            </Reveal>
            <CardRow
              cards={cards}
              entries={drafting.preferred.map((rate) => ({ oracle: rate.oracle, caption: rateCaption(rate) }))}
            />
          </Slide>
        ),
      });
    }
    if (drafting.avoided.length > 0) {
      slides.push({
        key: 'avoided',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>And disproportionately pass these cards:</Headline>
            </Reveal>
            <CardRow
              cards={cards}
              entries={drafting.avoided.map((rate) => ({ oracle: rate.oracle, caption: rateCaption(rate) }))}
            />
          </Slide>
        ),
      });
    }
    if (drafting.weakness) {
      const { weakness } = drafting;
      slides.push({
        key: 'weakness',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>Your biggest weakness:</Headline>
            </Reveal>
            <Reveal index={2}>
              <SingleCard card={cards[weakness.oracle]}>
                Taken {formatNumber(Math.round(weakness.userRate * weakness.seen))} of {plural(weakness.seen, 'time')}{' '}
                offered
              </SingleCard>
            </Reveal>
          </Slide>
        ),
      });
    }
    if (drafting.hotTake) {
      const { hotTake } = drafting;
      slides.push({
        key: 'hot-take',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>Your hottest take:</Headline>
            </Reveal>
            <Reveal index={2}>
              <SingleCard card={cards[hotTake.oracle]}>
                You: pick {hotTake.userPick.toFixed(1)} · Everyone: pick {hotTake.communityPick.toFixed(1)}
              </SingleCard>
            </Reveal>
          </Slide>
        ),
      });
    }
    if (drafting.notForYou) {
      const { notForYou } = drafting;
      slides.push({
        key: 'not-for-you',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>Not for you:</Headline>
            </Reveal>
            <Reveal index={2}>
              <SingleCard card={cards[notForYou.oracle]}>
                You: {percent(notForYou.userRate)} · Everyone: {percent(notForYou.communityRate)}
              </SingleCard>
            </Reveal>
          </Slide>
        ),
      });
    }
    if (drafting.colors.length > 0) {
      slides.push({
        key: 'colors',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>Your draft colors and archetypes</Headline>
            </Reveal>
            <div className="grid w-full gap-6 text-left md:grid-cols-2">
              <ColorBreakdown colors={drafting.colors.slice(0, 6)} />
              {drafting.archetypes.length > 0 && (
                <CountList
                  entries={drafting.archetypes.map((entry) => ({
                    key: entry.label,
                    label: entry.label,
                    detail: plural(entry.count, 'deck'),
                  }))}
                />
              )}
            </div>
          </Slide>
        ),
      });
    }
  }

  if (drafting?.twin) {
    const twin = drafting.twin;
    slides.push({
      key: 'draft-twin',
      content: (
        <Slide kicker="Drafting">
          <Reveal index={1}>
            <Headline>
              Your drafting twin was <UserLink id={twin.user} users={users} />. You both favor:
            </Headline>
          </Reveal>
          <CardRow cards={cards} entries={twin.cards.map((oracle) => ({ oracle, caption: null }))} />
        </Slide>
      ),
    });
  }

  if (cubeOwner) {
    const kicker = 'Your cubes';
    if (cubeOwner.drafters > 0) {
      slides.push({
        key: 'drafters',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <BigNumber value={cubeOwner.drafters} />
            </Reveal>
            <Reveal index={2}>
              <Headline>
                {cubeOwner.drafters === 1 ? 'person' : 'people'} drafted your cubes this year, a total of{' '}
                {plural(cubeOwner.drafts, 'time')}!
              </Headline>
            </Reveal>
          </Slide>
        ),
      });
    }
    const { mostDrafted } = cubeOwner;
    slides.push({
      key: 'most-drafted',
      content: (
        <Slide kicker={kicker}>
          <Reveal index={1}>
            <Headline>
              <Accent>{cubeName(mostDrafted.cube)}</Accent> was your most drafted cube, drafted{' '}
              {plural(mostDrafted.count, 'time')} by {plural(mostDrafted.drafters, 'unique drafter')}.
            </Headline>
          </Reveal>
          <Reveal index={2} className="flex w-full justify-center">
            <CubeHero cube={cubes[mostDrafted.cube]} />
          </Reveal>
          <Reveal index={3}>
            <Badge>Top {mostDrafted.topPercent}% of cubes</Badge>
          </Reveal>
        </Slide>
      ),
    });
    if (cubeOwner.biggestFan) {
      const fan = cubeOwner.biggestFan;
      slides.push({
        key: 'fan',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>
                Your biggest fan was <UserLink id={fan.user} users={users} />, they drafted{' '}
                {fan.cubes === 1 ? 'one' : formatNumber(fan.cubes)} of your cubes a total of {plural(fan.count, 'time')}
                .
              </Headline>
            </Reveal>
            <Reveal index={2}>
              <BigNumber value={fan.count} />
            </Reveal>
          </Slide>
        ),
      });
    }
    if (cubeOwner.topCubes.length > 1) {
      slides.push({
        key: 'owned-cubes',
        content: (
          <Slide kicker={kicker}>
            <Reveal index={1}>
              <Headline>These were your most drafted cubes:</Headline>
            </Reveal>
            <CubeList
              cubes={cubes}
              entries={cubeOwner.topCubes.map((entry) => ({ cube: entry.cube, detail: plural(entry.count, 'draft') }))}
            />
          </Slide>
        ),
      });
    }
  }

  slides.push({
    key: 'share',
    content: (
      <Slide kicker="Share">
        <Reveal index={1}>
          <Headline>Share your {review.year}</Headline>
        </Reveal>
        <Reveal index={2} className="w-full">
          <AnnualReviewShare data={data} username={username} />
        </Reveal>
      </Slide>
    ),
  });

  return slides;
};

import React, { useContext } from 'react';

import type { AnnualReviewPageData } from '@utils/datatypes/AnnualReview';
import classNames from 'classnames';

import { Card, CardBody } from 'components/base/Card';
import { Flexbox } from 'components/base/Layout';
import Text from 'components/base/Text';
import DynamicFlash from 'components/DynamicFlash';
import RenderToRoot from 'components/RenderToRoot';
import AnnualReviewStory from 'components/annualreview/AnnualReviewStory';
import UserContext from 'contexts/UserContext';
import MainLayout from 'layouts/MainLayout';

interface AnnualReviewPageProps {
  // Years this user has a year in cube for, newest first.
  years: number[];
  data: AnnualReviewPageData | null;
}

const AnnualReviewPage: React.FC<AnnualReviewPageProps> = ({ years, data }) => {
  const user = useContext(UserContext);

  return (
    <MainLayout>
      <DynamicFlash />
      <Flexbox direction="col" gap="3" className="my-3 mx-auto w-full max-w-5xl">
        <Flexbox direction="row" justify="between" alignItems="center" wrap="wrap" gap="2">
          <div>
            <Text semibold xl>
              Your Year in Cube
            </Text>
            <Text sm className="block text-text-secondary">
              Relive a year of drafting and designing.
            </Text>
          </div>
          {years.length > 1 && (
            <nav className="flex flex-wrap gap-1" aria-label="Past years">
              {years.map((year) => (
                <a
                  key={year}
                  href={`/annualreview/${year}`}
                  aria-current={year === data?.review.year ? 'page' : undefined}
                  className={classNames(
                    'rounded-full border px-3 py-1 text-sm font-semibold transition-colors',
                    year === data?.review.year
                      ? 'border-button-primary bg-button-primary text-button-text'
                      : 'border-border bg-bg-accent text-text-secondary hover:text-text hover:border-border-active',
                  )}
                >
                  {year}
                </a>
              ))}
            </nav>
          )}
        </Flexbox>
        {data ? (
          <AnnualReviewStory data={data} username={user?.username ?? ''} />
        ) : (
          <Card>
            <CardBody>
              <Text semibold lg>
                No Year in Cube yet
              </Text>
            </CardBody>
          </Card>
        )}
      </Flexbox>
    </MainLayout>
  );
};

export default RenderToRoot(AnnualReviewPage);

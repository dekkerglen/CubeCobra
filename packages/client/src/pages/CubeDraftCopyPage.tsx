import React from 'react';

import Cube from '@utils/datatypes/Cube';

import Button from 'components/base/Button';
import { Card, CardBody, CardFooter, CardHeader } from 'components/base/Card';
import Text from 'components/base/Text';
import CSRFForm from 'components/CSRFForm';
import DynamicFlash from 'components/DynamicFlash';
import RenderToRoot from 'components/RenderToRoot';
import CubeLayout from 'layouts/CubeLayout';
import MainLayout from 'layouts/MainLayout';

interface CubeDraftCopyPageProps {
  cube: Cube;
  draftId: string;
}

// Shown to anyone following a link to a draft someone else started.
export const CubeDraftCopyPage: React.FC<CubeDraftCopyPageProps> = ({ cube, draftId }) => {
  return (
    <MainLayout useContainer={false}>
      <CubeLayout cube={cube} activeLink="playtest">
        <DynamicFlash />
        <Card className="my-3">
          <CSRFForm method="POST" action={`/draft/redraft/${encodeURIComponent(draftId)}`} formData={{}}>
            <CardHeader>
              <Text semibold lg>
                This draft is being drafted by another player
              </Text>
            </CardHeader>
            <CardBody>
              <Text>Do you want to copy it and draft the same packs yourself?</Text>
            </CardBody>
            <CardFooter>
              <Button type="submit" color="primary">
                Start Draft
              </Button>
            </CardFooter>
          </CSRFForm>
        </Card>
      </CubeLayout>
    </MainLayout>
  );
};

export default RenderToRoot(CubeDraftCopyPage);

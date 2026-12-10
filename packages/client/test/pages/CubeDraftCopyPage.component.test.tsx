import React from 'react';

import { render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import { CSRFContext } from 'contexts/CSRFContext';

import { CubeDraftCopyPage } from '../../src/pages/CubeDraftCopyPage';

jest.mock('components/RenderToRoot', () => ({ __esModule: true, default: (Component: any) => Component }));
jest.mock('layouts/MainLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('layouts/CubeLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('components/DynamicFlash', () => ({ __esModule: true, default: () => null }));

describe('CubeDraftCopyPage', () => {
  it('posts a copy of the draft with the CSRF token', () => {
    const { container } = render(
      <CSRFContext.Provider value={{ csrfToken: 'token', csrfFetch: jest.fn(), callApi: jest.fn() } as any}>
        <CubeDraftCopyPage cube={{ id: 'cube-1' } as any} draftId="draft-1" />
      </CSRFContext.Provider>,
    );

    expect(screen.getByText('This draft is being drafted by another player')).toBeInTheDocument();
    const form = container.querySelector('form');
    expect(form).toHaveAttribute('method', 'POST');
    expect(form).toHaveAttribute('action', '/draft/redraft/draft-1');
    expect(container.querySelector('input[name="_csrf"]')).toHaveValue('token');
    expect(screen.getByRole('button', { name: 'Start Draft' })).toHaveAttribute('type', 'submit');
  });
});

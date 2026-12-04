import React from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import PasteBulkModal from 'components/modals/PasteBulkModal';
import UploadBulkModal from 'components/modals/UploadBulkModal';

const boardOptions = [
  { value: 'mainboard', label: 'Mainboard' },
  { value: 'maybeboard', label: 'Maybeboard' },
  { value: 'tokens', label: 'Tokens' },
];

describe.each([
  ['PasteBulkModal', PasteBulkModal],
  ['UploadBulkModal', UploadBulkModal],
])('%s default board', (_name, Modal) => {
  const renderModal = (props: { isOpen: boolean; defaultBoard?: string }) => (
    <Modal cubeID="cube" setOpen={jest.fn()} boardOptions={boardOptions} {...props} />
  );

  it('defaults to the board being edited', () => {
    render(renderModal({ isOpen: true, defaultBoard: 'tokens' }));

    expect(screen.getByRole('combobox')).toHaveValue('tokens');
  });

  it('falls back to the cube’s first board without a defaultBoard, even with no mainboard', () => {
    render(
      <Modal
        isOpen
        cubeID="cube"
        setOpen={jest.fn()}
        boardOptions={[
          { value: 'sideboard', label: 'Sideboard' },
          { value: 'tokens', label: 'Tokens' },
        ]}
      />,
    );

    expect(screen.getByRole('combobox')).toHaveValue('sideboard');
    expect(screen.queryByRole('option', { name: 'Mainboard' })).not.toBeInTheDocument();
  });

  it('re-syncs to defaultBoard each time it opens', () => {
    const { rerender } = render(renderModal({ isOpen: false, defaultBoard: 'mainboard' }));
    rerender(renderModal({ isOpen: true, defaultBoard: 'tokens' }));
    expect(screen.getByRole('combobox')).toHaveValue('tokens');

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'maybeboard' } });
    expect(screen.getByRole('combobox')).toHaveValue('maybeboard');

    rerender(renderModal({ isOpen: false, defaultBoard: 'tokens' }));
    rerender(renderModal({ isOpen: true, defaultBoard: 'tokens' }));
    expect(screen.getByRole('combobox')).toHaveValue('tokens');
  });

  it('submits the board it shows when defaultBoard is not an option', () => {
    const { container } = render(renderModal({ isOpen: true, defaultBoard: 'deleted' }));

    expect(screen.getByRole('combobox')).toHaveValue('mainboard');
    expect(container.ownerDocument.querySelector('input[type="hidden"][name="board"]')).toHaveValue('mainboard');
  });
});

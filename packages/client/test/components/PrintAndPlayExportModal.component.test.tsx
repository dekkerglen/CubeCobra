import React from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import '@testing-library/jest-dom';

import PrintAndPlayExportModal from 'components/modals/PrintAndPlayExportModal';
import CubeContext from 'contexts/CubeContext';
import DisplayContext from 'contexts/DisplayContext';
import FilterContext from 'contexts/FilterContext';

import { createCard, createCardDetails, createCube } from '../../../server/test/test-utils/data';

// The PDF path isn't exercised here; keep jsPDF out of the jsdom environment.
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));

const BACK_FACES_LABEL = 'Include back faces of double-faced cards';

const singleFaced = createCard({
  details: createCardDetails({
    name: 'Lightning Bolt',
    image_normal: 'https://img.test/bolt.jpg',
    image_flip: undefined,
  }),
});

const transformDfc = createCard({
  details: createCardDetails({
    name: 'Delver of Secrets // Insectile Aberration',
    image_normal: 'https://img.test/delver-front.jpg',
    image_flip: 'https://img.test/delver-back.jpg',
  }),
});

// A card with custom front and back images: the custom back replaces the printed one.
const customBacked = createCard({
  imgUrl: 'https://custom.test/front.png',
  imgBackUrl: 'https://custom.test/back.png',
  details: createCardDetails({
    name: 'Brazen Borrower // Petty Theft',
    image_normal: 'https://img.test/borrower-front.jpg',
    image_flip: 'https://img.test/borrower-back.jpg',
  }),
});

const renderModal = () => {
  const cube = { ...createCube(), cards: { mainboard: [singleFaced, transformDfc, customBacked], maybeboard: [] } };
  return render(
    <CubeContext.Provider value={{ cube } as any}>
      <DisplayContext.Provider value={{ activeView: null } as any}>
        <FilterContext.Provider value={{ cardFilter: { filter: () => true } } as any}>
          <PrintAndPlayExportModal isOpen setOpen={jest.fn()} isFilterUsed={false} />
        </FilterContext.Provider>
      </DisplayContext.Provider>
    </CubeContext.Provider>,
  );
};

// Print via Browser writes the whole print page into a new window; capture it and
// return the image sources in print order.
const printAndCollectSources = (): string[] => {
  const write = jest.fn();
  jest.spyOn(window, 'open').mockReturnValue({ document: { write, close: jest.fn() } } as any);

  fireEvent.click(screen.getByRole('button', { name: 'Print via Browser' }));

  expect(write).toHaveBeenCalledTimes(1);
  const doc = new DOMParser().parseFromString(write.mock.calls[0][0], 'text/html');
  return Array.from(doc.querySelectorAll('.pnp-grid img')).map((img) => img.getAttribute('src') ?? '');
};

describe('PrintAndPlayExportModal', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('includes back faces by default', () => {
    renderModal();

    expect(screen.getByLabelText(BACK_FACES_LABEL)).toBeChecked();
  });

  it('prints each back face directly after its front', () => {
    renderModal();

    const sources = printAndCollectSources();

    expect(sources).toHaveLength(5);
    const delverFront = sources.indexOf('https://img.test/delver-front.jpg');
    expect(sources[delverFront + 1]).toBe('https://img.test/delver-back.jpg');
    expect(sources).toContain('https://img.test/bolt.jpg');
  });

  it('uses a custom back image in place of the printed back', () => {
    renderModal();

    const sources = printAndCollectSources();

    const customFront = sources.indexOf('https://custom.test/front.png');
    expect(sources[customFront + 1]).toBe('https://custom.test/back.png');
    expect(sources).not.toContain('https://img.test/borrower-back.jpg');
  });

  it('prints fronts only when back faces are turned off', () => {
    renderModal();

    fireEvent.click(screen.getByLabelText(BACK_FACES_LABEL));
    const sources = printAndCollectSources();

    expect(sources).toHaveLength(3);
    expect(sources).not.toContain('https://img.test/delver-back.jpg');
    expect(sources).not.toContain('https://custom.test/back.png');
  });
});

import React, { useContext, useState } from 'react';

import { AlertIcon } from '@primer/octicons-react';

import ChangesContext from '../../contexts/ChangesContext';
import { trackEvent } from '../../utils/analytics';
import BulkImportFormatHelp from '../BulkImportFormatHelp';
import Alert from '../base/Alert';
import Button from '../base/Button';
import { Flexbox } from '../base/Layout';
import { Modal, ModalBody, ModalFooter, ModalHeader } from '../base/Modal';
import Select from '../base/Select';
import Text from '../base/Text';
import TextArea from '../base/TextArea';
import CSRFForm from '../CSRFForm';

interface PasteBulkModalProps {
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  cubeID: string;
  boardOptions?: { value: string; label: string }[];
  defaultBoard?: string;
}

const defaultBoardOptions = [
  { value: 'mainboard', label: 'Mainboard' },
  { value: 'maybeboard', label: 'Maybeboard' },
];

const PasteBulkModal: React.FC<PasteBulkModalProps> = ({
  isOpen,
  setOpen,
  cubeID,
  boardOptions,
  defaultBoard = 'mainboard',
}) => {
  const options = boardOptions && boardOptions.length > 0 ? boardOptions : defaultBoardOptions;
  // A stale edit board (e.g. a deleted board) must not be posted while the select displays another option.
  const openingBoard = options.some((option) => option.value === defaultBoard) ? defaultBoard : options[0].value;
  const [bulkText, setBulkText] = useState('');
  const [targetBoard, setTargetBoard] = useState(openingBoard);
  const [wasOpen, setWasOpen] = useState(isOpen);

  // The modal stays mounted while closed, so every opening starts from the board being edited. Adjusted
  // during render rather than in an effect, so the first frame of the opened modal already shows it.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setTargetBoard(openingBoard);
  }
  const formRef = React.createRef<HTMLFormElement>();
  const formData = { body: bulkText, board: targetBoard };
  const { changes } = useContext(ChangesContext);

  const hasPendingChanges = Object.keys(changes)
    .filter((key) => key !== 'version')
    .some((board) => {
      const boardChanges = changes[board];
      if (!boardChanges || typeof boardChanges !== 'object') return false;
      return Object.values(boardChanges).some((c: any) => Array.isArray(c) && c.length > 0);
    });

  return (
    <Modal isOpen={isOpen} setOpen={setOpen} md>
      <CSRFForm method="POST" action={`/cube/bulkupload/${cubeID}`} ref={formRef} formData={formData}>
        <ModalHeader setOpen={setOpen}>Bulk Upload</ModalHeader>
        <ModalBody>
          {hasPendingChanges && (
            <Alert color="warning" className="mb-2">
              <Flexbox direction="row" gap="2" alignItems="center">
                <AlertIcon size={16} />
                <Text sm>
                  You have unsaved changes. Importing will merge into your current changelist. Consider saving your
                  pending changes first.
                </Text>
              </Flexbox>
            </Alert>
          )}
          <Flexbox direction="col" gap="2">
            <Flexbox direction="col" gap="1">
              <Text>Paste a list of cards to add to the cube, one per line.</Text>
              <Text sm className="text-text-secondary">
                You can also paste CSV data — for CSV with a &quot;board&quot; column, the board specified in the file
                takes precedence over the default below.
              </Text>
            </Flexbox>
            <Select label="Default Board" value={targetBoard} setValue={setTargetBoard} options={options} />
            <BulkImportFormatHelp />
            <TextArea
              name="body"
              value={bulkText}
              onChange={(event) => setBulkText(event.target.value)}
              rows={10}
              placeholder={'1 Agent of the Fates [ths]\n4 Plains [M20] 261\n2x Lightning Bolt'}
            />
          </Flexbox>
        </ModalBody>
        <ModalFooter>
          <Flexbox direction="row" justify="between" gap="2" className="w-full">
            <Button
              color="primary"
              disabled={!bulkText}
              block
              onClick={() => {
                trackEvent('cube_card_add', {
                  method: 'bulk_paste',
                  count: bulkText.split('\n').filter((line) => line.trim()).length,
                  board: targetBoard,
                });
                formRef.current?.submit();
              }}
            >
              Add Cards
            </Button>
            <Button color="secondary" onClick={() => setOpen(false)} block>
              Close
            </Button>
          </Flexbox>
        </ModalFooter>
      </CSRFForm>
    </Modal>
  );
};

export default PasteBulkModal;

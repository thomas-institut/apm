import {useEffect, useRef, useState} from 'react';
import {Button, Modal, Spinner} from 'react-bootstrap';
import {CtDataInterface, WitnessInterface, WitnessTokenInterface} from '@/CtData/CtDataInterface';
import {Changes, WitnessDiffCalculator} from '@/Edition/WitnessDiffCalculator';
import {ApmFormats} from '@/pages/common/ApmFormats';
import {WitnessUpdateStatus} from '@/ReactAPM/Pages/EditionComposer/EditionComposer';

type StepStatus = 'waiting' | 'running' | 'done' | 'fail';

interface WitnessUpdateDialogProps {
  ctData: CtDataInterface;
  witnessIndex: number;
  updateStatus: WitnessUpdateStatus;
  getWitnessData: (witnessId: string, automaticNormalizationsApplied: string[]) => Promise<WitnessInterface>;
  applyWitnessUpdate: (witnessIndex: number, changes: Changes, newWitness: WitnessInterface) => Promise<boolean>;
  onClose: () => void;
}

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return String(error ?? 'Unknown error');
};

const getTokenText = (token?: WitnessTokenInterface): string => {
  if (token === undefined) {
    return '<empty>';
  }
  let text = `'${token.text}'`;
  if (token.normalizedText !== undefined) {
    text += ` (normalization: '${token.normalizedText}')`;
  }
  return text;
};

export function getWitnessChangeDescriptions(changes: Changes): string[] {
  const changesToShow = changes.ctChanges.filter(change => !(
    change.type === 'replace' && change.currentToken?.text === change.newToken?.text &&
    change.currentToken?.normalizationSource === 'automaticCollation'
  ));
  const descriptions = changesToShow.map(change => {
    switch (change.type) {
      case 'insertColAfter':
        if (change.isStartOfWitness) {
          return `New column will be added at the beginning with the word ${getTokenText(change.newToken)}`;
        }
        return `New column will be added after column ${(change.afterCol ?? -1) + 1} (${getTokenText(change.currentToken)}) with the word ${getTokenText(change.newToken)}`;

      case 'emptyCell':
        return `Column ${(change.col ?? -1) + 1} will be emptied, currently contains the word ${getTokenText(change.currentToken)}`;

      case 'replace':
        return `Column ${(change.col ?? -1) + 1} will change from ${getTokenText(change.currentToken)} to ${getTokenText(change.newToken)}`;

      default:
        return 'A collation table change will be applied';
    }
  });

  if (changes.nonCtChanges.length !== 0) {
    descriptions.push('Minor changes in the transcription that do not affect the collation table, e.g., added spaces, punctuation, etc.');
  }
  if (changes.ctChanges.length === 0 && changes.nonCtChanges.length === 0) {
    descriptions.push('Minor changes in underlying data that do not affect the collation table, e.g., internal APM data, line numbers, etc.');
  }
  if (changes.ctChanges.length !== changesToShow.length) {
    descriptions.push('Minor changes related to normalizations that do not affect the collation table');
  }

  return descriptions;
}

export default function WitnessUpdateDialog({
  ctData,
  witnessIndex,
  updateStatus,
  getWitnessData,
  applyWitnessUpdate,
  onClose,
}: WitnessUpdateDialogProps) {
  const [loadStatus, setLoadStatus] = useState<StepStatus>('waiting');
  const [calculationStatus, setCalculationStatus] = useState<StepStatus>('waiting');
  const [reviewStatus, setReviewStatus] = useState<StepStatus>('waiting');
  const [updateStepStatus, setUpdateStepStatus] = useState<StepStatus>('waiting');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calculationError, setCalculationError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [changes, setChanges] = useState<Changes | null>(null);
  const [newWitness, setNewWitness] = useState<WitnessInterface | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const applyingRef = useRef(false);

  useEffect(() => {
    let isCurrent = true;
    let isCalculating = false;
    setLoadStatus('running');
    setCalculationStatus('waiting');
    setReviewStatus('waiting');
    setUpdateStepStatus('waiting');
    setLoadError(null);
    setCalculationError(null);
    setUpdateError(null);
    setChanges(null);
    setNewWitness(null);

    const loadAndCalculate = async () => {
      try {
        if (updateStatus.isUpToDate) {
          throw new Error('This witness is already up to date');
        }
        const loadedWitness = await getWitnessData(updateStatus.updatedWitnessId, ctData.automaticNormalizationsApplied);
        if (!isCurrent) {
          return;
        }
        setLoadStatus('done');
        setCalculationStatus('running');
        isCalculating = true;

        const currentWitness = ctData.witnesses[witnessIndex];
        const collationRow = ctData.collationMatrix[witnessIndex];
        if (currentWitness === undefined || collationRow === undefined) {
          throw new Error(`Witness ${witnessIndex + 1} is missing from this edition`);
        }
        const calculatedChanges = new WitnessDiffCalculator().getChangesBetweenWitnesses(
          witnessIndex,
          collationRow,
          currentWitness,
          loadedWitness,
        );
        if (!isCurrent) {
          return;
        }
        setChanges(calculatedChanges);
        setNewWitness(loadedWitness);
        setCalculationStatus('done');
        setReviewStatus('running');
      } catch (error) {
        if (!isCurrent) {
          return;
        }
        if (!isCalculating) {
          setLoadStatus('fail');
          setLoadError(getErrorMessage(error));
          return;
        }
        setCalculationStatus('fail');
        setCalculationError(getErrorMessage(error));
      }
    };

    void loadAndCalculate();
    return () => {
      isCurrent = false;
    };
  }, [ctData, getWitnessData, updateStatus.isUpToDate, updateStatus.updatedWitnessId, witnessIndex]);

  const handleApply = async () => {
    if (applyingRef.current || changes === null || newWitness === null) {
      return;
    }
    applyingRef.current = true;
    setIsApplying(true);
    setReviewStatus('done');
    setUpdateStepStatus('running');
    setUpdateError(null);
    try {
      const applied = await applyWitnessUpdate(witnessIndex, changes, newWitness);
      if (!applied) {
        throw new Error('The update could not be applied to the current edition state');
      }
      setUpdateStepStatus('done');
    } catch (error) {
      setUpdateStepStatus('fail');
      setUpdateError(getErrorMessage(error));
    } finally {
      applyingRef.current = false;
      setIsApplying(false);
    }
  };

  const handleHide = () => {
    if (!isApplying) {
      onClose();
    }
  };

  const renderStep = (title: string, status: StepStatus, error?: string | null) => <div className={`witness-update-step status-${status}`}>
    <div className="mb-3">{title} {status === 'running' && <Spinner size="sm"/>}{status === 'done' && '✓'}{status === 'fail' && '✕'}</div>
    {error !== undefined && error !== null && <p className="text-danger">{error}</p>}
  </div>;

  const changeDescriptions = changes === null ? [] : getWitnessChangeDescriptions(changes);
  const currentWitness = ctData.witnesses[witnessIndex];
  const witnessTitle = ctData.witnessTitles[witnessIndex] ?? `Witness ${witnessIndex + 1}`;

  return <Modal show onHide={handleHide} size="lg" backdrop="static" keyboard={false}>
    <Modal.Header closeButton>
      <Modal.Title>Update witness {witnessTitle}</Modal.Title>
    </Modal.Header>
    <Modal.Body>
      <div className="info">
        <p><b>Current version:</b> {currentWitness?.timeStamp ? ApmFormats.timeString(currentWitness.timeStamp) : 'Unknown'}</p>
        <p style={{marginLeft: 30}}>↓</p>
        <p><b>New version:</b> {ApmFormats.time(updateStatus.lastVersionTimeStamp)}</p>
      </div>
      <div className="process">
        {renderStep('1. Load New Version', loadStatus, loadError)}
        {renderStep('2. Calculate Changes', calculationStatus, calculationError)}
        {renderStep('3. Review Changes', reviewStatus)}
        {changes !== null && <div className="changes">
          <h5>Changes:</h5>
          <ul>{changeDescriptions.map((description, index) => <li key={index}>{description}</li>)}</ul>
        </div>}
        {renderStep('4. Update Collation Table', updateStepStatus, updateError)}
      </div>
    </Modal.Body>
    <Modal.Footer>
      {reviewStatus === 'running' && changes !== null && <Button variant="danger" disabled={isApplying} onClick={handleApply}>
        Accept Changes and Update
      </Button>}
      <Button variant="primary" disabled={isApplying} onClick={updateStepStatus === 'done' ? onClose : handleHide}>
        {updateStepStatus === 'done' ? 'Done!' : 'Cancel'}
      </Button>
    </Modal.Footer>
  </Modal>;
}
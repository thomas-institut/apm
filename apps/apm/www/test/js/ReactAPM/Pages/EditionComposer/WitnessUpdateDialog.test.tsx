/**
 * @vitest-environment happy-dom
 */

import React, {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {CtDataInterface, WitnessInterface} from '@/CtData/CtDataInterface';
import {Changes} from '@/Edition/WitnessDiffCalculator';
import WitnessUpdateDialog from '@/ReactAPM/Pages/EditionComposer/WitnessesPanel/WitnessUpdateDialog';

const {mockDiff} = vi.hoisted(() => ({
  mockDiff: vi.fn(),
}));

vi.mock('@/Edition/WitnessDiffCalculator', () => ({
  WitnessDiffCalculator: class {
    getChangesBetweenWitnesses(...args: unknown[]) {
      return mockDiff(...args);
    }
  },
}));

vi.mock('react-bootstrap', async () => {
  const React = await import('react');
  const Modal: any = ({show, children}: any) => show
    ? React.createElement('section', {role: 'dialog', 'data-testid': 'update-dialog'}, children)
    : null;
  Modal.Header = ({children}: any) => React.createElement('header', null, children);
  Modal.Title = ({children}: any) => React.createElement('h2', null, children);
  Modal.Body = ({children}: any) => React.createElement('div', null, children);
  Modal.Footer = ({children}: any) => React.createElement('footer', null, children);
  return {
    Modal,
    Button: ({children, ...props}: any) => React.createElement('button', props, children),
    Spinner: () => React.createElement('div', {'data-testid': 'spinner'}),
  };
});

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('WitnessUpdateDialog', () => {
  let root: Root;
  let container: HTMLDivElement;
  let getWitnessData: ReturnType<typeof vi.fn<(witnessId: string, automaticNormalizationsApplied: string[]) => Promise<WitnessInterface>>>;
  let applyWitnessUpdate: ReturnType<typeof vi.fn<(witnessIndex: number, changes: Changes, newWitness: WitnessInterface) => Promise<boolean>>>;
  let onClose: ReturnType<typeof vi.fn<() => void>>;

  const ctData = {
    witnesses: [{
      witnessType: 'fullTx',
      ApmWitnessId: 'witness-1',
      timeStamp: '2024-01-01 00:00:00.000000',
      tokens: [{tokenType: 'word', tokenClass: 'transcription', text: 'old'}],
    }],
    witnessTitles: ['Witness A'],
    collationMatrix: [[0]],
    automaticNormalizationsApplied: [],
  } as unknown as CtDataInterface;
  const updateStatus = {
    witnessIndex: 0,
    isUpToDate: false,
    lastVersionTimeStamp: '2025-01-01 00:00:00.000000',
    updatedWitnessId: 'updated-witness',
  };
  const updatedWitness = {
    witnessType: 'fullTx',
    ApmWitnessId: 'witness-1',
    timeStamp: '2025-01-01 00:00:00.000000',
    tokens: [{tokenType: 'word', tokenClass: 'transcription', text: 'new'}],
  } as WitnessInterface;
  const changes = {
    tokenConversionArray: [0],
    nonCtChanges: [],
    ctChanges: [{
      type: 'replace', col: 0,
      currentToken: {text: 'old'},
      newToken: {text: 'new'},
    }],
  } as Changes;

  const renderDialog = (overrides: Partial<React.ComponentProps<typeof WitnessUpdateDialog>> = {}) => {
    root.render(<WitnessUpdateDialog
      ctData={ctData}
      witnessIndex={0}
      updateStatus={updateStatus}
      getWitnessData={getWitnessData}
      applyWitnessUpdate={applyWitnessUpdate}
      onClose={onClose}
      {...overrides}
    />);
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    getWitnessData = vi.fn<(witnessId: string, automaticNormalizationsApplied: string[]) => Promise<WitnessInterface>>()
    .mockResolvedValue(updatedWitness);
    applyWitnessUpdate = vi.fn<(witnessIndex: number, changes: Changes, newWitness: WitnessInterface) => Promise<boolean>>()
    .mockResolvedValue(true);
    onClose = vi.fn<() => void>();
    mockDiff.mockReset().mockReturnValue(changes);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const loadReview = async () => {
    await act(async () => {
      renderDialog();
      await Promise.resolve();
    });
  };

  it('does not nest the loading spinner inside a paragraph', async () => {
    getWitnessData.mockImplementation(() => new Promise(() => {}));

    await act(async () => {
      renderDialog();
      await Promise.resolve();
    });

    const spinner = container.querySelector('[data-testid="spinner"]');
    expect(spinner).not.toBeNull();
    expect(spinner?.closest('p')).toBeNull();
  });

  it('loads the updated witness and displays a safe review with minor-change summaries', async () => {
    const reviewChanges = {
      ...changes,
      nonCtChanges: [{type: 'insert'}],
      ctChanges: [
        {type: 'replace', col: 0, currentToken: {text: '<img src=x onerror=alert(1)>'}, newToken: {text: 'new'}},
        {type: 'replace', col: 1, currentToken: {text: 'same', normalizationSource: 'automaticCollation'},
          newToken: {text: 'same'}},
      ],
    } as Changes;
    mockDiff.mockReturnValue(reviewChanges);

    await loadReview();

    expect(getWitnessData).toHaveBeenCalledWith('updated-witness', []);
    expect(mockDiff).toHaveBeenCalledWith(0, ctData.collationMatrix[0], ctData.witnesses[0], updatedWitness);
    expect(container.textContent).toContain('1. Load New Version ✓');
    expect(container.textContent).toContain('2. Calculate Changes ✓');
    expect(container.textContent).toContain('Accept Changes and Update');
    expect(container.textContent).toContain("'<img src=x onerror=alert(1)>'");
    expect(container.textContent).toContain('Minor changes in the transcription that do not affect the collation table');
    expect(container.textContent).toContain('Minor changes related to normalizations');
    expect(container.querySelector('img')).toBeNull();
  });

  it('keeps cancellation available and does not offer confirmation when loading fails', async () => {
    getWitnessData.mockRejectedValue(new Error('network unavailable'));

    await loadReview();

    expect(container.querySelector('.status-fail')?.textContent).toContain('network unavailable');
    expect(container.textContent).toContain('Cancel');
    expect(container.textContent).not.toContain('Accept Changes and Update');
  });

  it('cancels the dialog without applying the reviewed update', async () => {
    await loadReview();

    await act(async () => {
      Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Cancel')?.click();
    });

    expect(onClose).toHaveBeenCalledOnce();
    expect(applyWitnessUpdate).not.toHaveBeenCalled();
  });

  it('reports calculation failures without showing a successful update', async () => {
    mockDiff.mockImplementation(() => {
      throw new Error('diff failed');
    });

    await loadReview();

    expect(container.textContent).toContain('1. Load New Version ✓');
    expect(container.querySelector('.status-fail')?.textContent).toContain('diff failed');
    expect(container.textContent).toContain('Cancel');
    expect(container.textContent).not.toContain('Done!');
  });

  it('does not close on a failed application and keeps the Done button for success only', async () => {
    applyWitnessUpdate.mockResolvedValue(false);
    await loadReview();

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button')?.click();
      await Promise.resolve();
    });

    expect(applyWitnessUpdate).toHaveBeenCalledOnce();
    expect(container.querySelector('.status-fail')?.textContent).toContain('could not be applied');
    expect(container.textContent).toContain('Cancel');
    expect(container.textContent).not.toContain('Done!');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('prevents duplicate confirmation while applying and closes with Done after success', async () => {
    let resolveApply!: (applied: boolean) => void;
    applyWitnessUpdate.mockImplementation(() => new Promise(resolve => {
      resolveApply = resolve;
    }));
    await loadReview();

    await act(async () => {
      const acceptButton = Array.from(container.querySelectorAll('button'))
      .find(button => button.textContent?.includes('Accept Changes')) as HTMLButtonElement;
      acceptButton.click();
      acceptButton.click();
    });
    expect(applyWitnessUpdate).toHaveBeenCalledOnce();

    await act(async () => resolveApply(true));
    expect(container.textContent).toContain('Done!');

    await act(async () => {
      Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Done!')?.click();
    });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
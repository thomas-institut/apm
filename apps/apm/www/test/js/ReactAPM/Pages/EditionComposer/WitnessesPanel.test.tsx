/**
 * @vitest-environment happy-dom
 */

import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import WitnessesPanel from '@/ReactAPM/Pages/EditionComposer/WitnessesPanel/WitnessesPanel';
import type {EditionWitnessData} from '@/ReactAPM/Pages/EditionComposer/WitnessesPanel/WitnessesPanel';
import * as WitnessType from '@/Witness/WitnessType';

vi.mock('@/ReactAPM/Components/EditableTextField', () => ({
  default: ({text, validator, onConfirm}: {
    text: string,
    validator: (text: string) => true | string,
    onConfirm: (newText: string) => void,
  }) => <div data-testid="editable-siglum" data-text={text} data-valid={String(validator('NEW'))}>
    <button type="button" className="confirm-siglum" onClick={() => onConfirm('NEW')}>Update Siglum</button>
  </div>
}));

vi.mock('@/ReactAPM/Components/NiceToggle/NiceToggle', () => ({
  default: ({isOn, on = 'ON', off = 'OFF', onTitle, offTitle, onClick}: {
    isOn: boolean,
    on?: string,
    off?: string,
    onTitle: string,
    offTitle: string,
    onClick?: (newState: boolean) => void | Promise<void>,
  }) => <button type="button" data-is-on={isOn} title={isOn ? onTitle : offTitle}
                 onClick={() => onClick?.(!isOn)}>{isOn ? on : off}</button>
}));

vi.mock('@/ReactAPM/Components/SiglaGroupsPanel/SiglaGroupsPanel', () => ({
  default: ({sigla}: {sigla: string[]}) => <div data-testid="sigla-groups">{sigla.join(',')}</div>
}));

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const makeWitness = (
  witnessIndex: number,
  position: number,
  siglum: string,
  title: string,
  type: string = WitnessType.FULL_TX,
  excludeFromAutoCriticalApparatus = false,
  includeInAutoMarginalFoliation = false,
): EditionWitnessData => ({
  witnessIndex,
  position,
  type,
  siglum,
  entityId: witnessIndex + 1,
  title,
  timeStamp: '2025-01-01 00:00:00.000000',
  columns: [],
  excludeFromAutoCriticalApparatus,
  includeInAutoMarginalFoliation,
});

describe('EditionComposer WitnessesPanel', () => {
  it('shows witnesses in supplied order and delegates row edits by CtData witness index', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const container = document.getElementById('root')!;
    const root = createRoot(container);
    const onMoveWitness = vi.fn(() => true);
    const onChangeSiglum = vi.fn(() => true);
    const onChangeExcludeFromAutoCriticalApparatus = vi.fn(() => true);
    const onChangeIncludeInAutoMarginalFoliation = vi.fn(() => true);
    const isSiglumValid = vi.fn(() => true as const);

    await act(async () => {
      root.render(<WitnessesPanel
        witnesses={[
          makeWitness(2, 2, 'C', 'Witness C', WitnessType.EDITION, true),
          makeWitness(0, 0, 'A', 'Witness A', WitnessType.FULL_TX, false, true),
          makeWitness(1, 1, 'B', 'Witness B'),
        ]}
        witnessUpdates={[]}
        checkingWitnessUpdates={false}
        lastCheckForWitnessUpdates={null}
        editionWitnessIndex={2}
        sigla={['A', 'B', 'C']}
        siglaGroups={[]}
        isSiglumValid={isSiglumValid}
        isSiglaGroupValid={() => true}
        onMoveWitness={onMoveWitness}
        onChangeSiglum={onChangeSiglum}
        onChangeExcludeFromAutoCriticalApparatus={onChangeExcludeFromAutoCriticalApparatus}
        onChangeIncludeInAutoMarginalFoliation={onChangeIncludeInAutoMarginalFoliation}
        onDeleteSiglaGroup={() => true}
        onChangeSiglaGroup={() => true}
      />);
    });

    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Witness A');
    expect(rows[1].textContent).toContain('Witness B');
    expect((rows[0].querySelector('[aria-label="Move Witness A up"]') as HTMLButtonElement).disabled).toBe(true);
    expect((rows[0].querySelector('[aria-label="Move Witness A down"]') as HTMLButtonElement).disabled).toBe(false);
    expect((rows[1].querySelector('[aria-label="Move Witness B up"]') as HTMLButtonElement).disabled).toBe(false);
    expect((rows[1].querySelector('[aria-label="Move Witness B down"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-testid="sigla-groups"]')?.textContent).toBe('A,B,C');

    await act(async () => {
      (rows[0].querySelector('[aria-label="Move Witness A down"]') as HTMLButtonElement).click();
      (rows[0].querySelector('.confirm-siglum') as HTMLButtonElement).click();
      (rows[0].querySelector('[title="Click to exclude Witness A from the automatic critical apparatus"]') as HTMLButtonElement).click();
      (rows[0].querySelector('[title="Click to exclude Witness A from auto marginal foliation"]') as HTMLButtonElement).click();
    });

    expect(onMoveWitness).toHaveBeenCalledWith(0, 'down');
    expect(onChangeSiglum).toHaveBeenCalledWith(0, 'NEW');
    expect(isSiglumValid).toHaveBeenCalledWith(0, 'NEW');
    expect(onChangeExcludeFromAutoCriticalApparatus).toHaveBeenCalledWith(0, true);
    expect(onChangeIncludeInAutoMarginalFoliation).toHaveBeenCalledWith(0, false);

    await act(async () => root.unmount());
    container.remove();
  });

  it('omits the edition witness from the table', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const container = document.getElementById('root')!;
    const root = createRoot(container);

    await act(async () => {
      root.render(<WitnessesPanel
        witnesses={[
          makeWitness(2, 2, 'C', 'Edition Witness', WitnessType.EDITION),
          makeWitness(0, 0, 'A', 'Witness A'),
          makeWitness(1, 1, 'B', 'Witness B', WitnessType.FULL_TX, true),
        ]}
        witnessUpdates={[]}
        checkingWitnessUpdates={false}
        lastCheckForWitnessUpdates={null}
        editionWitnessIndex={2}
        sigla={['A', 'B', 'C']}
        siglaGroups={[]}
        isSiglumValid={() => true}
        isSiglaGroupValid={() => true}
        onMoveWitness={() => true}
        onChangeSiglum={() => true}
        onChangeExcludeFromAutoCriticalApparatus={() => true}
        onChangeIncludeInAutoMarginalFoliation={() => true}
        onDeleteSiglaGroup={() => true}
        onChangeSiglaGroup={() => true}
      />);
    });

    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(container.textContent).not.toContain('Edition Witness');
    expect(container.textContent).toContain('Crit. App');
    expect(container.textContent).not.toContain('Auto Crit. App.');
    expect(rows[0].textContent).toContain('Witness A');
    expect(rows[1].textContent).toContain('Witness B');
    expect(rows[0].textContent).toContain('AUTO');
    expect(rows[1].textContent).toContain('EXCLUDED');

    await act(async () => root.unmount());
    container.remove();
  });

  it.each([WitnessType.SOURCE, WitnessType.PARTIAL_TX, WitnessType.EDITION])(
    'omits critical apparatus and marginal foliation toggles for %s witnesses',
    async type => {
      document.body.innerHTML = '<div id="root"></div>';
      const container = document.getElementById('root')!;
      const root = createRoot(container);

      await act(async () => {
        root.render(<WitnessesPanel
          witnesses={[
            makeWitness(0, 0, 'F', 'Full text witness'),
            makeWitness(1, 1, 'N', 'Non-full text witness', type),
          ]}
          witnessUpdates={[]}
          checkingWitnessUpdates={false}
          lastCheckForWitnessUpdates={null}
          editionWitnessIndex={null}
          sigla={['F', 'N']}
          siglaGroups={[]}
          isSiglumValid={() => true}
          isSiglaGroupValid={() => true}
          onMoveWitness={() => true}
          onChangeSiglum={() => true}
          onChangeExcludeFromAutoCriticalApparatus={() => true}
          onChangeIncludeInAutoMarginalFoliation={() => true}
          onDeleteSiglaGroup={() => true}
          onChangeSiglaGroup={() => true}
        />);
      });

      const rows = container.querySelectorAll('tbody tr');
      const fullTextRow = Array.from(rows).find(row => row.textContent?.includes('Full text witness'))!;
      const nonFullTextRow = Array.from(rows).find(row => row.textContent?.includes('Non-full text witness'))!;
      expect(fullTextRow.querySelector('[title="Click to exclude Full text witness from the automatic critical apparatus"]')).not.toBeNull();
      expect(fullTextRow.querySelector('[title="Click to include Full text witness in auto marginal foliation"]')).not.toBeNull();
      expect(nonFullTextRow.querySelector('[title*="automatic critical apparatus"]')).toBeNull();
      expect(nonFullTextRow.querySelector('[title*="marginal foliation"]')).toBeNull();

      await act(async () => root.unmount());
      container.remove();
    },
  );
});
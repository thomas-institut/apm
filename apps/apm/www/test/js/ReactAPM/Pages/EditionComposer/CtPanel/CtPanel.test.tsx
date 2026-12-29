/**
 * @vitest-environment happy-dom
 */
import React, {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {fromString} from '@thomas-inst/fmt-text';
import {CtDataInterface, WitnessTokenInterface} from '@/CtData/CtDataInterface.js';
import {EditionComposerHistoryState} from '@/ReactAPM/Pages/EditionComposer/EditionComposer.js';
import {StateTransformAction} from '@/ReactAPM/ToolBox/StateHistory/StateHistory.js';
import {ColumnClearSelectionEvent, ColumnSelectEvent} from '@/pages/common/TableEditor/TableEditor.js';
import * as WitnessTokenClass from '@/Witness/WitnessTokenClass.js';
import * as WitnessTokenType from '@/Witness/WitnessTokenType.js';
import {NormalizerRegister} from '@/pages/common/NormalizerRegister.js';
import {ToLowerCaseNormalizer} from '@/normalizers/TokenNormalizer/ToLowerCaseNormalizer.js';
import CtPanel from '@/ReactAPM/Pages/EditionComposer/CtPanel/CtPanel.js';
import {ShiftCtCellsAction} from '@/ReactAPM/Pages/EditionComposer/Actions/ShiftCtCellsAction.js';
import {
  ApplyAutomaticNormalizationsAction
} from '@/ReactAPM/Pages/EditionComposer/Actions/ApplyAutomaticNormalizationsAction.js';

// @ts-ignore
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function createToken(text: string, tokenClass: string): WitnessTokenInterface {
  return {tokenClass, tokenType: WitnessTokenType.WORD, text, fmtText: fromString(text)};
}

function createCtData(): CtDataInterface {
  return {
    lang: 'en',
    witnesses: [
      {
        witnessType: 'edition',
        ApmWitnessId: 'edition-1',
        tokens: [createToken('foo', WitnessTokenClass.EDITION), createToken('bar', WitnessTokenClass.EDITION)]
      },
      {witnessType: 'source', ApmWitnessId: 'source-1', tokens: []},
      {
        witnessType: 'fullTx',
        ApmWitnessId: 'full-1',
        tokens: [createToken('foo', WitnessTokenClass.FULL_TX), createToken('bar', WitnessTokenClass.FULL_TX)]
      }
    ],
    editionWitnessIndex: 0,
    witnessTitles: ['Edition', 'Source', 'Full text'],
    witnessOrder: [0, 1, 2],
    sigla: ['E', 'S', 'F'],
    siglaGroups: [],
    chunkId: 'chunk-1',
    tableId: 1,
    customApparatuses: [{type: 'criticus', entries: []}],
    schemaVersion: '1.5',
    type: 'edition',
    title: 'Test table',
    collationMatrix: [[0, 1], [-1, -1], [0, -1]],
    groupedColumns: [],
    automaticNormalizationsApplied: [],
    excludeFromAutoCriticalApparatus: [],
    includeInAutoMarginalFoliation: [],
    archived: false
  };
}

describe('CtPanel', () => {
  let container: HTMLElement;
  let root: Root;
  let onAction: ReturnType<typeof vi.fn<(action: StateTransformAction<EditionComposerHistoryState>, name: string) => Promise<boolean>>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    onAction = vi.fn<(action: StateTransformAction<EditionComposerHistoryState>, name: string) => Promise<boolean>>()
    .mockResolvedValue(true);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.removeChild(container);
  });

  const renderPanel = async (
    ctData: CtDataInterface,
    canEdit = true,
    normalizerRegister = new NormalizerRegister(),
    highlightedTokenRange: { from: number; to: number } | null = null,
    mainText: Array<{ editionWitnessTokenIndex: number }> = []
  ) => {
    await act(async () => {
      root.render(<CtPanel ctData={ctData} mainText={mainText as never} canEdit={canEdit}
                           apparatuses={ctData.customApparatuses}
                           highlightedTokenRange={highlightedTokenRange}
                           normalizerRegister={normalizerRegister} onAction={onAction}
                           onEditApparatusEntry={() => {
                           }}/>);
    });
  };

  const getModeOption = (label: string): HTMLElement => {
    const option = [...container.querySelectorAll<HTMLElement>('.multi-toggle .mt-option')]
    .find((element) => element.textContent === label);
    if (option === undefined) {
      throw new Error(`Could not find mode option: ${label}`);
    }
    return option;
  };

  const getToolbarControlByTitle = (title: string): Element => {
    const titledControl = [...container.querySelectorAll('[title]')]
    .find((element) => element.getAttribute('title') === title);
    const iconTitle = [...container.querySelectorAll('svg > title')]
    .find((element) => element.textContent === title);
    const control = titledControl ?? iconTitle?.parentElement;
    if (control === undefined || control === null) {
      throw new Error(`Could not find toolbar control: ${title}`);
    }
    return control;
  };

  it('highlights the collation columns for the selected main-text range', async () => {
    const mainText = [{editionWitnessTokenIndex: 0}, {editionWitnessTokenIndex: 1}];
    await renderPanel(createCtData(), true, new NormalizerRegister(), {from: 0, to: 1}, mainText);

    expect(container.querySelectorAll('th.highlight')).toHaveLength(2);
    expect(container.querySelector('th.te-col-0')?.classList.contains('highlight')).toBe(true);
    expect(container.querySelector('th.te-col-1')?.classList.contains('highlight')).toBe(true);
  });

  it('clears the collation column highlight when the selected range is cleared', async () => {
    const ctData = createCtData();
    const mainText = [{editionWitnessTokenIndex: 0}, {editionWitnessTokenIndex: 1}];
    await renderPanel(ctData, true, new NormalizerRegister(), {from: 0, to: 1}, mainText);
    await renderPanel(ctData, true, new NormalizerRegister(), null, mainText);

    expect(container.querySelectorAll('th.highlight')).toHaveLength(0);
  });

  it('marks selected column headers and updates them when the selection changes or the table redraws', async () => {
    const ctData = createCtData();
    await renderPanel(ctData);
    await act(async () => getModeOption('Group').click());
    const table = container.querySelector('.ct-table-editor');

    await act(async () => table?.dispatchEvent(new CustomEvent(ColumnSelectEvent, {
      detail: {from: 0, to: 1},
      bubbles: true
    })));
    expect(container.querySelectorAll('th.selected')).toHaveLength(2);

    await act(async () => table?.dispatchEvent(new CustomEvent(ColumnSelectEvent, {
      detail: {from: 1, to: 1},
      bubbles: true
    })));
    expect(container.querySelectorAll('th.selected')).toHaveLength(1);
    expect(container.querySelector('th.te-col-1')?.classList.contains('selected')).toBe(true);

    await renderPanel({...ctData});
    expect(container.querySelectorAll('th.selected')).toHaveLength(1);
    expect(container.querySelector('th.te-col-1')?.classList.contains('selected')).toBe(true);

    await act(async () => table?.dispatchEvent(new CustomEvent(ColumnClearSelectionEvent, {bubbles: true})));
    expect(container.querySelectorAll('th.selected')).toHaveLength(0);
  });

  it.each([
    {name: 'single-column selection from the left', initialColumns: [2], replacementColumn: 0, adjacentColumn: 1},
    {name: 'single-column selection from the right', initialColumns: [2], replacementColumn: 4, adjacentColumn: 3},
    {name: 'multi-column selection from the left', initialColumns: [2, 3], replacementColumn: 0, adjacentColumn: 1},
    {name: 'multi-column selection from the right', initialColumns: [1, 2], replacementColumn: 4, adjacentColumn: 3}
  ])('starts a new selection after a non-adjacent click ($name)', async ({
                                                                           initialColumns,
                                                                           replacementColumn,
                                                                           adjacentColumn
                                                                         }) => {
    const ctData = createCtData();
    const editionTokens = ctData.witnesses[0].tokens;
    const fullTextTokens = ctData.witnesses[2].tokens;
    ctData.witnesses[0].tokens = [...editionTokens, ...[2, 3, 4].map((index) => createToken(`edition-${index}`, WitnessTokenClass.EDITION))];
    ctData.witnesses[2].tokens = [...fullTextTokens, ...[2, 3, 4].map((index) => createToken(`full-${index}`, WitnessTokenClass.FULL_TX))];
    ctData.collationMatrix = [[0, 1, 2, 3, 4], [-1, -1, -1, -1, -1], [0, 1, 2, 3, 4]];
    await renderPanel(ctData);
    await act(async () => getModeOption('Group').click());

    const clickColumn = async (column: number) => {
      await act(async () => container.querySelector<HTMLElement>(`th.te-col-${column}`)?.click());
    };
    const expectSelectedColumns = (columns: number[]) => {
      expect([...container.querySelectorAll<HTMLElement>('th.selected')]
      .map((header) => Number(header.className.match(/te-col-(\d+)/)?.[1]))
      .sort((left, right) => left - right)).toEqual(columns);
    };

    for (const column of initialColumns) {
      await clickColumn(column);
    }
    expectSelectedColumns(initialColumns);

    await clickColumn(replacementColumn);
    expectSelectedColumns([replacementColumn]);

    await clickColumn(adjacentColumn);
    expectSelectedColumns([Math.min(replacementColumn, adjacentColumn), Math.max(replacementColumn, adjacentColumn)]);

    await clickColumn(adjacentColumn);
    expectSelectedColumns([replacementColumn]);

    await clickColumn(replacementColumn);
    expectSelectedColumns([]);
  });

  it('keeps the collation column highlight when the panel becomes active', async () => {
    const ctData = createCtData();
    const mainText = [{editionWitnessTokenIndex: 0}, {editionWitnessTokenIndex: 1}];
    for (const active of [false, true]) {
      await act(async () => {
        root.render(<CtPanel ctData={ctData} mainText={mainText as never} canEdit={true} active={active}
                             apparatuses={ctData.customApparatuses}
                             highlightedTokenRange={{from: 0, to: 1}}
                             normalizerRegister={new NormalizerRegister()} onAction={onAction}
                             onEditApparatusEntry={() => {
                             }}/>);
      });
    }

    expect(container.querySelectorAll('th.highlight')).toHaveLength(2);
  });

  it('does not highlight columns when a range token is not in the collation table', async () => {
    const mainText = [{editionWitnessTokenIndex: 0}, {editionWitnessTokenIndex: 2}];
    await renderPanel(createCtData(), true, new NormalizerRegister(), {from: 0, to: 1}, mainText);

    expect(container.querySelectorAll('th.highlight')).toHaveLength(0);
  });

  it('dispatches a shift as one history action', async () => {
    await renderPanel(createCtData());
    const moveOption = getModeOption('Move');
    await act(async () => moveOption.click());
    await act(async () => container.querySelector<HTMLElement>('.move-cell-right-button')?.click());

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toBeInstanceOf(ShiftCtCellsAction);
    expect(onAction.mock.calls[0][1]).toBe('Shift cell right');
  });

  it('keeps the selected edit mode after actions temporarily disable editing', async () => {
    const ctData = createCtData();
    await renderPanel(ctData);
    const moveOption = getModeOption('Move');
    await act(async () => moveOption.click());
    await act(async () => container.querySelector<HTMLElement>('.move-cell-right-button')?.click());

    await renderPanel(ctData, false);
    await renderPanel(ctData);

    const currentMoveOption = getModeOption('Move');
    expect(currentMoveOption.classList.contains('mt-selected')).toBe(true);
    expect(container.querySelector('.move-cell-right-button')).not.toBeNull();

    const groupOption = getModeOption('Group');
    await act(async () => groupOption.click());
    await act(async () => container.querySelector<HTMLElement>('.link-button-0')?.click());

    await renderPanel(ctData, false);
    await renderPanel(ctData);

    const currentGroupOption = getModeOption('Group');
    expect(currentGroupOption.classList.contains('mt-selected')).toBe(true);
    expect(container.querySelector('.link-button-0')).not.toBeNull();
  });

  it('disables edit modes and does not dispatch edits when editing is unavailable', async () => {
    await renderPanel(createCtData(), false);
    const moveOption = getModeOption('Move');
    const groupOption = getModeOption('Group');

    expect(moveOption.classList.contains('mt-disabled')).toBe(true);
    expect(groupOption.classList.contains('mt-disabled')).toBe(true);
    await act(async () => moveOption.click());
    await act(async () => groupOption.click());

    expect(getModeOption('Search').classList.contains('mt-selected')).toBe(true);
    expect(container.querySelector('.move-cell-right-button')).toBeNull();
    expect(container.querySelector('.link-button-0')).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it('highlights search matches and generates a CSV download link', async () => {
    await renderPanel(createCtData());
    const searchInput = container.querySelector<HTMLInputElement>('input[type="search"]');
    expect(searchInput).not.toBeNull();
    if (searchInput === null) {
      return;
    }
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(searchInput, 'foo');
      searchInput.dispatchEvent(new Event('input', {bubbles: true}));
      searchInput.dispatchEvent(new Event('change', {bubbles: true}));
    });

    expect(container.querySelectorAll('td.search-match').length).toBeGreaterThan(0);
    const csvLink = container.querySelector<HTMLAnchorElement>('.ct-export-csv');
    expect(csvLink?.href).toContain('data:text/csv');
    expect(csvLink?.download).toBe('ApmCollationTable.csv');
  });

  it('redraws the existing editor when the ctData prop changes', async () => {
    const firstCtData = createCtData();
    await renderPanel(firstCtData);
    const editor = container.querySelector('.ct-table-editor');
    expect(editor?.textContent).toContain('foo');

    const changedCtData = structuredClone(firstCtData);
    changedCtData.witnesses[0].tokens[0].text = 'changed';
    changedCtData.witnesses[0].tokens[0].fmtText = fromString('changed');
    await renderPanel(changedCtData);

    expect(container.querySelector('.ct-table-editor')).toBe(editor);
    expect(editor?.textContent).toContain('changed');
  });

  it('sets the table wrapper direction class from the language', async () => {
    const ctData = createCtData();
    await renderPanel(ctData);

    const editor = container.querySelector('.ct-table-editor');
    expect(editor?.classList.contains('ltrtext')).toBe(true);

    for (const lang of ['ar', 'he']) {
      await renderPanel({...ctData, lang});

      expect(editor?.classList.contains('rtltext')).toBe(true);
      expect(editor?.classList.contains('ltrtext')).toBe(false);
    }
  });

  it('shows non-normalized text in the table and CSV when normalizations are applied', async () => {
    const ctData = createCtData();
    ctData.automaticNormalizationsApplied = ['lower'];
    ctData.witnesses[2].tokens[0].normalizedText = 'NORMALIZED';
    ctData.witnesses[2].tokens[0].sourceItems = [{index: 0, charRange: {from: 0, to: 2}}];
    await renderPanel(ctData);

    expect(container.querySelector('.ct-table-editor')?.textContent).not.toContain('NORMALIZED');
    expect(container.querySelector('.ct-table-editor')?.textContent).toContain('foo');
    expect(container.querySelector<HTMLAnchorElement>('.ct-export-csv')?.href).not.toContain('NORMALIZED');
  });

  it('opens the apparatus editor for the main-text range of selected columns', async () => {
    const onEditApparatusEntry = vi.fn();
    const mainText = [
      {editionWitnessTokenIndex: 0},
      {editionWitnessTokenIndex: 1}
    ];
    await act(async () => {
      root.render(<CtPanel ctData={createCtData()} mainText={mainText as never}
                           apparatuses={createCtData().customApparatuses}
                           canEdit normalizerRegister={new NormalizerRegister()} onAction={onAction}
                           onEditApparatusEntry={onEditApparatusEntry}/>);
    });
    await act(async () => getModeOption('Group').click());
    const table = container.querySelector('.ct-table-editor');
    await act(async () => table?.dispatchEvent(new CustomEvent(ColumnSelectEvent, {
      detail: {from: 0, to: 1},
      bubbles: true
    })));
    const dropdownToggle = container.querySelector<HTMLButtonElement>('[aria-label="Add apparatus entry"]');
    expect(dropdownToggle?.disabled).toBe(false);
    await act(async () => dropdownToggle?.click());
    const apparatusItem = [...container.querySelectorAll<HTMLButtonElement>('.dropdown-item')]
    .find((button) => button.textContent?.trim() === 'criticus');
    await act(async () => apparatusItem?.click());

    expect(onEditApparatusEntry).toHaveBeenCalledWith(0, {from: 0, to: 1});
  });

  it('shows token popovers while enabled and closes them when toggled off', async () => {
    await renderPanel(createCtData());
    const editionCell = container.querySelector<HTMLElement>('td.te-cell');
    expect(editionCell).not.toBeNull();
    await act(async () => editionCell?.dispatchEvent(new MouseEvent('mouseover', {bubbles: true})));

    expect(document.body.querySelector('.ct-token-popover')?.textContent).toContain('foo');
    const popoversToggle = getToolbarControlByTitle('Turn off popovers');
    await act(async () => popoversToggle.dispatchEvent(new MouseEvent('click', {bubbles: true})));
    expect(document.body.querySelector('.ct-token-popover')).toBeNull();
  });

  it('applies and changes normalization settings, with an empty selection turning them off', async () => {
    const normalizerRegister = new NormalizerRegister();
    normalizerRegister.registerNormalizer('lower', new ToLowerCaseNormalizer(), {
      label: 'Ignore letter case',
      help: 'Match uppercase and lowercase forms'
    });
    const ctData = createCtData();
    await renderPanel(ctData, true, normalizerRegister);

    const normalizationsToggle = getToolbarControlByTitle('Turn on normalizations');
    await act(async () => normalizationsToggle.dispatchEvent(new MouseEvent('click', {bubbles: true})));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toBeInstanceOf(ApplyAutomaticNormalizationsAction);
    expect(onAction.mock.calls[0][1]).toBe('Apply automatic normalizations');

    const activeCtData = structuredClone(ctData);
    activeCtData.automaticNormalizationsApplied = ['lower'];
    await renderPanel(activeCtData, true, normalizerRegister);
    const settingsButton = getToolbarControlByTitle('Normalization settings');
    await act(async () => settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true})));
    const normalizerCheckbox = document.body.querySelector<HTMLInputElement>('#ct-normalizer-lower');
    expect(normalizerCheckbox?.checked).toBe(true);
    await act(async () => normalizerCheckbox?.click());
    const applyButton = [...document.body.querySelectorAll<HTMLButtonElement>('button')]
    .find((button) => button.textContent?.trim() === 'Apply');
    await act(async () => applyButton?.click());

    expect(onAction).toHaveBeenCalledTimes(2);
    expect(onAction.mock.calls[1][0]).toBeInstanceOf(ApplyAutomaticNormalizationsAction);
    expect(onAction.mock.calls[1][1]).toBe('Turn off automatic normalizations');
  });
});
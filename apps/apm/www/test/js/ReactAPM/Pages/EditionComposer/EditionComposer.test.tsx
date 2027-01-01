/**
 * @vitest-environment happy-dom
 */

import React, {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import EditionComposer from '@/ReactAPM/Pages/EditionComposer/EditionComposer';
import {AppContext, AppContextProps} from '@/ReactAPM/App';
import {StateHistory} from '@/ReactAPM/ToolBox/StateHistory/StateHistory';
import type {ApmApiClient} from '@/Api/ApmApiClient';
import {OperationalError, ValidationError} from '@/lib/Error/SystemError';

interface MockEditionResponse {
  ctData: {
    tableId: number,
    title: string,
    archived: boolean,
    sigla: string[],
    lang: string,
    chunkId: string,
    witnesses: any[],
    witnessTitles: string[],
    witnessOrder: number[],
    siglaGroups: {siglum: string, witnesses: number[]}[],
    excludeFromAutoCriticalApparatus: number[],
    includeInAutoMarginalFoliation: number[],
    type: 'edition',
  };
  versions: never[];
  isLatestVersion: boolean;
  timeStamp: string;
}

const {mockRouteParams, mockApiClient, mockApparatuses, mockWitnessDiff} = vi.hoisted(() => ({
  mockRouteParams: {id: '1', version: 'v1' as string | undefined},
  mockApparatuses: [] as {type: string, entries: never[]}[],
  mockApiClient: {
    getSingleChunkData: vi.fn<(tableId: number, version: string) => Promise<MockEditionResponse>>(),
    checkWitnessUpdates: vi.fn<ApmApiClient['checkWitnessUpdates']>(),
    getWitness: vi.fn<ApmApiClient['getWitness']>(),
    getEntityIdForDocId: vi.fn<ApmApiClient['getEntityIdForDocId']>(),
  },
  mockWitnessDiff: vi.fn(),
}));

vi.mock('react-router', () => ({
  useParams: () => mockRouteParams,
}));

vi.mock('@/CtData/CtData', () => ({
  CtData: {
    getCleanAndUpdatedCtData: (ctData: unknown) => ctData,
    updateTitle: (ctData: {title: string}, newTitle: string) => {
      ctData.title = newTitle;
      return ctData;
    },
    applyNormalizationsToWitnessTokens: (tokens: unknown[]) => tokens,
    getColumnsForWitness: () => [],
    updateWitness: (ctData: {witnesses: unknown[]}, witnessIndex: number, _changes: unknown, newWitness: unknown) => {
      ctData.witnesses[witnessIndex] = newWitness;
      return ctData;
    },
  },
}));

vi.mock('@/Edition/WitnessDiffCalculator', () => ({
  WitnessDiffCalculator: class {
    getChangesBetweenWitnesses(...args: unknown[]) {
      return mockWitnessDiff(...args);
    }
  },
}));

vi.mock('@/Edition/EditionGenerator/CtDataEditionGenerator', () => ({
  CtDataEditionGenerator: class {
    constructor(private readonly options: {ctData: {title: string}}) {}

    generateEdition() {
      return {mainText: this.options.ctData.title, apparatuses: mockApparatuses};
    }
  },
}));

vi.mock('@/ReactAPM/Components/PanelUI/PanelSpec', () => ({
  panelsFromSpecs: (specs: {panel: string, key: string, title: string, tabDescription?: string,
    tabClassName?: string, className?: string, expandable?: boolean, closable?: boolean,
    content: React.ReactElement}[], panel: string) =>
    specs.filter(spec => spec.panel === panel).map(spec => React.cloneElement(spec.content, {
      key: spec.key,
      tabKey: spec.key,
      tabTitle: spec.title,
      tabDescription: spec.tabDescription,
      tabClassName: spec.tabClassName,
      className: spec.className ?? '',
      expandable: spec.expandable ?? false,
      closable: spec.closable ?? false,
    })),
}));

vi.mock('@/ReactAPM/Components/PanelUI/SplitPanels', () => ({
  default: ({children, direction}: {children: React.ReactNode, direction: 'horizontal' | 'vertical'}) =>
    <div data-testid="split-panels" data-direction={direction}>{children}</div>,
}));

vi.mock('@/ReactAPM/Components/PanelUI/TabPanel', () => ({
  default: ({children, activeTabKey, onClickTab, onClickExpand}: {
    children: React.ReactNode,
    activeTabKey: string | null,
    onClickTab?: (tabKey: string) => void,
    onClickExpand?: (tabKey: string) => void,
  }) => {
    const tabs = React.Children.toArray(children) as React.ReactElement<{
      tabKey: string,
      tabTitle: string,
      expandable: boolean,
    }>[];
    const selectedTab = activeTabKey ?? tabs[0]?.props.tabKey;
    return <div data-testid="tab-panel" data-active-tab={selectedTab}>
      {tabs.map(tab => <div key={tab.props.tabKey} data-tab-key={tab.props.tabKey}
                            data-expandable={tab.props.expandable}>
        {tab.props.expandable && selectedTab === tab.props.tabKey &&
          <button data-testid={`expand-${tab.props.tabKey}`} onClick={() => onClickExpand?.(tab.props.tabKey)}>
            Expand {tab.props.tabTitle}
          </button>}
      </div>)}
      <button onClick={() => onClickTab?.('cTable')}>Select Collation</button>
      <button onClick={() => onClickTab?.('preview')}>Select Preview</button>
      <button className="apparatus-tab" onClick={() => onClickTab?.('apparatus-critical')}>Select Critical</button>
      <button className="apparatus-tab" onClick={() => onClickTab?.('apparatus-marginal')}>Select Marginal</button>
      {children}
    </div>;
  },
}));

vi.mock('@/ReactAPM/Components/StatusPage/StatusPage', () => ({
  StatusPage: ({children}: {children: React.ReactNode}) => <div>{children}</div>,
}));

vi.mock('@/ReactAPM/Components/ApmLogo/ApmLogo', () => ({default: () => null}));
vi.mock('@/ReactAPM/Components/EditableTextField', () => ({
  default: ({text, disabled, onConfirm, validator}: {
    text: string,
    disabled?: boolean,
    onConfirm: (newText: string) => void,
    validator?: (text: string) => true | string,
  }) => <>
    <h1 data-testid="edition-title" data-disabled={disabled ?? false}>{text}</h1>
    <button data-testid="confirm-title-edit" disabled={disabled} onClick={() => onConfirm('Edited title')}>Edit title</button>
    <button data-testid="invalid-title-edit" disabled={disabled} onClick={() => {
      if (validator?.('   ') === true) {
        onConfirm('   ');
      }
    }}>Invalid title</button>
  </>,
}));
vi.mock('@/ReactAPM/Components/SessionPanel/SessionPanel', () => ({
  default: ({history, onGoTo}: {
    history: {getHistory: () => {actionDescription: string}[]},
    onGoTo: (index: number) => void,
  }) => <div data-testid="session-panel">
    {history.getHistory().map((item, index) => <button key={index} data-testid={`session-state-${index}`}
                                                       onClick={() => onGoTo(index)}>{item.actionDescription}</button>)}
  </div>,
}));
vi.mock('@/ReactAPM/Components/BugWarningButton', () => ({
  default: ({foundBugDescription}: {foundBugDescription: string}) =>
    <div data-testid="bug-warning">{foundBugDescription}</div>,
}));
vi.mock('@/ReactAPM/Pages/EditionComposer/MainTextPanel/MainTextPanel', () => ({
  default: ({selectedTokenRange, apparatuses, activeApparatusIndex, sigla, canEdit, onHoverApparatusEntries,
    className, tabKey, mainText}: {
    selectedTokenRange?: {from: number, to: number} | null,
    apparatuses: {type: string, entries: never[]}[],
    activeApparatusIndex: number | null,
    sigla: string[],
    canEdit: boolean,
    onHoverApparatusEntries: (entries: {apparatusIndex: number, entryIndex: number}[] | null) => void,
    className?: string,
    tabKey?: string,
    mainText: string,
  }) => <div data-testid="main-text-panel" data-panel-class={className} data-tab-key={tabKey}
            data-main-text={mainText}>
    <div data-testid="main-text-selection" data-from={selectedTokenRange?.from ?? ''}
         data-to={selectedTokenRange?.to ?? ''} data-can-edit={canEdit}
         data-apparatus-count={apparatuses.length} data-active-apparatus-index={activeApparatusIndex ?? ''}
         data-sigla-count={sigla.length}/>
    <button data-testid="main-text-hover" onMouseEnter={() => onHoverApparatusEntries([
      {apparatusIndex: 0, entryIndex: 0}, {apparatusIndex: 1, entryIndex: 0}
    ])} onMouseLeave={() => onHoverApparatusEntries(null)}>Hover apparatus entries</button>
  </div>
}));
vi.mock('@/ReactAPM/Pages/EditionComposer/WitnessesPanel/WitnessesPanel', () => ({
  default: ({witnessUpdates, onRequestWitnessUpdate}: {
    witnessUpdates: {witnessIndex: number}[] | null,
    onRequestWitnessUpdate: (witnessIndex: number) => void,
  }) => <div data-testid="witnesses-panel">
    {witnessUpdates?.map(update => <button key={update.witnessIndex} data-testid="witness-update"
                                           onClick={() => onRequestWitnessUpdate(update.witnessIndex)}>Update</button>)}
  </div>,
}));
vi.mock('@/ReactAPM/Pages/EditionComposer/CtPanel/CtPanel', () => ({
  default: ({highlightedTokenRange, className, tabKey}: {
    highlightedTokenRange?: {from: number, to: number} | null,
    className?: string,
    tabKey?: string,
  }) =>
    <div data-testid="ct-selection" data-from={highlightedTokenRange?.from ?? ''}
         data-to={highlightedTokenRange?.to ?? ''} data-panel-class={className} data-tab-key={tabKey}/>,
}));
vi.mock('@/ReactAPM/Pages/EditionComposer/ApparatusPanel/ApparatusPanel', () => ({
  ApparatusPanel: ({apparatus, selectedLemmaIndex, hoveredEntryIndices = [], onSelectLemma}: {
    apparatus: {type: string},
    selectedLemmaIndex: number | null,
    hoveredEntryIndices?: number[],
    onSelectLemma: (selection: {entryIndex: number, range: {from: number, to: number}}) => void,
  }) => <div>
    <button className="lemma" data-testid={`${apparatus.type}-lemma`}
            onClick={() => onSelectLemma({entryIndex: 0, range: {from: apparatus.type === 'critical' ? 2 : 5,
                                                                   to: apparatus.type === 'critical' ? 2 : 5}})}>
      Select lemma
    </button>
    <span data-testid={`${apparatus.type}-selected-lemma`}>{selectedLemmaIndex ?? ''}</span>
    <span data-testid={`${apparatus.type}-hovered-entries`}>{hoveredEntryIndices.join(',')}</span>
  </div>,
}));
vi.mock('@/ReactAPM/Pages/EditionComposer/AdminPanel/AdminPanel', () => ({
  default: ({tableId, versionTimeStamp, loadingNewVersion}: {tableId: number, versionTimeStamp: string, loadingNewVersion: boolean}) =>
    <div data-testid="edition-admin" data-loading-new-version={loadingNewVersion}>{tableId}:{versionTimeStamp}</div>,
}));
vi.mock('@/ReactAPM/Components/PreviewPanel/PreviewPanel', () => ({
  default: ({edition}: {edition: {mainText: string}}) => <div data-testid="edition-preview">{edition.mainText}</div>,
}));
vi.mock('react-bootstrap', async () => {
  const {default: Popover} = await import('react-bootstrap/Popover');
  const Modal: any = ({show, children}: any) => show ? <div role="dialog">{children}</div> : null;
  const FormControl = ({as, ...props}: any) => as === 'textarea' ? <textarea {...props}/> : <input {...props}/>;
  const OverlayTrigger = ({children, overlay, show, trigger, onToggle, ...inheritedChildProps}: any) => {
    const [uncontrolledShow, setUncontrolledShow] = React.useState(false);
    const visible = show ?? uncontrolledShow;
    const childProps = {...inheritedChildProps};
    if (trigger?.includes('hover')) {
      childProps.onMouseEnter = () => {
        inheritedChildProps.onMouseEnter?.();
        if (show === undefined) {
          setUncontrolledShow(true);
        }
        onToggle?.(true);
      };
      childProps.onMouseLeave = () => {
        inheritedChildProps.onMouseLeave?.();
        if (show === undefined) {
          setUncontrolledShow(false);
        }
        onToggle?.(false);
      };
    }
    if (trigger?.includes('click')) {
      childProps.onClick = (event: React.MouseEvent) => {
        children.props.onClick?.(event);
        if (show === undefined) {
          setUncontrolledShow(!visible);
        }
        onToggle?.(!visible);
      };
    }
    delete childProps.rootClose;
    return <>{React.cloneElement(children, childProps)}{visible && overlay}</>;
  };
  Modal.Header = ({children}: any) => <header>{children}</header>;
  Modal.Title = ({children}: any) => <h2>{children}</h2>;
  Modal.Body = ({children}: any) => <div>{children}</div>;
  Modal.Footer = ({children}: any) => <footer>{children}</footer>;
  return {
    Modal,
    Form: {Control: FormControl},
    OverlayTrigger,
    Popover,
    Spinner: () => <span data-testid="spinner"/>,
    Button: ({children, ...props}: any) => <button {...props}>{children}</button>,
  };
});
vi.mock('react-bootstrap/Popover', () => {
  const Popover: any = ({children, className}: any) => <div className={className}>{children}</div>;
  Popover.Header = ({children}: any) => <div>{children}</div>;
  Popover.Body = ({children}: any) => <div>{children}</div>;
  return {default: Popover};
});
vi.mock('react-bootstrap/Overlay', () => ({
  default: ({children, show}: {children: React.ReactNode, show: boolean}) => show ? children : null,
}));
vi.mock('@/ReactAPM/ToolBox/NextTick', () => ({
  nextTick: vi.fn().mockResolvedValue(undefined),
}));

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('EditionComposer version changes', () => {
  let root: Root;
  let container: HTMLDivElement;

  const makeResult = (tableId: number, version: string): MockEditionResponse => ({
    ctData: {
      tableId,
      title: `Edition ${tableId} ${version}`,
      archived: false,
      sigla: [],
      lang: 'en',
      chunkId: `chunk-${tableId}`,
      witnesses: [],
      witnessTitles: [],
      witnessOrder: [],
      siglaGroups: [],
      excludeFromAutoCriticalApparatus: [],
      includeInAutoMarginalFoliation: [],
      type: 'edition',
    },
    versions: [],
    isLatestVersion: true,
    timeStamp: version,
  });

  const makeWitnessResult = (tableId: number, version: string, witnessId: string): MockEditionResponse => {
    const result = makeResult(tableId, version);
    result.ctData.sigla = ['A'];
    result.ctData.witnesses = [{
      witnessType: 'fullTx',
      ApmWitnessId: witnessId,
      docId: 1,
      timeStamp: '2024-01-01 00:00:00.000000',
      tokens: [{tokenType: 'word', tokenClass: 'transcription', text: 'old'}],
    }];
    result.ctData.witnessTitles = ['Witness A'];
    result.ctData.witnessOrder = [0];
    Object.assign(result.ctData, {
      collationMatrix: [[0]],
      groupedColumns: [],
      automaticNormalizationsApplied: [],
      customApparatuses: [],
      schemaVersion: '1.5',
      archived: false,
    });
    return result;
  };

  const renderComposer = () => root.render(
    <AppContext.Provider value={{apiClient: mockApiClient} as unknown as AppContextProps}>
      <EditionComposer/>
    </AppContext.Provider>,
  );

  const setDescriptionValue = (textarea: HTMLTextAreaElement, value: string) => {
    const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
    valueSetter?.call(textarea, value);
    textarea.dispatchEvent(new Event('input', {bubbles: true}));
  };

  const clickSaveIcon = (icon: HTMLElement) => {
    icon.dispatchEvent(new MouseEvent('click', {bubbles: true}));
  };

  beforeEach(() => {
    mockRouteParams.id = '1';
    mockRouteParams.version = 'v1';
    mockApparatuses.length = 0;
    mockApiClient.getSingleChunkData.mockReset();
    mockApiClient.getSingleChunkData.mockImplementation(async (tableId, version) => makeResult(tableId, version));
    mockApiClient.checkWitnessUpdates.mockReset();
    mockApiClient.checkWitnessUpdates.mockResolvedValue({status: 'OK', message: '', timeStamp: '', witnesses: []});
    mockApiClient.getWitness.mockReset();
    mockApiClient.getEntityIdForDocId.mockReset().mockResolvedValue(1);
    mockWitnessDiff.mockReset().mockReturnValue({
      tokenConversionArray: [0],
      nonCtChanges: [],
      ctChanges: [{type: 'replace', col: 0, currentToken: {text: 'old'}, newToken: {text: 'new'}}],
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('keeps the current editor visible and tabs selected until a new version loads', async () => {
    await act(async () => renderComposer());
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenCalledTimes(1);
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith([]);

    const tabPanels = container.querySelectorAll<HTMLElement>('[data-testid="tab-panel"]');
    const selectCollation = Array.from(tabPanels[0].querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent === 'Select Collation')!;
    const selectPreview = Array.from(tabPanels[1].querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent === 'Select Preview')!;
    await act(async () => {
      selectCollation.click();
      selectPreview.click();
    });
    expect(tabPanels[0].dataset.activeTab).toBe('cTable');
    expect(tabPanels[1].dataset.activeTab).toBe('preview');

    let resolveNewVersion!: (result: MockEditionResponse) => void;
    mockApiClient.getSingleChunkData.mockImplementation((tableId, version) => version === 'v2'
      ? new Promise(resolve => {
        resolveNewVersion = resolve;
      })
      : Promise.resolve(makeResult(tableId, version)));

    await act(async () => {
      mockRouteParams.version = 'v2';
      renderComposer();
    });

    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 1 v1');
    expect(container.querySelector('[data-testid="edition-title"]')?.getAttribute('data-disabled')).toBe('true');
    expect(container.querySelector('[data-testid="edition-preview"]')?.textContent).toBe('Edition 1 v1');
    expect(container.querySelector('.version-loading')?.textContent).toContain('Loading data...');
    expect(container.querySelector('.version-loading [data-testid="spinner"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="edition-admin"]')?.getAttribute('data-loading-new-version')).toBe('true');
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-can-edit')).toBe('false');
    expect(tabPanels[0].dataset.activeTab).toBe('cTable');
    expect(tabPanels[1].dataset.activeTab).toBe('preview');
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveNewVersion(makeResult(1, 'v2'));
    });

    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 1 v2');
    expect(container.querySelector('[data-testid="edition-title"]')?.getAttribute('data-disabled')).toBe('false');
    expect(container.querySelector('[data-testid="edition-preview"]')?.textContent).toBe('Edition 1 v2');
    expect(container.querySelector('.version-loading')).toBeNull();
    expect(tabPanels[0].dataset.activeTab).toBe('cTable');
    expect(tabPanels[1].dataset.activeTab).toBe('preview');
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenCalledTimes(2);
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith([]);
  });

  it.each([false, true])('changes layout orientation without editing the edition (archived: %s)', async (archived) => {
    const result = makeResult(1, 'v1');
    result.ctData.archived = archived;
    mockApiClient.getSingleChunkData.mockResolvedValue(result);
    await act(async () => renderComposer());

    const splitPanels = container.querySelector<HTMLElement>('[data-testid="split-panels"]')!;
    const settingsButton = container.querySelector<HTMLElement>('[aria-label="Settings"]')!;
    expect(splitPanels.dataset.direction).toBe('vertical');
    expect(container.querySelector('.settings-popover')).toBeNull();

    await act(async () => {
      settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    const popover = container.querySelector<HTMLElement>('.settings-popover')!;
    expect(popover.textContent).toContain('Editor Settings');
    expect(popover.querySelectorAll('.setting-item')).toHaveLength(1);
    expect(popover.querySelector('.label')?.textContent).toBe('Layout Orientation');
    expect(popover.querySelector('.mt-selected')?.textContent).toBe('Vertical');
    const options = popover.querySelectorAll<HTMLElement>('.mt-option');

    await act(async () => options[1].click());
    expect(splitPanels.dataset.direction).toBe('horizontal');
    expect(popover.querySelector('.mt-selected')?.textContent).toBe('Horizontal');

    await act(async () => {
      settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(container.querySelector('.settings-popover')).toBeNull();
    expect(splitPanels.dataset.direction).toBe('horizontal');
    await act(async () => {
      settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(container.querySelector('.settings-popover .mt-selected')?.textContent).toBe('Horizontal');

    await act(async () => container.querySelector<HTMLElement>('.settings-popover .mt-option')!.click());
    expect(splitPanels.dataset.direction).toBe('vertical');
    expect(container.querySelector('.settings-popover .mt-selected')?.textContent).toBe('Vertical');
    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 1 v1');
    expect(container.querySelector('[data-testid="session-state-1"]')).toBeNull();
    expect(container.querySelector<HTMLElement>('.controls .icon-btn')?.className).toContain('disabled');
  });

  it('expands only Main Text and Collation and restores the split layout after collapse', async () => {
    await act(async () => renderComposer());

    const expandableTabs = container.querySelectorAll<HTMLElement>('[data-expandable="true"]');
    expect(Array.from(expandableTabs).map(tab => tab.dataset.tabKey)).toEqual([
      'mainText', 'cTable',
    ]);
    expect(container.querySelector('[data-testid="expand-mainText"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="expand-cTable"]')).toBeNull();

    const settingsButton = container.querySelector<HTMLElement>('[aria-label="Settings"]')!;
    await act(async () => settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true})));
    await act(async () => container.querySelectorAll<HTMLElement>('.settings-popover .mt-option')[1].click());
    await act(async () => settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true})));
    expect(container.querySelector<HTMLElement>('[data-testid="split-panels"]')?.dataset.direction).toBe('horizontal');

    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="expand-mainText"]')!.click());
    expect(container.querySelector('.ec-composer')?.classList.contains('expanded')).toBe(true);
    expect(container.querySelector('[data-testid="split-panels"]')).toBeNull();
    expect(container.querySelector('.expanded-tab-title-area .tab-name')?.textContent).toBe('Main Text');
    expect(container.querySelector('[data-testid="main-text-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="ct-selection"]')).toBeNull();

    await act(async () => container.querySelector<HTMLElement>('.expanded-tab-title-area .icon-btn')!
      .dispatchEvent(new MouseEvent('click', {bubbles: true})));
    expect(container.querySelector('.ec-composer')?.classList.contains('expanded')).toBe(false);
    expect(container.querySelector<HTMLElement>('[data-testid="split-panels"]')?.dataset.direction).toBe('horizontal');
    expect(container.querySelectorAll<HTMLElement>('[data-testid="tab-panel"]')[0].dataset.activeTab).toBe('mainText');

    const selectCollation = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid="tab-panel"] button'))
      .find(button => button.textContent === 'Select Collation')!;
    await act(async () => selectCollation.click());
    expect(container.querySelectorAll<HTMLElement>('[data-testid="tab-panel"]')[0].dataset.activeTab).toBe('cTable');
    expect(container.querySelector('[data-testid="expand-cTable"]')).not.toBeNull();
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="expand-cTable"]')!.click());
    expect(container.querySelector('.expanded-tab-title-area .tab-name')?.textContent).toBe('Collation');
    expect(container.querySelector('[data-testid="ct-selection"]')?.dataset.panelClass).toBe('collation-table-panel');
    expect(container.querySelector('[data-testid="main-text-panel"]')).toBeNull();

    await act(async () => container.querySelector<HTMLElement>('.expanded-tab-title-area .icon-btn')!
      .dispatchEvent(new MouseEvent('click', {bubbles: true})));
    expect(container.querySelector<HTMLElement>('[data-testid="split-panels"]')?.dataset.direction).toBe('horizontal');
    expect(container.querySelectorAll<HTMLElement>('[data-testid="tab-panel"]')[0].dataset.activeTab).toBe('cTable');
  });

  it('allows expanding Main Text for archived editions without enabling editing', async () => {
    const result = makeResult(1, 'v1');
    result.ctData.archived = true;
    mockApiClient.getSingleChunkData.mockResolvedValue(result);
    await act(async () => renderComposer());

    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="expand-mainText"]')!.click());

    expect(container.querySelector('.ec-composer')?.classList.contains('expanded')).toBe(true);
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-can-edit')).toBe('false');
  });

  it('keeps undo and redo controls functional while a tab is expanded', async () => {
    await act(async () => renderComposer());
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="expand-mainText"]')!.click());
    expect(container.querySelector('[data-testid="main-text-panel"]')?.getAttribute('data-main-text')).toBe('Edited title');

    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Undo"]')!.click());
    expect(container.querySelector('[data-testid="main-text-panel"]')?.getAttribute('data-main-text')).toBe('Edition 1 v1');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Redo"]')!.click());
    expect(container.querySelector('[data-testid="main-text-panel"]')?.getAttribute('data-main-text')).toBe('Edited title');
  });

  it('preserves expanded view while loading another version and resets it for another edition', async () => {
    let resolveNewVersion!: (result: MockEditionResponse) => void;
    mockApiClient.getSingleChunkData.mockImplementation((tableId, version) => version === 'v2'
      ? new Promise(resolve => {
        resolveNewVersion = resolve;
      })
      : Promise.resolve(makeResult(tableId, version)));
    await act(async () => renderComposer());
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="expand-mainText"]')!.click());

    await act(async () => {
      mockRouteParams.version = 'v2';
      renderComposer();
    });
    expect(container.querySelector('.ec-composer')?.classList.contains('expanded')).toBe(true);
    expect(container.querySelector('.version-loading')?.textContent).toContain('Loading data...');

    await act(async () => resolveNewVersion(makeResult(1, 'v2')));
    expect(container.querySelector('.ec-composer')?.classList.contains('expanded')).toBe(true);
    expect(container.querySelector('.expanded-tab-title-area .title')?.textContent).toBe('Edition 1 v2');

    await act(async () => {
      mockRouteParams.id = '2';
      mockRouteParams.version = 'v1';
      renderComposer();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(container.querySelector('.ec-composer')?.classList.contains('expanded')).toBe(false);
    expect(container.querySelector('[data-testid="split-panels"]')).not.toBeNull();
  });

  it('confirms session changes before logging a save request', async () => {
    const saveRequest = vi.spyOn(console, 'log').mockImplementation(() => {});
    await act(async () => renderComposer());

    let saveIcon = container.querySelector<HTMLElement>('.icon-btn')!;
    expect(saveIcon.className).toContain('disabled');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    saveIcon = container.querySelector<HTMLElement>('.icon-btn')!;
    expect(saveIcon.className).toContain('highlighted');
    saveRequest.mockClear();
    await act(async () => clickSaveIcon(saveIcon));
    expect(container.querySelector('.save-confirmation-popover')).not.toBeNull();
    expect((container.querySelector('textarea') as HTMLTextAreaElement).value).toBe("Update title to 'Edited title'");

    const cancelButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent === 'Cancel')!;
    await act(async () => cancelButton.click());
    expect(saveRequest).not.toHaveBeenCalled();
    expect(container.querySelector('.save-confirmation-popover')).toBeNull();

    saveIcon = container.querySelector<HTMLElement>('.icon-btn')!;
    await act(async () => clickSaveIcon(saveIcon));
    const description = container.querySelector<HTMLTextAreaElement>('textarea')!;
    setDescriptionValue(description, 'Reviewed title change for edition');
    const saveButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent === 'Save')!;
    await act(async () => {
      saveButton.click();
      await Promise.resolve();
    });
    expect(saveRequest).toHaveBeenCalledWith('Save requested for edition 1: Reviewed title change for edition');

    saveIcon = container.querySelector<HTMLElement>('.icon-btn')!;
    expect(saveIcon.className).toContain('highlighted');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Undo"]')!.click());
    expect(container.querySelector<HTMLElement>('.icon-btn')?.className).toContain('disabled');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Redo"]')!.click());
    expect(container.querySelector<HTMLElement>('.icon-btn')?.className).toContain('highlighted');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Reset"]')!.click());
    expect(container.querySelector<HTMLElement>('.icon-btn')?.className).toContain('disabled');
  });

  it('clears prior session changes when another version loads', async () => {
    await act(async () => renderComposer());
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(container.querySelector<HTMLElement>('.icon-btn')?.className).toContain('highlighted');

    await act(async () => {
      mockRouteParams.version = 'v2';
      renderComposer();
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 1 v2');
    expect(container.querySelector<HTMLElement>('.icon-btn')?.className).toContain('disabled');
  });

  it('keeps lemma selection scoped to the active apparatus panel', async () => {
    mockApparatuses.push(
      {type: 'critical', entries: []},
      {type: 'marginal', entries: []},
    );
    await act(async () => renderComposer());
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-can-edit')).toBe('true');
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-apparatus-count')).toBe('2');
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-sigla-count')).toBe('0');

    const tabPanel = container.querySelectorAll<HTMLElement>('[data-testid="tab-panel"]')[1];
    const selectedRange = () => container.querySelector<HTMLElement>('[data-testid="main-text-selection"]')?.dataset.from;

    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="critical-lemma"]')!.click());
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-active-apparatus-index')).toBe('0');
    expect(selectedRange()).toBe('2');
    expect(container.querySelector('[data-testid="ct-selection"]')?.getAttribute('data-from')).toBe('2');
    expect(container.querySelector('[data-testid="critical-selected-lemma"]')?.textContent).toBe('0');
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="main-text-hover"]')!.dispatchEvent(
      new MouseEvent('mouseover', {bubbles: true}),
    ));
    expect(container.querySelector('[data-testid="critical-hovered-entries"]')?.textContent).toBe('0');
    expect(container.querySelector('[data-testid="marginal-hovered-entries"]')?.textContent).toBe('0');

    await act(async () => tabPanel.querySelectorAll<HTMLButtonElement>('.apparatus-tab')[1].click());
    expect(container.querySelector('[data-testid="main-text-selection"]')?.getAttribute('data-active-apparatus-index')).toBe('1');
    expect(selectedRange()).toBe('');
    expect(container.querySelector('[data-testid="ct-selection"]')?.getAttribute('data-from')).toBe('');
    expect(container.querySelector('[data-testid="critical-selected-lemma"]')?.textContent).toBe('0');
    expect(container.querySelector('[data-testid="marginal-selected-lemma"]')?.textContent).toBe('');
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="marginal-lemma"]')!.click());
    expect(selectedRange()).toBe('5');
    expect(container.querySelector('[data-testid="ct-selection"]')?.getAttribute('data-from')).toBe('5');
    expect(container.querySelector('[data-testid="marginal-selected-lemma"]')?.textContent).toBe('0');

    await act(async () => tabPanel.querySelectorAll<HTMLButtonElement>('.apparatus-tab')[0].click());
    expect(selectedRange()).toBe('2');
    expect(container.querySelector('[data-testid="ct-selection"]')?.getAttribute('data-from')).toBe('2');
    expect(container.querySelector('[data-testid="critical-selected-lemma"]')?.textContent).toBe('0');
    await act(async () => container.querySelector<HTMLElement>('[data-testid="main-text-selection"]')!.click());
    expect(selectedRange()).toBe('2');
    expect(container.querySelector('[data-testid="ct-selection"]')?.getAttribute('data-from')).toBe('2');
  });

  it('uses the full loading state when both the ID and version change', async () => {
    await act(async () => renderComposer());

    let resolveNewEdition!: (result: MockEditionResponse) => void;
    mockApiClient.getSingleChunkData.mockImplementation((tableId, version) => new Promise(resolve => {
      resolveNewEdition = () => resolve(makeResult(tableId, version));
    }));

    await act(async () => {
      mockRouteParams.id = '2';
      mockRouteParams.version = 'v2';
      renderComposer();
    });

    expect(container.textContent).toContain('Loading single chunk edition 2...');
    expect(container.querySelector('[data-testid="edition-title"]')).toBeNull();
    expect(container.querySelector('.version-loading')).toBeNull();

    await act(async () => resolveNewEdition(makeResult(2, 'v2')));
    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 2 v2');
  });

  it('tracks title edits and supports undo, redo, and reset', async () => {
    await act(async () => renderComposer());

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edited title');
    expect(container.querySelector('[data-testid="session-state-1"]')?.textContent).toBe("Update title to 'Edited title'");

    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Undo"]')!.click());
    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 1 v1');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Redo"]')!.click());
    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edited title');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Reset"]')!.click());
    expect(container.querySelector('[data-testid="edition-title"]')?.textContent).toBe('Edition 1 v1');
  });

  it('wires the witness update callback to a history action and refreshes witness metadata', async () => {
    const timeStamp = '2025-01-01 00:00:00.000000';
    mockApiClient.getSingleChunkData.mockImplementation(async (tableId, version) =>
      makeWitnessResult(tableId, version, version === 'v2' ? 'witness-2' : 'witness-1'));
    mockApiClient.checkWitnessUpdates.mockResolvedValue({
      status: 'OK', message: '', timeStamp,
      witnesses: [
        {id: 'witness-1', upToDate: false, justUpdated: false, lastUpdate: timeStamp, updatedWitnessId: 'updated-witness-1'},
        {id: 'witness-2', upToDate: false, justUpdated: false, lastUpdate: timeStamp, updatedWitnessId: 'updated-witness-2'},
      ],
    });
    mockApiClient.getWitness.mockResolvedValue({
      witnessType: 'fullTx',
      ApmWitnessId: 'witness-1',
      timeStamp,
      tokens: [{tokenType: 'word', tokenClass: 'transcription', text: 'new'}],
    });

    await act(async () => renderComposer());
    expect(container.querySelector('[data-testid="witness-update"]')).not.toBeNull();
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith(['witness-1']);

    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="witness-update"]')!.click());
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Calculate Changes');
    expect(mockApiClient.getWitness).toHaveBeenCalledWith('updated-witness-1');

    await act(async () => {
      Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('Accept Changes'))?.click();
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="session-state-1"]')?.textContent).toBe('Update witness Witness A');
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenCalledTimes(2);
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith(['witness-1']);

    await act(async () => {
      Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Done!')?.click();
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Undo"]')!.click());
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenCalledTimes(3);
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith(['witness-1']);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Redo"]')!.click());
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenCalledTimes(4);

    await act(async () => {
      mockRouteParams.version = 'v2';
      renderComposer();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith(['witness-2']);
  });

  it('rejects applying a reviewed witness update after history moves', async () => {
    let resolveWitness!: (witness: any) => void;
    mockApiClient.getSingleChunkData.mockImplementation(async (tableId, version) => makeWitnessResult(tableId, version, 'witness-1'));
    mockApiClient.checkWitnessUpdates.mockResolvedValue({
      status: 'OK', message: '', timeStamp: '2025-01-01 00:00:00.000000',
      witnesses: [{id: 'witness-1', upToDate: false, justUpdated: false, lastUpdate: '2025-01-01 00:00:00.000000', updatedWitnessId: 'updated-witness-1'}],
    });
    mockApiClient.getWitness.mockImplementation(() => new Promise(resolve => {
      resolveWitness = resolve;
    }));

    await act(async () => renderComposer());
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="witness-update"]')!.click());
    expect(mockApiClient.getWitness).toHaveBeenCalledWith('updated-witness-1');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    resolveWitness({
      witnessType: 'fullTx', ApmWitnessId: 'witness-1', timeStamp: '2025-01-01 00:00:00.000000',
      tokens: [{tokenType: 'word', tokenClass: 'transcription', text: 'new'}],
    });
    await act(async () => await Promise.resolve());

    await act(async () => {
      Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('Accept Changes'))?.click();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="session-state-1"]')?.textContent).toBe("Update title to 'Edited title'");
    expect(container.querySelector('.status-fail')?.textContent).toContain('could not be applied');
    expect(container.querySelector('[data-testid="session-state-2"]')).toBeNull();
  });

  it('ignores a stale witness-status response after the witness identity changes', async () => {
    let resolveOldCheck!: (result: any) => void;
    mockApiClient.getSingleChunkData.mockImplementation(async (tableId, version) =>
      makeWitnessResult(tableId, version, version === 'v2' ? 'witness-2' : 'witness-1'));
    mockApiClient.checkWitnessUpdates.mockImplementation(witnessIds => {
      if (witnessIds[0] === 'witness-1') {
        return new Promise(resolve => {
          resolveOldCheck = resolve;
        });
      }
      return Promise.resolve({
        status: 'OK', message: '', timeStamp: '2025-01-01 00:00:00.000000',
        witnesses: [{id: 'witness-2', upToDate: false, justUpdated: false,
          lastUpdate: '2025-01-01 00:00:00.000000', updatedWitnessId: 'updated-witness-2'}],
      });
    });
    mockApiClient.getWitness.mockResolvedValue({
      witnessType: 'fullTx', ApmWitnessId: 'witness-2', timeStamp: '2025-01-01 00:00:00.000000',
      tokens: [{tokenType: 'word', tokenClass: 'transcription', text: 'new'}],
    });

    await act(async () => renderComposer());
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith(['witness-1']);
    await act(async () => {
      mockRouteParams.version = 'v2';
      renderComposer();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(mockApiClient.checkWitnessUpdates).toHaveBeenLastCalledWith(['witness-2']);

    resolveOldCheck({
      status: 'OK', message: '', timeStamp: '2024-01-01 00:00:00.000000',
      witnesses: [{id: 'witness-1', upToDate: false, justUpdated: false,
        lastUpdate: '2024-01-01 00:00:00.000000', updatedWitnessId: 'stale-witness-update'}],
    });
    await act(async () => await Promise.resolve());
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="witness-update"]')!.click());

    expect(mockApiClient.getWitness).toHaveBeenCalledWith('updated-witness-2');
  });

  it('does not send invalid titles to the action', async () => {
    const historyDoSpy = vi.spyOn(StateHistory.prototype, 'do');
    await act(async () => renderComposer());

    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="invalid-title-edit"]')!.click());

    expect(historyDoSpy).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="bug-warning"]')).toBeNull();
  });

  it('reports operational action errors without marking them as bugs', async () => {
    vi.spyOn(StateHistory.prototype, 'do').mockImplementation(async () => {
      throw new OperationalError('temporary issue');
    });
    await act(async () => renderComposer());

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(container.querySelector('.action-error-message')?.textContent).toContain('OperationalError: temporary issue');
    expect(container.querySelector('[data-testid="bug-warning"]')).toBeNull();
  });

  it('treats action validation errors as bugs', async () => {
    vi.spyOn(StateHistory.prototype, 'do').mockImplementation(async () => {
      throw new ValidationError('unexpected invalid title');
    });
    await act(async () => renderComposer());

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="confirm-title-edit"]')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(container.querySelector('[data-testid="bug-warning"]')?.textContent).toContain('UpdateTitleAction failed. ValidationError: unexpected invalid title');
    expect(container.querySelector('.action-error-message')).toBeNull();
  });
});
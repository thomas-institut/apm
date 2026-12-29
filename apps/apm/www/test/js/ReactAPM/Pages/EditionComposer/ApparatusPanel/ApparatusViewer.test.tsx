/**
 * @vitest-environment happy-dom
 */

import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {Apparatus} from '@/Edition/Apparatus';
import {ApparatusEntry} from '@/Edition/ApparatusEntry';
import {ApparatusSubEntry} from '@/Edition/ApparatusSubEntry';
import {ApparatusViewer} from '@/ReactAPM/Pages/EditionComposer/ApparatusPanel/ApparatusViewer';
import {MainTextTokenRange} from '@/ReactAPM/Pages/EditionComposer/MainTextPanel/MainTextViewer';

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const identityMainTextToCtIndexMap = [1, 2, 3, 4, 5];

describe('ApparatusViewer', () => {
  it('reports the hovered lemma range and clears it on leave', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const entry = new ApparatusEntry();
    entry.from = 2;
    entry.to = 4;
    entry.mainTextWords = ['two', 'three', 'four'];
    apparatus.entries.push(entry);
    const onHoverRange = vi.fn<(range: MainTextTokenRange | null) => void>();
    const onSelectLemma = vi.fn();

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={identityMainTextToCtIndexMap} lineNumberMap={null} useLineNumbers={false} sigla={[]}
                                   onHoverRange={onHoverRange} selectedLemmaIndex={null}
                                   hoveredEntryIndices={[0]}
                                   onSelectLemma={onSelectLemma}/>);
    });

    const lemma = container.querySelector('.lemma');
    expect(lemma).not.toBeNull();
    expect(lemma!.classList.contains('main-text-hover')).toBe(true);
    await act(async () => {
      lemma!.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
    });
    expect(onHoverRange).toHaveBeenLastCalledWith({from: 2, to: 4});

    await act(async () => {
      lemma!.dispatchEvent(new MouseEvent('mouseout', {bubbles: true}));
    });
    expect(onHoverRange).toHaveBeenLastCalledWith(null);

    await act(async () => {
      lemma!.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(onSelectLemma).toHaveBeenLastCalledWith({entryIndex: 0, range: {from: 2, to: 4}});

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={identityMainTextToCtIndexMap} lineNumberMap={null} useLineNumbers={false} sigla={[]}
                                   onHoverRange={onHoverRange} selectedLemmaIndex={0}
                                   hoveredEntryIndices={[0]} onSelectLemma={onSelectLemma}/>);
    });
    await act(async () => {
      container.querySelector('.lemma')!.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(onSelectLemma).toHaveBeenLastCalledWith(null);

    await act(async () => {
      container.querySelector('.range-text')!.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(onSelectLemma).toHaveBeenLastCalledWith(null);

    await act(async () => root.unmount());
    container.remove();
  });
});
describe('ApparatusViewer editing', () => {
  it('keeps the edited lemma selected and ignores lemma clicks while editing', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const firstEntry = new ApparatusEntry();
    firstEntry.from = 0;
    firstEntry.to = 0;
    firstEntry.mainTextWords = ['first'];
    const secondEntry = new ApparatusEntry();
    secondEntry.from = 1;
    secondEntry.to = 1;
    secondEntry.mainTextWords = ['second'];
    apparatus.entries.push(firstEntry, secondEntry);
    const onSelectLemma = vi.fn();

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={identityMainTextToCtIndexMap} lineNumberMap={null} useLineNumbers={false} sigla={[]}
                                   onHoverRange={vi.fn()} selectedLemmaIndex={1} editingEntryIndex={0}
                                   onSelectLemma={onSelectLemma}/>);
    });

    const lemmas = container.querySelectorAll('.lemma');
    expect(lemmas[0].classList.contains('selected')).toBe(true);
    expect(lemmas[1].classList.contains('selected')).toBe(false);
    await act(async () => {
      lemmas[1].dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(onSelectLemma).not.toHaveBeenCalled();
    expect(lemmas[0].classList.contains('selected')).toBe(true);
    expect(lemmas[1].classList.contains('selected')).toBe(false);

    await act(async () => root.unmount());
    container.remove();
  });

  it('uses the vanilla sub-entry style classes', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const entry = new ApparatusEntry();
    entry.from = 0;
    entry.to = 0;
    entry.mainTextWords = ['word'];
    const subEntry = new ApparatusSubEntry();
    subEntry.type = 'variant';
    subEntry.source = 'auto';
    subEntry.enabled = false;
    entry.subEntries.push(subEntry);
    apparatus.entries.push(entry);

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={identityMainTextToCtIndexMap} lineNumberMap={null} useLineNumbers={false} sigla={[]}
                                   onHoverRange={vi.fn()} selectedLemmaIndex={null} onSelectLemma={vi.fn()}/>);
    });

    const renderedSubEntry = container.querySelector('.sub-entry');
    expect(renderedSubEntry?.classList.contains('sub-entry-0')).toBe(true);
    expect(renderedSubEntry?.classList.contains('sub-entry-type-variant')).toBe(true);
    expect(renderedSubEntry?.classList.contains('sub-entry-source-auto')).toBe(true);
    expect(renderedSubEntry?.classList.contains('sub-entry-disabled')).toBe(true);

    await act(async () => root.unmount());
    container.remove();
  });

  it('requests the entry editor when a lemma is double clicked', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const entry = new ApparatusEntry();
    entry.from = 1;
    entry.to = 1;
    entry.mainTextWords = ['one'];
    apparatus.entries.push(entry);
    const onEditLemma = vi.fn();

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={identityMainTextToCtIndexMap} lineNumberMap={null} useLineNumbers={false} sigla={[]}
                                   onHoverRange={vi.fn()} selectedLemmaIndex={null}
                                   onSelectLemma={vi.fn()} onEditLemma={onEditLemma}/>);
    });
    const doubleClickEvent = new MouseEvent('dblclick', {bubbles: true, cancelable: true});
    await act(async () => {
      container.querySelector('.lemma')!.dispatchEvent(doubleClickEvent);
    });
    expect(onEditLemma).toHaveBeenCalledWith(0);
    expect(doubleClickEvent.defaultPrevented).toBe(true);
    await act(async () => root.unmount());
  });

  it('prevents the browser from selecting lemma text on mouse down', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const entry = new ApparatusEntry();
    entry.from = 1;
    entry.to = 1;
    entry.mainTextWords = ['one'];
    apparatus.entries.push(entry);

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={identityMainTextToCtIndexMap} lineNumberMap={null} useLineNumbers={false} sigla={[]}
                                   onHoverRange={vi.fn()} selectedLemmaIndex={null} onSelectLemma={vi.fn()}/>);
    });
    const mouseDownEvent = new MouseEvent('mousedown', {bubbles: true, cancelable: true});
    await act(async () => {
      container.querySelector('.lemma')!.dispatchEvent(mouseDownEvent);
    });
    expect(mouseDownEvent.defaultPrevented).toBe(true);

    await act(async () => root.unmount());
    container.remove();
  });
});

describe('ApparatusViewer range labels', () => {
  it('displays one-based mapped columns for ranges and groups entries on shared columns', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const firstEntry = new ApparatusEntry();
    firstEntry.from = 1;
    firstEntry.to = 3;
    firstEntry.mainTextWords = ['one', 'two', 'three'];
    const secondEntry = new ApparatusEntry();
    secondEntry.from = 1;
    secondEntry.to = 3;
    secondEntry.mainTextWords = ['one', 'two', 'three'];
    const firstColumnEntry = new ApparatusEntry();
    firstColumnEntry.from = 0;
    firstColumnEntry.to = 0;
    firstColumnEntry.mainTextWords = ['first'];
    apparatus.entries.push(firstEntry, secondEntry, firstColumnEntry);
    const mainTextToCtIndexMap = [1, 2, 3, 5, 6];

    await act(async () => {
      root.render(<ApparatusViewer apparatus={apparatus} mainTextToCtIndexMap={mainTextToCtIndexMap} lineNumberMap={null}
                                   useLineNumbers={false} sigla={[]} onHoverRange={vi.fn()}
                                   selectedLemmaIndex={null} onSelectLemma={vi.fn()}/>);
    });

    expect([...container.querySelectorAll('.range-text')].map((element) => element.textContent)).toEqual(['2-5', '1']);
    expect(container.querySelectorAll('.range-text')).toHaveLength(2);
    expect(container.querySelectorAll('.lemma')).toHaveLength(3);

    await act(async () => root.unmount());
    container.remove();
  });

  it('recomputes displayed columns when the index map changes', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const entry = new ApparatusEntry();
    entry.from = 1;
    entry.to = 2;
    entry.mainTextWords = ['one', 'two'];
    apparatus.entries.push(entry);
    const baseProps = {
      apparatus, lineNumberMap: null, useLineNumbers: false, sigla: [], onHoverRange: vi.fn(),
      selectedLemmaIndex: null, onSelectLemma: vi.fn()
    };

    await act(async () => {
      root.render(<ApparatusViewer {...baseProps} mainTextToCtIndexMap={[1, 4, 7]}/>);
    });
    expect(container.querySelector('.range-text')?.textContent).toBe('4-7');

    await act(async () => {
      root.render(<ApparatusViewer {...baseProps} mainTextToCtIndexMap={[1, 3, 5]}/>);
    });
    expect(container.querySelector('.range-text')?.textContent).toBe('3-5');

    await act(async () => root.unmount());
    container.remove();
  });

  it('prefers line numbers and falls back to mapped columns when line numbers are unavailable', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const apparatus = new Apparatus();
    const entry = new ApparatusEntry();
    entry.from = 1;
    entry.to = 2;
    entry.mainTextWords = ['one', 'two'];
    apparatus.entries.push(entry);
    const baseProps = {
      apparatus, mainTextToCtIndexMap: [1, 4, 7], sigla: [], onHoverRange: vi.fn(),
      selectedLemmaIndex: null, onSelectLemma: vi.fn()
    };

    await act(async () => {
      root.render(<ApparatusViewer {...baseProps} lineNumberMap={new Map([[1, 10], [2, 11]])}
                                   useLineNumbers/>);
    });
    expect(container.querySelector('.range-text')?.textContent).toBe('10-11');

    await act(async () => {
      root.render(<ApparatusViewer {...baseProps} lineNumberMap={null} useLineNumbers/>);
    });
    expect(container.querySelector('.range-text')?.textContent).toBe('4-7');

    await act(async () => root.unmount());
    container.remove();
  });
});

/**
 * @vitest-environment happy-dom
 */

import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {CtDataInterface} from '@/CtData/CtDataInterface';
import {Apparatus} from '@/Edition/Apparatus';
import {ApparatusEntry} from '@/Edition/ApparatusEntry';
import {ApparatusSubEntry} from '@/Edition/ApparatusSubEntry';
import {MainTextToken} from '@/Edition/MainTextToken';
import {ApparatusPanel} from '@/ReactAPM/Pages/EditionComposer/ApparatusPanel/ApparatusPanel';
import {SelectedApparatusLemma} from '@/ReactAPM/Pages/EditionComposer/ApparatusPanel/ApparatusViewer';

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface PanelOptions {
  selectedLemmaIndex?: number | null;
  onSelectLemma?: (lemma: SelectedApparatusLemma | null) => void;
  canEdit?: boolean;
  empty?: boolean;
}

function createPanel({selectedLemmaIndex = 0, onSelectLemma = () => undefined, canEdit = false, empty = false}: PanelOptions = {}) {
  const apparatus = new Apparatus();
  if (!empty) {
    const entry = new ApparatusEntry();
    entry.from = 0;
    entry.to = 0;
    entry.mainTextWords = ['word'];
    const subEntry = new ApparatusSubEntry();
    subEntry.type = 'variant';
    subEntry.source = 'auto';
    subEntry.enabled = true;
    entry.subEntries.push(subEntry);
    apparatus.entries.push(entry);
  }
  const token = new MainTextToken().setText('word', 0);
  token.originalIndex = 0;

  return <ApparatusPanel apparatus={apparatus} lineNumberMap={null} lang="la" sigla={['A']} siglaGroups={[]}
                         ctData={{type: 'ctable', lang: 'la'} as unknown as CtDataInterface}
                         mainText={[token]} canEdit={canEdit} onHoverRange={() => undefined}
                         selectedLemmaIndex={selectedLemmaIndex} onSelectLemma={onSelectLemma}
                         onQuickEdit={async () => true} onUpdateEntry={async () => true}/>;
}

async function mount(element: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return {container, root};
}

async function unmount(container: HTMLDivElement, root: ReturnType<typeof createRoot>) {
  await act(async () => root.unmount());
  container.remove();
}

function click(element: Element) {
  element.dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

describe('ApparatusPanel selection', () => {
  it.each([
    ['toolbar', '.panel-toolbar'],
    ['panel whitespace', '.panel-content'],
    ['viewer whitespace', '.apparatus-viewer'],
    ['range label', '.range-text'],
    ['sub-entry text', '.sub-entry']
  ])('clears the selected lemma when clicking %s', async (_targetName, selector) => {
    const onSelectLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(createPanel({onSelectLemma}));

    await act(async () => click(container.querySelector(selector)!));

    expect(onSelectLemma).toHaveBeenCalledExactlyOnceWith(null);
    await unmount(container, root);
  });

  it('only clears the selection belonging to the panel that was clicked', async () => {
    const onSelectFirstLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const onSelectSecondLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(<>
      {createPanel({onSelectLemma: onSelectFirstLemma})}
      {createPanel({onSelectLemma: onSelectSecondLemma})}
    </>);

    await act(async () => click(container.querySelectorAll('.panel-toolbar')[0]));

    expect(onSelectFirstLemma).toHaveBeenCalledExactlyOnceWith(null);
    expect(onSelectSecondLemma).not.toHaveBeenCalled();
    await unmount(container, root);
  });

  it('preserves lemma clicks and toggles the selected lemma off', async () => {
    const onSelectLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(createPanel({onSelectLemma}));

    await act(async () => click(container.querySelector('.lemma')!));

    expect(onSelectLemma).toHaveBeenCalledExactlyOnceWith(null);
    await unmount(container, root);
  });

  it('does not clear selection while the full entry editor is open', async () => {
    const onSelectLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(createPanel({onSelectLemma, canEdit: true}));

    await act(async () => click(container.querySelector('.quick-edit-entry')!));
    expect(container.querySelector('.apparatus-entry-editor')).not.toBeNull();
    onSelectLemma.mockClear();
    await act(async () => click(container.querySelector('.panel-toolbar')!));

    expect(onSelectLemma).not.toHaveBeenCalled();
    await unmount(container, root);
  });

  it('does not clear selection while the quick-add form is open', async () => {
    const onSelectLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(createPanel({onSelectLemma, canEdit: true}));

    await act(async () => container.querySelector<HTMLElement>('.quick-add-sub-entry')!.click());
    expect(document.querySelector('.quick-sub-entry-form')).not.toBeNull();
    onSelectLemma.mockClear();
    await act(async () => click(container.querySelector('.panel-toolbar')!));

    expect(onSelectLemma).not.toHaveBeenCalled();
    await unmount(container, root);
  });

  it('clears a stale selection from an empty apparatus panel', async () => {
    const onSelectLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(createPanel({onSelectLemma, empty: true}));

    await act(async () => click(container.querySelector('.empty-apparatus')!));

    expect(onSelectLemma).toHaveBeenCalledExactlyOnceWith(null);
    await unmount(container, root);
  });

  it('does not clear when no lemma is selected or when clicking outside the panel', async () => {
    const onSelectLemma = vi.fn<(lemma: SelectedApparatusLemma | null) => void>();
    const {container, root} = await mount(createPanel({onSelectLemma, selectedLemmaIndex: null}));

    await act(async () => click(container.querySelector('.panel-toolbar')!));
    await act(async () => click(container.querySelector('.apparatus-viewer')!));
    await act(async () => click(container));

    expect(onSelectLemma).not.toHaveBeenCalled();
    await unmount(container, root);
  });
});
/**
 * @vitest-environment happy-dom
 */

import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {CtDataInterface} from '@/CtData/CtDataInterface';
import {Apparatus} from '@/Edition/Apparatus';
import {MainTextToken} from '@/Edition/MainTextToken';
import MainTextPanel from '@/ReactAPM/Pages/EditionComposer/MainTextPanel/MainTextPanel';

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function buildToken(text: string, index: number): MainTextToken {
  const token = new MainTextToken().setText(text, index);
  token.originalIndex = index;
  return token;
}

function getModeOption(container: HTMLElement, label: string): HTMLElement {
  const option = [...container.querySelectorAll<HTMLElement>('.main-text-panel-toolbar .multi-toggle .mt-option')]
    .find((element) => element.textContent === label);
  if (option === undefined) {
    throw new Error(`Could not find main text mode option: ${label}`);
  }
  return option;
}

async function renderPanel({apparatusMode = true, selectedTokenRange = null}: {
  apparatusMode?: boolean;
  selectedTokenRange?: {from: number, to: number} | null;
} = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<MainTextPanel mainText={[buildToken('one', 0), buildToken('two', 1)]}
                                                   ctData={{type: 'ctable', lang: 'la', witnessOrder: [0, 1]} as unknown as CtDataInterface}
                                                   apparatuses={[new Apparatus()]} activeApparatusIndex={0}
                                                   sigla={['A', 'B']} canEdit highlightedTokenRange={null}
                                                   selectedTokenRange={selectedTokenRange}
                                                   onQuickEdit={vi.fn().mockResolvedValue(true)}/>));
  if (apparatusMode) {
    await act(async () => getModeOption(container, 'Apparatus').click());
    expect(getModeOption(container, 'Apparatus').classList.contains('mt-selected')).toBe(true);
  }
  return {container, root};
}

async function selectTokens(container: HTMLElement) {
  await act(async () => {
    container.querySelector('.mtt-0')!.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, cancelable: true}));
    container.querySelector('.mtt-1')!.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
    container.querySelector('.mtt-1')!.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}));
    container.querySelector('.mtt-1')!.dispatchEvent(new MouseEvent('click', {bubbles: true}));
  });
}

async function unmount(container: HTMLDivElement, root: ReturnType<typeof createRoot>) {
  await act(async () => root.unmount());
  container.remove();
}

function click(element: Element) {
  element.dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

describe('MainTextPanel selection', () => {
  it.each([
    ['toolbar', '.panel-toolbar'],
    ['panel content', '.panel-content'],
    ['panel boundary', '.main-text-panel-click-boundary']
  ])('clears selected tokens when clicking the %s', async (_targetName, selector) => {
    const {container, root} = await renderPanel();
    await selectTokens(container);
    expect(container.querySelectorAll('.selected-token')).toHaveLength(2);

    await act(async () => click(container.querySelector(selector)!));

    expect(container.querySelectorAll('.selected-token')).toHaveLength(0);
    expect(document.querySelector('.main-text-quick-add-popover')).toBeNull();
    await unmount(container, root);
  });

  it('clears selection when clicking whitespace in the viewer', async () => {
    const {container, root} = await renderPanel();
    await selectTokens(container);
    const viewer = container.querySelector<HTMLElement>('.main-text-viewer')!;

    await act(async () => {
      viewer.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, cancelable: true}));
      viewer.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}));
      viewer.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });

    expect(container.querySelectorAll('.selected-token')).toHaveLength(0);
    await unmount(container, root);
  });

  it('preserves selection for token clicks and the click after a drag', async () => {
    const {container, root} = await renderPanel();
    await act(async () => {
      container.querySelector('.mtt-0')!.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, cancelable: true}));
      container.querySelector('.mtt-0')!.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}));
      container.querySelector('.mtt-0')!.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    expect(container.querySelectorAll('.selected-token')).toHaveLength(1);

    await selectTokens(container);

    expect(container.querySelectorAll('.selected-token')).toHaveLength(2);
    await unmount(container, root);
  });

  it('ignores clicks outside the panel and does not clear supplied selection outside apparatus mode', async () => {
    const {container, root} = await renderPanel();
    await selectTokens(container);
    await act(async () => click(document.body));
    expect(container.querySelectorAll('.selected-token')).toHaveLength(2);
    await unmount(container, root);

    const viewPanel = await renderPanel({apparatusMode: false, selectedTokenRange: {from: 0, to: 0}});
    expect(viewPanel.container.querySelectorAll('.selected-token')).toHaveLength(1);
    await act(async () => click(viewPanel.container.querySelector('.panel-toolbar')!));
    expect(viewPanel.container.querySelectorAll('.selected-token')).toHaveLength(1);
    await unmount(viewPanel.container, viewPanel.root);
  });

  it('preserves selection while the portaled quick-add form is open, then clears after it closes', async () => {
    const {container, root} = await renderPanel();
    await selectTokens(container);
    await act(async () => document.querySelector<HTMLElement>('.quick-add-sub-entry')!.click());
    expect(document.querySelector('.quick-sub-entry-form')).not.toBeNull();

    await act(async () => click(container.querySelector('.panel-toolbar')!));
    expect(container.querySelectorAll('.selected-token')).toHaveLength(2);

    await act(async () => document.querySelector<HTMLElement>('.quick-cancel')!.click());
    expect(document.querySelector('.quick-sub-entry-form')).toBeNull();
    await act(async () => click(container.querySelector('.panel-toolbar')!));

    expect(container.querySelectorAll('.selected-token')).toHaveLength(0);
    await unmount(container, root);
  });
});
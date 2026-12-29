/**
 * @vitest-environment happy-dom
 */
import React, {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import CtPanelToolbar, {CtPanelToolbarProps} from '@/ReactAPM/Pages/EditionComposer/CtPanel/CtPanelToolbar.js';

Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});

describe('CtPanelToolbar', () => {
  let container: HTMLElement;
  let root: Root | null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root !== null) {
      await act(async () => root?.unmount());
    }
    document.body.removeChild(container);
  });

  const createProps = (overrides: Partial<CtPanelToolbarProps> = {}): CtPanelToolbarProps => ({
    mode: 'search',
    canEdit: true,
    searchQuery: '',
    searchMatches: [],
    selectedSearchMatch: 0,
    textDirection: 'ltr',
    lang: 'en',
    showPopovers: true,
    showNormalizations: false,
    normalizationsAvailable: false,
    toolbarCharacters: [],
    csvContent: '',
    deletableColumnCount: 0,
    apparatuses: [{type: 'criticus', entries: []}],
    hasColumnSelection: true,
    showAddApparatusEntry: true,
    onModeChange: vi.fn(),
    onSearchQueryChange: vi.fn(),
    onNavigateSearch: vi.fn(),
    onTogglePopovers: vi.fn(),
    onToggleNormalizations: vi.fn(),
    onOpenNormalizationSettings: vi.fn(),
    onCompact: vi.fn(),
    onAddApparatusEntry: vi.fn(),
    ...overrides
  });

  const renderToolbar = async (props: CtPanelToolbarProps = createProps()) => {
    await act(async () => root?.render(<CtPanelToolbar {...props}/>));
  };

  const openMenu = async () => {
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Add apparatus entry"]')?.click());
    return document.body.querySelector<HTMLElement>('.dropdown-menu.show');
  };

  it('renders the apparatus menu outside the toolbar subtree', async () => {
    await renderToolbar();

    const menu = await openMenu();

    expect(menu).not.toBeNull();
    expect(container.contains(menu)).toBe(false);
    expect(menu?.parentElement).toBe(document.body);
  });

  it('calls the selected apparatus callback and closes the menu', async () => {
    const onAddApparatusEntry = vi.fn();
    await renderToolbar(createProps({onAddApparatusEntry}));
    await openMenu();

    const item = document.body.querySelector<HTMLButtonElement>('.dropdown-menu .dropdown-item');
    await act(async () => item?.click());

    expect(onAddApparatusEntry).toHaveBeenCalledWith(0);
    expect(document.body.querySelector('.dropdown-menu.show')).toBeNull();
  });

  it('closes the menu on an outside click', async () => {
    await renderToolbar();
    await openMenu();
    const outsideButton = document.createElement('button');
    document.body.appendChild(outsideButton);

    await act(async () => outsideButton.click());

    expect(document.body.querySelector('.dropdown-menu.show')).toBeNull();
    document.body.removeChild(outsideButton);
  });

  it('closes the menu on Escape', async () => {
    await renderToolbar();
    const menu = await openMenu();

    await act(async () => menu?.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})));

    expect(document.body.querySelector('.dropdown-menu.show')).toBeNull();
  });

  it('keeps the toggle disabled without a column selection', async () => {
    await renderToolbar(createProps({hasColumnSelection: false}));
    const toggle = container.querySelector<HTMLButtonElement>('[aria-label="Add apparatus entry"]');

    expect(toggle?.disabled).toBe(true);
    await act(async () => toggle?.click());
    expect(document.body.querySelector('.dropdown-menu.show')).toBeNull();
  });

  it('removes the portaled menu when unmounted', async () => {
    await renderToolbar();
    expect(await openMenu()).not.toBeNull();

    await act(async () => root?.unmount());
    root = null;

    expect(document.body.querySelector('.dropdown-menu')).toBeNull();
  });
});
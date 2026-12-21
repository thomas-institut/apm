/**
 * @vitest-environment happy-dom
 */

import {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import TagsPage from '@/ReactAPM/Pages/Tags/Tags';
import {TagEditor} from '@/widgets/TagEditor';
import {urlGen} from '@/pages/common/SiteUrlGen';
import {tr} from '@/pages/common/SiteLang';
import {AppContext, AppContextProps} from '@/ReactAPM/App';
import {WebStorageKeyCache} from '@/toolbox/KeyCache/WebStorageKeyCache';

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

type IndexedTag = {
  tag: string;
  entity_ids: number[];
  lemmata: Array<{
    lemma: string;
    table_id: number;
    chunk_id: number;
    from: number;
    to: number;
    title?: string;
    apparatus_type?: string;
  }>;
};

const roots: Root[] = [];
type ApiGet = (url: string, forceGet?: boolean) => Promise<unknown>;

const apiGet = vi.fn<ApiGet>();
const localCache = {
  retrieve: vi.fn<(key: string) => unknown | null>(),
  store: vi.fn<(key: string, data: unknown, ttl: number) => void>(),
};

const createAppContext = (
  userId = 123,
  cache: AppContextProps['localCache'] | typeof localCache = localCache
): AppContextProps => ({
  devMode: false,
  userId,
  userName: 'Test user',
  userIsAdmin: false,
  userCanManageUsers: false,
  baseUrl: '',
  apiBaseUrl: '',
  reactAppBaseUrl: '',
  localCache: cache as unknown as AppContextProps['localCache'],
  apiClient: {get: apiGet} as unknown as AppContextProps['apiClient'],
  versionTag: '',
});

const mount = async (context: AppContextProps = createAppContext()): Promise<{container: HTMLElement; root: Root}> => {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById('root') as HTMLElement;
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(<AppContext.Provider value={context}><TagsPage/></AppContext.Provider>);
  });
  return {container, root};
};

const flushUpdates = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const expectCenteredScopeToggle = (toggle: HTMLSpanElement): void => {
  expect(toggle.style.width).toBe('120px');
  expect(toggle.style.height).toBe('30px');
  expect(toggle.style.boxSizing).toBe('border-box');
  expect(toggle.style.display).toBe('inline-flex');
  expect(toggle.style.alignItems).toBe('center');
  expect(toggle.style.justifyContent).toBe('center');
  expect(toggle.style.textAlign).toBe('center');
  expect(toggle.style.color).toBe('inherit');
  expect(toggle.style.fontSize).toBe('0.9em');
  expect(toggle.style.border).toBe('1px solid gray');
};

beforeEach(() => {
  apiGet.mockReset().mockResolvedValue({status: 'OK', tags: []});
  localCache.retrieve.mockReset().mockReturnValue(null);
  localCache.store.mockReset();
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => {
    roots.splice(0).forEach(root => root.unmount());
  });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('TagsPage', () => {
  it('sets the browser tab title to Tags', async () => {
    document.title = tr('Search');

    await mount();

    expect(document.title).toBe(tr('Tags'));
  });

  it('shows loading while the tag request is pending', async () => {
    let resolveResponse!: (response: unknown) => void;
    const apiPromise = new Promise<unknown>(resolve => {
      resolveResponse = resolve;
    });
    apiGet.mockReturnValue(apiPromise);

    const {container} = await mount();

    expect(container.textContent).toContain('Loading tags...');

    const tags: IndexedTag[] = [{tag: 'system:Alpha', entity_ids: [123], lemmata: []}];
    await act(async () => {
      resolveResponse({status: 'OK', tags});
      await apiPromise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).not.toContain('Loading tags...');
    expect(apiGet).toHaveBeenCalledWith('/api/search/tags', true);
    expect(container.textContent).not.toContain('system:');
    expect(localCache.store).toHaveBeenCalledWith('Tags:system', tags, 300);
  });

  it('switches to authenticated user tags and resets selection and filter', async () => {
    const systemTags: IndexedTag[] = [
      {tag: 'system:Alpha', entity_ids: [123], lemmata: []},
      {tag: 'system:Global', entity_ids: [], lemmata: []},
    ];
    const userTags: IndexedTag[] = [
      {tag: '456:Private', entity_ids: [456], lemmata: []},
      {tag: '789:Other-user', entity_ids: [789], lemmata: []},
      {tag: 'system:Global', entity_ids: [999], lemmata: []},
    ];
    apiGet.mockImplementation(async url => ({status: 'OK', tags: url.endsWith('?scope=user') ? userTags : systemTags}));

    const {container} = await mount(createAppContext(456));
    await flushUpdates();

    const heading = container.querySelector('h1') as HTMLHeadingElement;
    const pageContent = heading.parentElement as HTMLDivElement;
    const tagControls = container.querySelector('[role="group"][aria-label="Tag controls"]') as HTMLDivElement;
    const systemScopeToggle = container.querySelector('.nice-toggle') as HTMLSpanElement;
    const initialFilterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    expect(pageContent.style.display).toBe('flex');
    expect(pageContent.style.flexDirection).toBe('column');
    expect(pageContent.style.width).toBe('100%');
    expect(pageContent.style.gap).toBe('15px');
    expect(heading.textContent).toBe('Tags');
    expect(heading.style.marginBottom).toBe('10px');
    expect(heading.nextElementSibling).toBe(tagControls);
    expect(tagControls.classList.contains('d-flex')).toBe(true);
    expect(tagControls.classList.contains('flex-wrap')).toBe(true);
    expect(tagControls.classList.contains('align-items-end')).toBe(true);
    expect(tagControls.classList.contains('gap-3')).toBe(true);
    expect(tagControls.classList.contains('justify-content-between')).toBe(false);
    expect(tagControls.style.borderTop).toBe('1px solid black');
    expect(tagControls.style.backgroundColor).toBe('#f4f4f4');
    expect(tagControls.contains(systemScopeToggle)).toBe(true);
    expect(tagControls.contains(initialFilterInput)).toBe(true);
    const scopeGroup = container.querySelector('[aria-label="Tag scope"]') as HTMLDivElement;
    const scopeLabel = scopeGroup.querySelector('label') as HTMLLabelElement;
    expect(scopeLabel.textContent).toBe('Scope');
    expect(scopeLabel.classList.contains('fw-bold')).toBe(true);
    expect(scopeLabel.classList.contains('mb-2')).toBe(true);
    expect(scopeLabel.nextElementSibling).toBe(systemScopeToggle);
    const filterGroup = initialFilterInput.parentElement as HTMLDivElement;
    const filterLabel = filterGroup.querySelector('label') as HTMLLabelElement;
    expect(filterLabel.textContent).toBe('Filter');
    expect(filterLabel.classList.contains('fw-bold')).toBe(true);
    expect(filterLabel.classList.contains('mb-2')).toBe(true);
    expect(filterGroup.style.width).toBe('180px');
    expect(filterGroup.style.maxWidth).toBe('100%');
    expect(filterLabel.nextElementSibling).toBe(initialFilterInput);
    expect(initialFilterInput.style.height).toBe(systemScopeToggle.style.height);
    expect(initialFilterInput.style.border).toBe(systemScopeToggle.style.border);
    expect(initialFilterInput.hasAttribute('placeholder')).toBe(false);
    expect(tagControls.contains(scopeGroup)).toBe(true);
    expect(tagControls.contains(filterGroup)).toBe(true);
    expect(systemScopeToggle.textContent).toContain('System');
    expect(systemScopeToggle.querySelector('.fa-toggle-on')).not.toBeNull();
    expect(systemScopeToggle.classList.contains('on')).toBe(true);
    expectCenteredScopeToggle(systemScopeToggle);

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Alpha') as HTMLButtonElement).click();
    });
    const filterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'alpha');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    await act(async () => {
      (container.querySelector('.nice-toggle') as HTMLSpanElement).click();
    });
    await flushUpdates();

    expect(apiGet).toHaveBeenNthCalledWith(2, '/api/search/tags?scope=user', true);
    expect(localCache.retrieve).toHaveBeenCalledWith('Tags:user:456');
    expect(localCache.store).toHaveBeenCalledWith('Tags:user:456', userTags, 300);
    const userScopeToggle = container.querySelector('.nice-toggle') as HTMLSpanElement;
    expect(userScopeToggle.textContent).toContain('User');
    expect(userScopeToggle.querySelector('.fa-toggle-off')).not.toBeNull();
    expect(userScopeToggle.classList.contains('off')).toBe(true);
    expectCenteredScopeToggle(userScopeToggle);
    const userFilterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    expect(userFilterInput.style.height).toBe(userScopeToggle.style.height);
    expect(userFilterInput.style.border).toBe(userScopeToggle.style.border);
    expect(userFilterInput.hasAttribute('placeholder')).toBe(false);
    expect((container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement).value).toBe('');
    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();
    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Private']);
    expect(container.textContent).not.toContain('Global');
    expect(container.textContent).not.toContain('456:');

    await act(async () => userScopeToggle.click());
    await flushUpdates();

    expect(apiGet).toHaveBeenNthCalledWith(3, '/api/search/tags', true);
    expect(localCache.retrieve).toHaveBeenCalledWith('Tags:system');
    const returnedScopeToggle = container.querySelector('.nice-toggle') as HTMLSpanElement;
    expect(returnedScopeToggle.textContent).toContain('System');
    expect(returnedScopeToggle.querySelector('.fa-toggle-on')).not.toBeNull();
    expect(returnedScopeToggle.classList.contains('on')).toBe(true);
    expectCenteredScopeToggle(returnedScopeToggle);
    expect(container.textContent).toContain('Alpha');
  });

  it('ignores a pending response from the previous scope after switching', async () => {
    let resolveSystemResponse!: (response: unknown) => void;
    let resolveUserResponse!: (response: unknown) => void;
    const systemPromise = new Promise<unknown>(resolve => {
      resolveSystemResponse = resolve;
    });
    const userPromise = new Promise<unknown>(resolve => {
      resolveUserResponse = resolve;
    });
    apiGet.mockImplementation(url => url.endsWith('?scope=user') ? userPromise : systemPromise);

    const {container} = await mount(createAppContext(456));
    await flushUpdates();

    await act(async () => {
      (container.querySelector('.nice-toggle') as HTMLSpanElement).click();
    });
    await flushUpdates();

    await act(async () => {
      resolveUserResponse({status: 'OK', tags: [{tag: '456:Current', entity_ids: [], lemmata: []}]});
      await userPromise;
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Current');

    await act(async () => {
      resolveSystemResponse({status: 'OK', tags: [{tag: 'system:Stale', entity_ids: [], lemmata: []}]});
      await systemPromise;
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Current');
    expect(container.textContent).not.toContain('Stale');
    expect(localCache.store).toHaveBeenCalledTimes(1);
    expect(localCache.store).toHaveBeenCalledWith('Tags:user:456', [{tag: '456:Current', entity_ids: [], lemmata: []}], 300);
  });

  it('ignores a pending API response after the page unmounts', async () => {
    let resolveResponse!: (response: unknown) => void;
    const apiPromise = new Promise<unknown>(resolve => {
      resolveResponse = resolve;
    });
    apiGet.mockReturnValue(apiPromise);

    const {root} = await mount();

    await act(async () => {
      root.unmount();
    });
    roots.splice(roots.indexOf(root), 1);

    await act(async () => {
      resolveResponse({status: 'OK', tags: [{tag: 'system:Alpha', entity_ids: [], lemmata: []}]});
      await apiPromise;
      await Promise.resolve();
    });

    expect(localCache.store).not.toHaveBeenCalled();
  });

  it('loads full tag objects but displays, sorts, and filters only tag names', async () => {
    const tags: IndexedTag[] = [
      {
        tag: 'system:Zeta',
        entity_ids: [123],
        lemmata: [{lemma: 'hidden lemma', table_id: 42, chunk_id: 1, from: 0, to: 3}],
      },
      {
        tag: 'system:Alpha',
        entity_ids: [456],
        lemmata: [{lemma: 'another hidden lemma', table_id: 43, chunk_id: 2, from: 4, to: 5}],
      },
      {tag: 'project:Hidden', entity_ids: [999], lemmata: []},
    ];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    expect(apiGet).toHaveBeenCalledOnce();
    expect(apiGet).toHaveBeenCalledWith('/api/search/tags', true);
    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha', 'Zeta']);
    expect(container.textContent).not.toContain('system:');
    expect(container.textContent).not.toContain('Hidden');
    expect(container.textContent).not.toContain('123');
    expect(container.textContent).not.toContain('hidden lemma');

    const filterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'alpha');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha']);
  });

  it('uses complete cached tag objects without making an API request', async () => {
    const tags: IndexedTag[] = [{
      tag: 'system:Cached',
      entity_ids: [123],
      lemmata: [{lemma: 'cached lemma', table_id: 42, chunk_id: 1, from: 0, to: 3}],
    }, {tag: 'user:Private', entity_ids: [456], lemmata: []}];
    localCache.retrieve.mockReturnValue(tags);

    const {container} = await mount();
    await flushUpdates();

    expect(apiGet).not.toHaveBeenCalled();
    expect(localCache.retrieve).toHaveBeenCalledWith('Tags:system');
    expect(localCache.store).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('system:');
    expect(container.textContent).not.toContain('Private');
    await act(async () => container.querySelector('button')?.click());
    expect(container.textContent).toContain('123');
    expect(container.textContent).toContain('cached lemma');
  });

  it('treats a cached empty array as a valid cache hit', async () => {
    localCache.retrieve.mockReturnValue([]);

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('No tags found.');
    expect(container.querySelector('[role="group"][aria-label="Tag controls"] .nice-toggle')).not.toBeNull();
    expect(container.querySelector('[role="group"][aria-label="Tag controls"] input[aria-label="Filter tags"]')).toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('fetches again after the local cache entry expires', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const expiringCache = new WebStorageKeyCache('local', 'tags-cache-test', 'tags-cache-test:');
    expiringCache.store('Tags:system', [{tag: 'system:Expired', entity_ids: [], lemmata: []}], 1);
    vi.setSystemTime(new Date('2026-01-01T00:00:02Z'));
    const tags: IndexedTag[] = [{tag: 'system:Fresh', entity_ids: [789], lemmata: []}];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount(createAppContext(123, expiringCache));
    await flushUpdates();

    expect(apiGet).toHaveBeenCalledWith('/api/search/tags', true);
    expect(container.textContent).toContain('Fresh');
    expect(container.textContent).not.toContain('Expired');
    expiringCache.delete('Tags:system');
  });

  it('uses the shared system cache key independently of the user ID', async () => {
    const tags: IndexedTag[] = [{tag: 'system:Beta', entity_ids: [456], lemmata: []}];
    localCache.retrieve.mockReturnValue(tags);

    const context = createAppContext(456);
    const {container, root} = await mount(context);
    await flushUpdates();

    expect(localCache.retrieve).toHaveBeenCalledWith('Tags:system');
    expect(apiGet).not.toHaveBeenCalled();
    expect(localCache.store).not.toHaveBeenCalled();

    await act(async () => {
      root.render(<AppContext.Provider value={{...context, userId: 789}}><TagsPage/></AppContext.Provider>);
    });
    await flushUpdates();

    expect(localCache.retrieve).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Beta');
  });

  it('fetches after a cache miss and stores under the shared system key', async () => {
    const tags: IndexedTag[] = [{tag: 'system:Beta', entity_ids: [456], lemmata: []}];
    localCache.retrieve.mockReturnValue(null);
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount(createAppContext(456));
    await flushUpdates();

    expect(localCache.retrieve).toHaveBeenCalledWith('Tags:system');
    expect(apiGet).toHaveBeenCalledWith('/api/search/tags', true);
    expect(localCache.store).toHaveBeenCalledWith('Tags:system', tags, 300);
    expect(container.textContent).toContain('Beta');
  });

  it('shows successfully loaded tags even if storing them in the cache fails', async () => {
    const tags: IndexedTag[] = [{tag: 'system:Alpha', entity_ids: [123], lemmata: []}];
    apiGet.mockResolvedValue({status: 'OK', tags});
    localCache.store.mockImplementation(() => {
      throw new Error('Local storage unavailable');
    });

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).not.toContain('Error loading tags.');
  });

  it('shows entity IDs and linked lemmata when a tag is selected', async () => {
    const tags: IndexedTag[] = [{
      tag: 'system:Alpha',
      entity_ids: [123, 456],
      lemmata: [
        {lemma: 'lemma one', table_id: 42, chunk_id: 1, from: 0, to: 3, title: 'Edition One', apparatus_type: 'criticus'},
        {lemma: 'lemma two', table_id: 43, chunk_id: 2, from: 4, to: 5, apparatus_type: 'criticus'},
      ],
    }];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).not.toContain('123');
    expect(container.textContent).not.toContain('lemma one');

    await act(async () => {
      container.querySelector('button')?.click();
    });

    expect(container.textContent).toContain('123');
    expect(container.textContent).toContain('456');
    const heading = container.querySelector('h2') as HTMLHeadingElement;
    const headingButton = heading.querySelector('button') as HTMLButtonElement;
    expect(headingButton.textContent).toBe('Alpha');
    expect(headingButton.getAttribute('aria-pressed')).toBe('true');
    expect(headingButton.style.fontSize).toBe('1.1em');
    expect(headingButton.style.padding).toBe('5px 9px');
    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha']);
    expect(heading.compareDocumentPosition(container.querySelector('ul') as HTMLUListElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const links = Array.from(container.querySelectorAll('a'));
    expect(links.map(link => link.textContent)).toEqual(['lemma one', 'lemma two']);
    expect(links.map(link => link.parentElement?.textContent?.trim())).toEqual([
      'lemma one (Edition One, Table ID: 42, Chunk: 1)',
      'lemma two (No Title, Table ID: 43, Chunk: 2)',
    ]);
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      urlGen.siteChunkEdition(42),
      urlGen.siteChunkEdition(43),
    ]);
    links.forEach(link => {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    });
  });

  it('moves the selected tag to the detail heading and switches or clears it', async () => {
    const tags: IndexedTag[] = [
      {tag: 'system:Alpha', entity_ids: [123], lemmata: []},
      {tag: 'system:Beta', entity_ids: [456], lemmata: []},
      {tag: 'system:Gamma', entity_ids: [789], lemmata: []},
    ];
    const alphaPalette = {
      chipBackground: 'rgb(1, 2, 3)',
      chipBorder: 'rgb(4, 5, 6)',
      chipText: 'black',
      chipActiveBackground: 'rgb(7, 8, 9)',
      chipActiveBorder: 'rgb(10, 11, 12)',
      chipActiveText: 'black',
      highlightBackground: 'rgb(13, 14, 15)',
    };
    const getTagColorPalette = vi.spyOn(TagEditor.prototype, 'getTagColorPalette')
      .mockReturnValue(alphaPalette);
    const setTagActivationStatus = vi.spyOn(TagEditor.prototype, 'setTagActivationStatus');
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    const buttons = Array.from(container.querySelectorAll('button'));
    const betaSizeBeforeSelection = [
      buttons[1].style.fontSize,
      buttons[1].style.fontWeight,
      buttons[1].style.padding,
      buttons[1].style.transform,
      buttons[1].style.margin,
    ];
    expect(getTagColorPalette).toHaveBeenCalledWith('Alpha');
    expect(buttons[0].style.backgroundColor).toBe(alphaPalette.chipBackground);
    expect(buttons[0].style.border).toBe(`1px solid ${alphaPalette.chipBorder}`);
    expect(buttons[0].style.padding).toBe('3px 7px');
    expect(buttons[0].style.color).toBe(alphaPalette.chipText);
    expect(buttons.map(button => button.style.filter)).toEqual(['', '', '']);

    await act(async () => {
      buttons[0].click();
    });

    const selectedHeadingButton = container.querySelector('h2 button') as HTMLButtonElement;
    const remainingButtons = Array.from(container.querySelectorAll('button')).filter(button => !button.closest('h2'));
    expect(selectedHeadingButton.textContent).toBe('Alpha');
    expect(selectedHeadingButton.getAttribute('aria-pressed')).toBe('true');
    expect(setTagActivationStatus).toHaveBeenCalledWith('Alpha', true);
    expect(selectedHeadingButton.style.backgroundColor).toBe(alphaPalette.chipBackground);
    expect(selectedHeadingButton.style.border).toBe(`1px solid ${alphaPalette.chipActiveBorder}`);
    expect(selectedHeadingButton.style.boxShadow).toBe(`inset 0 0 0 1px ${alphaPalette.chipActiveBorder}`);
    expect(selectedHeadingButton.style.color).toBe(alphaPalette.chipText);
    expect(selectedHeadingButton.style.filter).toBe('');
    expect(selectedHeadingButton.style.fontSize).toBe('1.1em');
    expect(selectedHeadingButton.style.fontWeight).toBe('600');
    expect(selectedHeadingButton.style.padding).toBe('5px 9px');
    expect(remainingButtons.map(button => button.textContent)).toEqual(['Beta', 'Gamma']);
    expect(remainingButtons.map(button => button.style.filter)).toEqual(['', '']);
    expect([
      remainingButtons[0].style.fontSize,
      remainingButtons[0].style.fontWeight,
      remainingButtons[0].style.padding,
      remainingButtons[0].style.transform,
      remainingButtons[0].style.margin,
    ]).toEqual(betaSizeBeforeSelection);
    expect(remainingButtons[0].disabled).toBe(false);
    expect(container.textContent).toContain('123');

    await act(async () => {
      remainingButtons[0].click();
    });

    expect(container.textContent).toContain('456');
    expect(container.textContent).not.toContain('123');
    const betaHeadingButton = container.querySelector('h2 button') as HTMLButtonElement;
    const alphaButton = Array.from(container.querySelectorAll('button')).find(button => !button.closest('h2')) as HTMLButtonElement;
    expect(betaHeadingButton.textContent).toBe('Beta');
    expect(betaHeadingButton.getAttribute('aria-pressed')).toBe('true');
    expect(betaHeadingButton.style.boxShadow).toBe(`inset 0 0 0 1px ${alphaPalette.chipActiveBorder}`);
    expect(betaHeadingButton.style.border).toBe(`1px solid ${alphaPalette.chipActiveBorder}`);
    expect(alphaButton.textContent).toBe('Alpha');
    expect(alphaButton.style.border).toBe(`1px solid ${alphaPalette.chipBorder}`);
    expect(alphaButton.style.boxShadow).toBe('');
    expect(alphaButton.style.filter).toBe('');
    expect(betaHeadingButton.style.filter).toBe('');
    expect(setTagActivationStatus).toHaveBeenCalledWith('Alpha', false);
    expect(setTagActivationStatus).toHaveBeenCalledWith('Beta', true);

    await act(async () => {
      betaHeadingButton.click();
    });

    const restoredButtons = Array.from(container.querySelectorAll('button'));
    expect(restoredButtons.map(button => button.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(restoredButtons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
    expect(restoredButtons.map(button => button.style.filter)).toEqual(['', '', '']);
    expect(restoredButtons.map(button => button.style.boxShadow)).toEqual(['', '', '']);
    expect(setTagActivationStatus).toHaveBeenLastCalledWith('Beta', false);
    expect(container.querySelector('section[aria-label="Beta details"]')).toBeNull();
  });

  it('clears the selected tag on blank-area clicks and keeps interactive clicks', async () => {
    const tags: IndexedTag[] = [{
      tag: 'system:Alpha',
      entity_ids: [123],
      lemmata: [{lemma: 'lemma one', table_id: 42, chunk_id: 1, from: 0, to: 3}],
    }];
    const setTagActivationStatus = vi.spyOn(TagEditor.prototype, 'setTagActivationStatus');
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    const initialButton = container.querySelector('button') as HTMLButtonElement;
    await act(async () => initialButton.click());
    const button = container.querySelector('h2 button') as HTMLButtonElement;

    const filterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    await act(async () => filterInput.click());
    expect(button.getAttribute('aria-pressed')).toBe('true');

    const tagList = Array.from(container.querySelectorAll('div')).find(element => element.style.lineHeight === '2') as HTMLElement;
    await act(async () => tagList.click());
    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();
    expect(setTagActivationStatus).toHaveBeenLastCalledWith('Alpha', false);

    const restoredButton = container.querySelector('button') as HTMLButtonElement;
    await act(async () => restoredButton.click());
    const details = container.querySelector('section[aria-label="Alpha details"]') as HTMLElement;
    await act(async () => details.click());
    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();

    const buttonAfterDetailClick = container.querySelector('button') as HTMLButtonElement;
    await act(async () => buttonAfterDetailClick.click());
    const link = container.querySelector('a') as HTMLAnchorElement;
    link.addEventListener('click', event => event.preventDefault(), {once: true});
    await act(async () => link.click());
    const selectedButton = container.querySelector('h2 button') as HTMLButtonElement;
    expect(selectedButton.getAttribute('aria-pressed')).toBe('true');

    await act(async () => document.body.click());
    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();
    expect(setTagActivationStatus).toHaveBeenLastCalledWith('Alpha', false);
  });

  it('keeps every unselected chip at normal saturation while a tag is selected', async () => {
    const tags: IndexedTag[] = [
      {tag: 'system:Alpha', entity_ids: [123], lemmata: []},
      {tag: 'system:Beta', entity_ids: [456], lemmata: []},
    ];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    await act(async () => (container.querySelector('button') as HTMLButtonElement).click());

    const chips = Array.from(container.querySelectorAll('button'));
    expect(chips.map(chip => chip.style.filter)).toEqual(['', '']);
  });

  it('renders only available associations and clears a selection hidden by the filter', async () => {
    const tags: IndexedTag[] = [
      {
        tag: 'system:Alpha',
        entity_ids: [],
        lemmata: [{lemma: 'lemma one', table_id: 42, chunk_id: 1, from: 0, to: 3}],
      },
      {tag: 'system:Beta', entity_ids: [456], lemmata: []},
      {tag: 'system:Gamma', entity_ids: [], lemmata: []},
    ];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    const buttons = Array.from(container.querySelectorAll('button'));
    await act(async () => {
      buttons[0].click();
    });
    const alphaDetails = container.querySelector('section[aria-label="Alpha details"]') as HTMLElement;
    expect(alphaDetails.querySelectorAll('ul')).toHaveLength(1);
    expect(alphaDetails.textContent).toContain('lemma one');
    expect(alphaDetails.textContent).not.toContain('No entity IDs found.');
    expect(alphaDetails.textContent).not.toContain('No lemmata found.');

    const betaButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Beta') as HTMLButtonElement;
    await act(async () => betaButton.click());
    const betaDetails = container.querySelector('section[aria-label="Beta details"]') as HTMLElement;
    expect(betaDetails.querySelectorAll('ul')).toHaveLength(1);
    expect(betaDetails.textContent).toContain('456');
    expect(betaDetails.textContent).not.toContain('No lemmata found.');

    const gammaButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Gamma') as HTMLButtonElement;
    await act(async () => gammaButton.click());
    const gammaDetails = container.querySelector('section[aria-label="Gamma details"]') as HTMLElement;
    expect(gammaDetails.querySelectorAll('ul')).toHaveLength(0);
    expect(gammaDetails.textContent).toBe('Gamma');

    const filterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'beta');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();
    expect(container.textContent).not.toContain('No entity IDs found.');
    expect(container.textContent).not.toContain('No lemmata found.');
  });

  it('restores normal chip colors when the selected tag is filtered out', async () => {
    const tags: IndexedTag[] = [
      {tag: 'system:Alpha', entity_ids: [123], lemmata: []},
      {tag: 'system:Beta', entity_ids: [456], lemmata: []},
    ];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    const buttons = Array.from(container.querySelectorAll('button'));
    await act(async () => {
      buttons[0].click();
    });
    const betaButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Beta') as HTMLButtonElement;
    expect(betaButton.style.filter).toBe('');

    const filterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'beta');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    const visibleButtons = Array.from(container.querySelectorAll('button'));
    expect(visibleButtons.map(button => button.textContent)).toEqual(['Beta']);
    expect(visibleButtons[0].getAttribute('aria-pressed')).toBe('false');
    expect(visibleButtons[0].style.filter).toBe('');
    expect(visibleButtons[0].disabled).toBe(false);
    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();
  });

  it('keeps the single filtered tag as a match while it is displayed in the detail heading', async () => {
    const tags: IndexedTag[] = [{tag: 'system:Alpha', entity_ids: [123], lemmata: []}];
    apiGet.mockResolvedValue({status: 'OK', tags});

    const {container} = await mount();
    await flushUpdates();

    const filterInput = container.querySelector('input[aria-label="Filter tags"]') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'alpha');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    await act(async () => container.querySelector('button')?.click());

    expect(container.querySelector('h2 button')?.textContent).toBe('Alpha');
    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha']);
    expect(container.textContent).not.toContain('No tags match the filter.');

    const selectedTagButton = container.querySelector('h2 button') as HTMLButtonElement;
    await act(async () => selectedTagButton.click());

    expect(container.querySelector('h2')).toBeNull();
    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha']);
    expect(container.textContent).not.toContain('No tags match the filter.');
  });

  it('shows the empty-index message for an empty successful response', async () => {
    apiGet.mockResolvedValue({status: 'OK', tags: []});

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('No tags found.');
    expect(container.textContent).not.toContain('Error loading tags.');
  });

  it('shows an error for an API client failure instead of treating it as an empty index', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    apiGet.mockRejectedValue(new Error('Typesense query problem'));

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('Error loading tags.');
    expect(container.textContent).not.toContain('No tags found.');
    expect(localCache.store).not.toHaveBeenCalled();
  });

  it('shows an error for a non-OK API status', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    apiGet.mockResolvedValue({status: 'Typesense query problem', tags: []});

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('Error loading tags.');
    expect(container.textContent).not.toContain('No tags found.');
    expect(localCache.store).not.toHaveBeenCalled();
  });
});

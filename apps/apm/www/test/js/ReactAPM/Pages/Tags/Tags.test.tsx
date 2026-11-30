/**
 * @vitest-environment happy-dom
 */

import {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import TagsPage from '@/ReactAPM/Pages/Tags/Tags';
import {TagEditor} from '@/widgets/TagEditor';
import {urlGen} from '@/pages/common/SiteUrlGen';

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

const mount = async (): Promise<{container: HTMLElement; root: Root}> => {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById('root') as HTMLElement;
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(<TagsPage/>);
  });
  return {container, root};
};

const createResponse = (data: unknown, ok = true, status = 200): Response => ({
  ok,
  status,
  json: vi.fn().mockResolvedValue(data),
} as unknown as Response);

const flushUpdates = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

afterEach(async () => {
  await act(async () => {
    roots.splice(0).forEach(root => root.unmount());
  });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('TagsPage', () => {
  it('shows loading while the tag request is pending', async () => {
    let resolveResponse!: (response: Response) => void;
    const fetchPromise = new Promise<Response>(resolve => {
      resolveResponse = resolve;
    });
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(fetchPromise));

    const {container} = await mount();

    expect(container.textContent).toContain('Loading tags...');

    const tags: IndexedTag[] = [{tag: 'Alpha', entity_ids: [123], lemmata: []}];
    await act(async () => {
      resolveResponse(createResponse({status: 'OK', tags}));
      await fetchPromise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).not.toContain('Loading tags...');
  });

  it('aborts the pending request when the page unmounts', async () => {
    const fetchMock = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetchMock);

    const {root} = await mount();
    const signal = fetchMock.mock.calls[0][1]?.signal;

    await act(async () => {
      root.unmount();
    });
    roots.splice(roots.indexOf(root), 1);

    expect(signal?.aborted).toBe(true);
  });

  it('loads full tag objects but displays, sorts, and filters only tag names', async () => {
    const tags: IndexedTag[] = [
      {
        tag: 'Zeta',
        entity_ids: [123],
        lemmata: [{lemma: 'hidden lemma', table_id: 42, chunk_id: 1, from: 0, to: 3}],
      },
      {
        tag: 'Alpha',
        entity_ids: [456],
        lemmata: [{lemma: 'another hidden lemma', table_id: 43, chunk_id: 2, from: 4, to: 5}],
      },
    ];
    const fetchMock = vi.fn().mockResolvedValue(createResponse({status: 'OK', tags}));
    vi.stubGlobal('fetch', fetchMock);

    const {container} = await mount();
    await flushUpdates();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith('/api/search/tags', expect.objectContaining({signal: expect.any(AbortSignal)}));
    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha', 'Zeta']);
    expect(container.textContent).not.toContain('123');
    expect(container.textContent).not.toContain('hidden lemma');

    const filterInput = container.querySelector('input') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'alpha');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    expect(Array.from(container.querySelectorAll('button')).map(button => button.textContent)).toEqual(['Alpha']);
  });

  it('shows entity IDs and linked lemmata when a tag is selected', async () => {
    const tags: IndexedTag[] = [{
      tag: 'Alpha',
      entity_ids: [123, 456],
      lemmata: [
        {lemma: 'lemma one', table_id: 42, chunk_id: 1, from: 0, to: 3, title: 'Edition One', apparatus_type: 'criticus'},
        {lemma: 'lemma two', table_id: 43, chunk_id: 2, from: 4, to: 5, apparatus_type: 'criticus'},
      ],
    }];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse({status: 'OK', tags})));

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).not.toContain('123');
    expect(container.textContent).not.toContain('lemma one');

    await act(async () => {
      container.querySelector('button')?.click();
    });

    expect(container.textContent).toContain('123');
    expect(container.textContent).toContain('456');
    expect(container.querySelector('h2')).toBeNull();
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

  it('switches and clears the selected tag and uses TagEditor active colors', async () => {
    const tags: IndexedTag[] = [
      {tag: 'Alpha', entity_ids: [123], lemmata: []},
      {tag: 'Beta', entity_ids: [456], lemmata: []},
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
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse({status: 'OK', tags})));

    const {container} = await mount();
    await flushUpdates();

    const buttons = Array.from(container.querySelectorAll('button'));
    expect(getTagColorPalette).toHaveBeenCalledWith('Alpha');
    expect(buttons[0].style.backgroundColor).toBe(alphaPalette.chipBackground);
    expect(buttons[0].style.border).toBe(`1px solid ${alphaPalette.chipBorder}`);
    expect(buttons[0].style.fontSize).toBe('1em');
    expect(buttons[0].style.fontWeight).toBe('400');
    expect(buttons[0].style.transform).toBe('scale(1)');
    expect(buttons[0].style.padding).toBe('3px 7px');

    await act(async () => {
      buttons[0].click();
    });

    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(setTagActivationStatus).toHaveBeenCalledWith('Alpha', true);
    expect(buttons[0].style.backgroundColor).toBe(alphaPalette.chipActiveBackground);
    expect(buttons[0].style.border).toBe(`2px solid ${alphaPalette.chipActiveBorder}`);
    expect(buttons[0].style.fontSize).toBe('1.05em');
    expect(buttons[0].style.fontWeight).toBe('600');
    expect(buttons[0].style.transform).toBe('scale(1.05)');
    expect(container.textContent).toContain('123');

    await act(async () => {
      buttons[1].click();
    });

    expect(container.textContent).toContain('456');
    expect(container.textContent).not.toContain('123');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].style.transform).toBe('scale(1)');
    expect(buttons[1].style.transform).toBe('scale(1.05)');
    expect(setTagActivationStatus).toHaveBeenCalledWith('Alpha', false);
    expect(setTagActivationStatus).toHaveBeenCalledWith('Beta', true);

    await act(async () => {
      buttons[1].click();
    });

    expect(buttons[1].getAttribute('aria-pressed')).toBe('false');
    expect(setTagActivationStatus).toHaveBeenLastCalledWith('Beta', false);
    expect(container.querySelector('section[aria-label="Beta details"]')).toBeNull();
  });

  it('shows empty associations and clears a selection hidden by the filter', async () => {
    const tags: IndexedTag[] = [
      {tag: 'Alpha', entity_ids: [], lemmata: []},
      {tag: 'Beta', entity_ids: [456], lemmata: []},
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse({status: 'OK', tags})));

    const {container} = await mount();
    await flushUpdates();

    const buttons = Array.from(container.querySelectorAll('button'));
    await act(async () => {
      buttons[0].click();
    });
    expect(container.textContent).toContain('No entity IDs found.');
    expect(container.textContent).toContain('No lemmata found.');

    const filterInput = container.querySelector('input') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'beta');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    expect(container.querySelector('section[aria-label="Alpha details"]')).toBeNull();
    expect(container.textContent).not.toContain('No entity IDs found.');
  });

  it('shows the empty-index message for an empty successful response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse({status: 'OK', tags: []})));

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('No tags found.');
    expect(container.textContent).not.toContain('Error loading tags.');
  });

  it('shows an error for an HTTP failure instead of treating it as an empty index', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse({status: 'Typesense query problem'}, false, 500)));

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('Error loading tags.');
    expect(container.textContent).not.toContain('No tags found.');
  });

  it('shows an error for a non-OK API status', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse({status: 'Typesense query problem', tags: []})));

    const {container} = await mount();
    await flushUpdates();

    expect(container.textContent).toContain('Error loading tags.');
    expect(container.textContent).not.toContain('No tags found.');
  });
});

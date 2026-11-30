/**
 * @vitest-environment happy-dom
 */

import {act} from 'react';
import {createRoot, Root} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import TagsPage from '@/ReactAPM/Pages/Tags/Tags';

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
    expect(Array.from(container.querySelectorAll('span')).map(span => span.textContent)).toEqual(['Alpha', 'Zeta']);
    expect(container.textContent).not.toContain('123');
    expect(container.textContent).not.toContain('hidden lemma');

    const filterInput = container.querySelector('input') as HTMLInputElement;
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(filterInput, 'alpha');
      filterInput.dispatchEvent(new Event('input', {bubbles: true}));
    });

    expect(Array.from(container.querySelectorAll('span')).map(span => span.textContent)).toEqual(['Alpha']);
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

/**
 * @vitest-environment happy-dom
 */

import React from 'react';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRoot, Root } from 'react-dom/client';
import TagsPage from '@/ReactAPM/Pages/Tags/Tags';

// @ts-expect-error test-only global binding
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement;

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  container = document.getElementById('root') as HTMLDivElement;
});

afterEach(() => {
  if (root) {
    root.unmount();
    root = undefined;
  }
});

async function renderTagsPage() {
  root = createRoot(container);
  await act(async () => {
    root!.render(<TagsPage />);
  });
}

describe('TagsPage', () => {
  it('renders the title and filter input field', async () => {
    await renderTagsPage();

    const heading = container.querySelector('h1');
    expect(heading).not.toBeNull();
    expect(heading?.textContent).toBe('Tags');

    const label = container.querySelector('label');
    expect(label).not.toBeNull();
    expect(label?.textContent).toBe('Filter');

    const input = container.querySelector('input[type="text"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.placeholder).toBe('Filter');
  });

  it('renders exactly 50 tags in alphabetical order initially', async () => {
    await renderTagsPage();

    const tagSpans = container.querySelectorAll('span');
    expect(tagSpans.length).toBe(50);

    // Get all text contents of the tags
    const tagTexts = Array.from(tagSpans).map(span => span.textContent?.trim() ?? '');
    
    // Create a sorted copy of the tags list and compare
    const sortedCopy = [...tagTexts].sort((a, b) => a.localeCompare(b));
    expect(tagTexts).toEqual(sortedCopy);

    // Verify some specific tags are present
    expect(tagTexts).toContain('Abbreviation');
    expect(tagTexts).toContain('Manuscript');
    expect(tagTexts).toContain('Xylography');
  });

  it('filters the tags list based on search input (case-insensitive)', async () => {
    await renderTagsPage();

    const input = container.querySelector('input[type="text"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    // Type "la" to filter
    await act(async () => {
      input.value = 'la';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Check filtered spans
    const filteredSpans = container.querySelectorAll('span');
    // Let's verify all remaining spans actually contain "la" (case-insensitive)
    expect(filteredSpans.length).toBeLessThan(50);
    expect(filteredSpans.length).toBeGreaterThan(0);

    filteredSpans.forEach(span => {
      expect(span.textContent?.toLowerCase()).toContain('la');
    });

    // Type a non-existent tag name e.g. "XYZDoesNotExist"
    await act(async () => {
      input.value = 'XYZDoesNotExist';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const finalSpans = container.querySelectorAll('span');
    expect(finalSpans.length).toBe(0);

    const noTagsMsg = container.querySelector('.text-muted');
    expect(noTagsMsg).not.toBeNull();
    expect(noTagsMsg?.textContent).toContain('No tags found.');
  });
});

/**
 * @vitest-environment happy-dom
 */

import { describe, it, expect } from 'vitest';
import TagsPage from '@/ReactAPM/Pages/Tags/Tags';

describe('TagsPage', () => {
  it('should be defined', () => {
    expect(TagsPage).toBeDefined();
  });
});

import React, { useContext, useEffect, useMemo, useState } from 'react';
import NormalPageContainer from "@/ReactAPM/NormalPageContainer";
import { Form } from 'react-bootstrap';
import NiceToggle from '@/ReactAPM/Components/NiceToggle/NiceToggle';
import { TagEditor } from '@/widgets/TagEditor';
import { urlGen } from '@/pages/common/SiteUrlGen';
import {tr} from '@/pages/common/SiteLang';
import { AppContext } from '@/ReactAPM/App';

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

const TagsCacheTtl = 300;
type TagScope = 'system' | 'user';
const SystemTagPrefix = 'system:';

const getTagPrefix = (scope: TagScope, userId: number): string => scope === 'system' ? SystemTagPrefix : `${userId}:`;

const getTagsCacheKey = (scope: TagScope, userId: number): string => scope === 'system'
  ? 'Tags:system'
  : `Tags:user:${userId}`;

const getVisibleTags = (indexedTags: IndexedTag[], tagPrefix: string): IndexedTag[] => indexedTags
  .filter(({tag}) => tag.startsWith(tagPrefix))
  .map(({tag, ...data}) => ({...data, tag: tag.slice(tagPrefix.length)}));

const createTagEditorAdapter = (): TagEditor => {
  const tagEditor = Object.create(TagEditor.prototype) as TagEditor;
  Object.assign(tagEditor, {
    activeTags: new Set<string>(),
    options: {containerIdPrefix: 'tags-page'},
  });
  return tagEditor;
};

const getTagStyle = (tag: string, isActive: boolean, tagEditor: TagEditor): React.CSSProperties => {
  const palette = tagEditor.getTagColorPalette(tag);
  return {
    display: 'inline-block',
    backgroundColor: palette.chipBackground,
    border: `1px solid ${isActive ? palette.chipActiveBorder : palette.chipBorder}`,
    boxShadow: isActive ? `inset 0 0 0 1px ${palette.chipActiveBorder}` : undefined,
    borderRadius: '3px',
    padding: '3px 7px',
    margin: '3px 4px',
    lineHeight: '1.05',
    verticalAlign: 'middle',
    color: palette.chipText,
    cursor: 'pointer',
    userSelect: 'none'
  };
};

export default function TagsPage() {
  const {apiClient, localCache, userId} = useContext(AppContext);
  const [scope, setScope] = useState<TagScope>('system');
  const [filter, setFilter] = useState('');
  const [selectedTagName, setSelectedTagName] = useState<string | null>(null);
  const [tagEditor] = useState(createTagEditorAdapter);
  const [tags, setTags] = useState<IndexedTag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const tagPrefix = getTagPrefix(scope, userId);
  const cacheKey = getTagsCacheKey(scope, userId);

  useEffect(() => {
    document.title = tr('Tags');
  }, []);

  useEffect(() => {
    let isActive = true;

    setTags([]);
    setIsLoading(true);
    setHasLoadError(false);

    const loadTags = async () => {
      try {
        let cachedTags: IndexedTag[] | null = null;
        try {
          cachedTags = localCache.retrieve(cacheKey) as IndexedTag[] | null;
        } catch {
          // A cache read failure should fall back to the API.
        }

        if (cachedTags !== null) {
          if (isActive) {
            setTags(getVisibleTags(cachedTags, tagPrefix));
          }
          return;
        }

        const data = await apiClient.get(urlGen.apiSearchTags(scope), true) as {
          status: string;
          tags?: IndexedTag[];
          errorData?: string;
        };
        if (data.status !== 'OK' || !Array.isArray(data.tags)) {
          throw new Error(data.errorData ?? `Tags API returned status '${data.status}'`);
        }

        if (!isActive) {
          return;
        }

        try {
          localCache.store(cacheKey, data.tags, TagsCacheTtl);
        } catch {
          // A cache write failure should not prevent displaying successfully loaded tags.
        }
        setTags(getVisibleTags(data.tags, tagPrefix));
      } catch (error) {
        if (!isActive) {
          return;
        }
        console.error('Error loading tags:', error);
        setHasLoadError(true);
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    void loadTags();

    return () => {
      isActive = false;
    };
  }, [apiClient, localCache, scope, tagPrefix, cacheKey]);

  // alphabetic order
  const sortedTags = useMemo(() => {
    return [...tags].sort((a, b) => a.tag.localeCompare(b.tag));
  }, [tags]);

  // filter tags
  const filteredTags = useMemo(() => {
    const trimmedFilter = filter.trim().toLowerCase();
    if (!trimmedFilter) {
      return sortedTags;
    }
    return sortedTags.filter(tag => tag.tag.toLowerCase().includes(trimmedFilter));
  }, [sortedTags, filter]);

  const selectedTag = tags.find(tag => tag.tag === selectedTagName) ?? null;

  // deactivate activated tags via document click
  useEffect(() => {
    if (!selectedTagName) {
      return;
    }

    const handleDocumentClick = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('button, input, select, textarea, a, [role="button"], [contenteditable="true"]')) {
        return;
      }

      tagEditor.setTagActivationStatus(selectedTagName, false);
      setSelectedTagName(null);
    };

    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, [selectedTagName, tagEditor]);

  const handleFilterChange = (nextFilter: string): void => {
    setFilter(nextFilter);
    const trimmedFilter = nextFilter.trim().toLowerCase();
    if (selectedTagName && !selectedTagName.toLowerCase().includes(trimmedFilter)) {
      tagEditor.setTagActivationStatus(selectedTagName, false);
      setSelectedTagName(null);
    }
  };

  const handleTagClick = (tag: string): void => {
    const isActive = tagEditor.isActiveTag(tag);
    if (selectedTagName && selectedTagName !== tag) {
      tagEditor.setTagActivationStatus(selectedTagName, false);
    }
    tagEditor.setTagActivationStatus(tag, !isActive);
    setSelectedTagName(isActive ? null : tag);
  };

  const handleScopeChange = (nextScope: TagScope): void => {
    if (scope === nextScope) {
      return;
    }
    if (selectedTagName) {
      tagEditor.setTagActivationStatus(selectedTagName, false);
    }
    setFilter('');
    setSelectedTagName(null);
    setScope(nextScope);
  };

  return (
    <NormalPageContainer>
      <div style={{display: 'flex', flexDirection: 'column', width: '100%', gap: '15px'}}>
        <h1 style={{marginBottom: '10px'}}>Tags</h1>

        <div
          className="d-flex flex-wrap align-items-end gap-3 mb-3"
          role="group"
          aria-label="Tag controls"
          style={{borderTop: '1px solid black', backgroundColor: '#f4f4f4', padding: '8px'}}
        >
          <Form.Group className="mb-0" aria-label="Tag scope">
            <Form.Label className="d-block mb-2 fw-bold" style={{fontSize: '0.9em'}}>Scope</Form.Label>
            <NiceToggle
              isOn={scope === 'system'}
              on={<>System <i className="fas fa-toggle-on" aria-hidden="true" /></>}
              off={<>User <i className="fas fa-toggle-off" aria-hidden="true" /></>}
              onTitle="Click to show my tags"
              offTitle="Click to show system tags"
              onClick={isOn => handleScopeChange(isOn ? 'system' : 'user')}
              style={{
                width: '120px',
                height: '30px',
                boxSizing: 'border-box',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                color: 'inherit',
                fontSize: '0.9em',
                border: '1px solid gray',
              }}
            />
          </Form.Group>
          {!isLoading && !hasLoadError && tags.length > 0 && (
            <Form.Group className="mb-0" controlId="tagsFilter" style={{width: '180px', maxWidth: '100%'}}>
              <Form.Label className="d-block mb-2 fw-bold" style={{fontSize: '0.9em'}}>Filter</Form.Label>
              <Form.Control
                type="text"
                aria-label="Filter tags"
                value={filter}
                onChange={(e) => handleFilterChange(e.target.value)}
                style={{width: '100%', height: '30px', border: '1px solid gray'}}
              />
            </Form.Group>
          )}
        </div>

        {isLoading ? (
          <div>Loading tags...</div>
        ) : hasLoadError ? (
          <div className="text-danger">Error loading tags.</div>
        ) : tags.length === 0 ? (
          <div className="text-muted" style={{ marginTop: '10px' }}>
            No tags found.
          </div>
        ) : (
          <>
            <div style={{ lineHeight: '2' }}>
              {filteredTags.filter(({tag}) => tag !== selectedTagName).map(({tag}) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selectedTagName === tag}
                  onClick={() => handleTagClick(tag)}
                  style={getTagStyle(tag, tagEditor.isActiveTag(tag), tagEditor)}
                >
                  {tag}
                </button>
              ))}
              {filteredTags.length === 0 && (
                <div className="text-muted" style={{ marginTop: '10px' }}>
                  No tags match the filter.
                </div>
              )}
            </div>

            {selectedTag && (
              <section aria-label={`${selectedTag.tag} details`} style={{ marginTop: '1em' }}>
                <h2>
                  <button
                    type="button"
                    aria-pressed="true"
                    onClick={() => handleTagClick(selectedTag.tag)}
                    style={{
                      ...getTagStyle(selectedTag.tag, tagEditor.isActiveTag(selectedTag.tag), tagEditor),
                      fontSize: '1.1em',
                      fontWeight: 600,
                      padding: '5px 9px',
                    }}
                  >
                    {selectedTag.tag}
                  </button>
                </h2>
                {selectedTag.entity_ids.length > 0 && (
                  <ul>
                    {selectedTag.entity_ids.map(entityId => (
                      <li key={entityId}>{entityId}</li>
                    ))}
                  </ul>
                )}
                {selectedTag.lemmata.length > 0 && (
                  <ul>
                    {selectedTag.lemmata.map(lemma => (
                      <li key={`${lemma.lemma}-${lemma.table_id}-${lemma.chunk_id}-${lemma.from}-${lemma.to}`}>
                        <a href={urlGen.siteChunkEdition(lemma.table_id)} target="_blank" rel="noopener noreferrer">
                          {lemma.lemma}
                        </a>
                        {' '}({lemma.title?.trim() || 'No Title'}, Table ID: {lemma.table_id}, Chunk: {lemma.chunk_id})
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </NormalPageContainer>
  );
}


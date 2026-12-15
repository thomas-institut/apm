import React, { useContext, useEffect, useMemo, useState } from 'react';
import NormalPageContainer from "@/ReactAPM/NormalPageContainer";
import { Form } from 'react-bootstrap';
import { TagEditor } from '@/widgets/TagEditor';
import { urlGen } from '@/pages/common/SiteUrlGen';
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
const TagsCacheKey = 'Tags:system';
const SystemTagPrefix = 'system:';

const getVisibleSystemTags = (indexedTags: IndexedTag[]): IndexedTag[] => indexedTags
  .filter(({tag}) => tag.startsWith(SystemTagPrefix))
  .map(({tag, ...data}) => ({...data, tag: tag.slice(SystemTagPrefix.length)}));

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
  const {apiClient, localCache} = useContext(AppContext);
  const [filter, setFilter] = useState('');
  const [selectedTagName, setSelectedTagName] = useState<string | null>(null);
  const [tagEditor] = useState(createTagEditorAdapter);
  const [tags, setTags] = useState<IndexedTag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  useEffect(() => {
    let isActive = true;

    const loadTags = async () => {
      try {
        let cachedTags: IndexedTag[] | null = null;
        try {
          cachedTags = localCache.retrieve(TagsCacheKey) as IndexedTag[] | null;
        } catch {
          // A cache read failure should fall back to the API.
        }

        if (cachedTags !== null) {
          if (isActive) {
            setTags(getVisibleSystemTags(cachedTags));
          }
          return;
        }

        const data = await apiClient.get(urlGen.apiSearchTags(), true) as {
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
          localCache.store(TagsCacheKey, data.tags, TagsCacheTtl);
        } catch {
          // A cache write failure should not prevent displaying successfully loaded tags.
        }
        setTags(getVisibleSystemTags(data.tags));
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
  }, [apiClient, localCache]);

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

  return (
    <NormalPageContainer>
      <div style={{ padding: '1em' }}>
        <h1>Tags</h1>
        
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
            <Form.Group className="mb-4" controlId="tagsFilter">
              <Form.Control
                type="text"
                placeholder="Filter"
                aria-label="Filter tags"
                value={filter}
                onChange={(e) => handleFilterChange(e.target.value)}
                style={{ maxWidth: '200px' }}
              />
            </Form.Group>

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


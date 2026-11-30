import React, { useEffect, useMemo, useState } from 'react';
import NormalPageContainer from "@/ReactAPM/NormalPageContainer";
import { Form } from 'react-bootstrap';
import { TagEditor } from '@/widgets/TagEditor';
import { urlGen } from '@/pages/common/SiteUrlGen';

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

// get instance of TagEditor to color tags correctly
const tagEditor = Object.create(TagEditor.prototype) as TagEditor;

const getTagStyle = (tag: string): React.CSSProperties => {
  const palette = tagEditor.getTagColorPalette(tag);
  return {
    display: 'inline-block',
    backgroundColor: palette.chipBackground,
    fontSize: '0.9em',
    border: `1px solid ${palette.chipBorder}`,
    borderRadius: '3px',
    padding: '2px 5px',
    margin: '3px 4px',
    lineHeight: '1.05',
    verticalAlign: 'middle',
    color: palette.chipText,
    cursor: 'default',
    userSelect: 'none'
  };
};

export default function TagsPage() {
  const [filter, setFilter] = useState('');
  const [tags, setTags] = useState<IndexedTag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  useEffect(() => {
    let isActive = true;
    const abortController = new AbortController();

    const loadTags = async () => {
      try {
        const response = await fetch(urlGen.apiSearchTags(), {signal: abortController.signal});
        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`);
        }

        const data = await response.json() as {
          status: string;
          tags?: IndexedTag[];
          errorData?: string;
        };
        if (data.status !== 'OK' || !Array.isArray(data.tags)) {
          throw new Error(data.errorData ?? `Tags API returned status '${data.status}'`);
        }

        if (isActive) {
          setTags(data.tags);
        }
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
      abortController.abort();
    };
  }, []);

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
                onChange={(e) => setFilter(e.target.value)}
                style={{ maxWidth: '200px' }}
              />
            </Form.Group>

            <div style={{ lineHeight: '2' }}>
              {filteredTags.map(({tag}) => (
                <span key={tag} style={getTagStyle(tag)}>
                  {tag}
                </span>
              ))}
              {filteredTags.length === 0 && (
                <div className="text-muted" style={{ marginTop: '10px' }}>
                  No tags match the filter.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </NormalPageContainer>
  );
}


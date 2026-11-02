import React, { useState, useMemo } from 'react';
import NormalPageContainer from "@/ReactAPM/NormalPageContainer";
import { Form } from 'react-bootstrap';
import { TagEditor } from '@/widgets/TagEditor';

// FOR TESTING PURPOSES
const RANDOM_TAGS = [
  "Abbreviation", "Annotation", "Archive", "Appendix", "Autograph",
  "Biography", "Bibliography", "Binding", "Bifolium", "Booklet",
  "Chronicle", "Charter", "Codicology", "Colophon", "Commentary",
  "Diplomatics", "Document", "Edition", "Epigraphy", "Erased",
  "Fragment", "Folio", "Gloss", "Gothic", "Greek",
  "Handwriting", "History", "Illumination", "Index", "Ink",
  "Latin", "Liturgy", "Manuscript", "Margin", "Metadata",
  "Note", "Obituary", "Palaeography", "Paper", "Parchment",
  "Quire", "Rubric", "Scribe", "Seal", "Signature",
  "Transcription", "Translation", "Vellum", "Watermark", "Xylography"
];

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

  // alphabetic order
  const sortedTags = useMemo(() => {
    return [...RANDOM_TAGS].sort((a, b) => a.localeCompare(b));
  }, []);

  // filter tags
  const filteredTags = useMemo(() => {
    const trimmedFilter = filter.trim().toLowerCase();
    if (!trimmedFilter) {
      return sortedTags;
    }
    return sortedTags.filter(tag => tag.toLowerCase().includes(trimmedFilter));
  }, [sortedTags, filter]);

  return (
    <NormalPageContainer>
      <div style={{ padding: '1em' }}>
        <h1>Tags</h1>
        
        <Form.Group className="mb-4" controlId="tagsFilter">
          <Form.Control
            type="text"
            placeholder="Filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ maxWidth: '200px' }}
          />
        </Form.Group>

        <div style={{ lineHeight: '2' }}>
          {filteredTags.map((tag) => (
            <span key={tag} style={getTagStyle(tag)}>
              {tag}
            </span>
          ))}
          {filteredTags.length === 0 && (
            <div className="text-muted" style={{ marginTop: '10px' }}>
              No tags found.
            </div>
          )}
        </div>
      </div>
    </NormalPageContainer>
  );
}


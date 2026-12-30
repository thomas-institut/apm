import {TabbableElementProps} from "@/ReactAPM/Components/PanelUI/TabPanel";
import {Apparatus} from "@/Edition/Apparatus";
import {
  MainTextIndexToLineMap,
  MainTextTokenRange
} from "@/ReactAPM/Pages/EditionComposer/MainTextPanel/MainTextViewer";
import './ApparatusPanel.css';
import {ApparatusViewer, SelectedApparatusLemma} from "@/ReactAPM/Pages/EditionComposer/ApparatusPanel/ApparatusViewer";
import Panel from "@/ReactAPM/Components/PanelUI/Panel";
import Toolbar from "@/ReactAPM/Components/PanelUI/Toolbar";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import SwitchToggle from "@/ReactAPM/Components/NiceToggle/SwitchToggle";
import PanelContent from "@/ReactAPM/Components/PanelUI/PanelContent";
import {CtDataInterface, CustomApparatusEntryInterface} from "@/CtData/CtDataInterface";
import {
  getEditionWitnessIndexToCtIndexMap
} from "@/ReactAPM/Pages/EditionComposer/MainTextPanel/EditionWitnessIndexToCtIndexMap";
import {MainTextToken} from "@/Edition/MainTextToken";
import {SiglaGroup} from "@/Edition/SiglaGroup";
import {ApparatusEntry} from "@/Edition/ApparatusEntry";
import {
  CtRange,
  customEntryFromApparatusEntry,
  getCtRangeForEntry,
  getCtRangeForMainTextRange
} from "@/Edition/ApparatusEntryCustomization";
import {addCustomSubEntry} from "@/ReactAPM/Pages/EditionComposer/ApparatusPanel/EntryEditor/ApparatusEntryEditorUtil";
import {
  buildEmptyEntryForRange,
  findEntryIndexForCtRange,
  QuickEditOutcome,
  QuickEntryOperation
} from "@/ReactAPM/Pages/EditionComposer/ApparatusPanel/QuickEdit/QuickApparatusEditUtil";
import ApparatusEntryEditor from "@/ReactAPM/Pages/EditionComposer/ApparatusPanel/EntryEditor/ApparatusEntryEditor";


/**
 * A request to open the full entry editor for a range of main text tokens, with a new custom sub-entry
 * (the vanilla "select text, choose apparatus" flow)
 */
export interface EntryEditRequest {
  range: MainTextTokenRange;
  nonce: number;
}

interface ApparatusPanelProps extends TabbableElementProps {
  apparatus: Apparatus;
  lineNumberMap: MainTextIndexToLineMap | null;
  lang: string;
  sigla: string[];
  siglaGroups: SiglaGroup[];
  ctData: CtDataInterface;
  mainText: MainTextToken[];
  canEdit?: boolean;
  onHoverRange: (range: MainTextTokenRange | null) => void;
  hoveredEntryIndices?: number[];
  selectedLemmaIndex: number | null;
  onSelectLemma: (lemma: SelectedApparatusLemma | null) => void;
  /**
   * Called when the user commits changes in the entry editor.
   * Must return true if the change was applied.
   */
  onUpdateEntry?: (apparatusType: string, customEntry: CustomApparatusEntryInterface, lemmaText: string) => Promise<boolean>;
  entryEditRequest?: EntryEditRequest | null;
  onEntryEditRequestHandled?: () => void;
  /** Called for the quick edit operations (enable/disable, move, add a sub-entry) */
  onQuickEdit?: (apparatusType: string, entryIndex: number, operation: QuickEntryOperation) => Promise<QuickEditOutcome>;
}

interface EditedEntryInfo {
  entryIndex: number;
  entry: ApparatusEntry;
  ctRange: CtRange;
}

export function ApparatusPanel({
                                 apparatus,
                                 lineNumberMap,
                                 sigla,
                                 siglaGroups,
                                 lang,
                                 ctData,
                                 mainText,
                                 canEdit = false,
                                 onHoverRange,
                                 selectedLemmaIndex,
                                 onSelectLemma,
                                 hoveredEntryIndices = [],
                                 onUpdateEntry,
                                 onQuickEdit,
                                 entryEditRequest = null,
                                 onEntryEditRequestHandled
                               }: ApparatusPanelProps) {
  const [useLineNumbers, setUseLineNumbers] = useState(true);
  const [editedEntryInfo, setEditedEntryInfo] = useState<EditedEntryInfo | null>(null);
  const [isQuickFormOpen, setIsQuickFormOpen] = useState(false);
  const mainTextToCtIndex = useMemo(() => {
    const ewi2CtIdxMap = getEditionWitnessIndexToCtIndexMap(ctData, mainText.map(token => token.editionWitnessTokenIndex));
    return mainText.map((token) => ewi2CtIdxMap[token.editionWitnessTokenIndex] ?? -1)
    .map(v => v === -1 ? -1 : v + 1);
  }, [ctData, mainText]);
  const onQuickEditRef = useRef(onQuickEdit);
  onQuickEditRef.current = onQuickEdit;

  // a new apparatus (after an update, undo, redo...) invalidates the entry in the editor
  useEffect(() => {
    setEditedEntryInfo(null);
  }, [apparatus]);

  useEffect(() => {
    if (entryEditRequest === null) {
      return;
    }
    if (canEdit && onUpdateEntry !== undefined) {
      try {
        const ctRange = getCtRangeForMainTextRange(ctData, mainText, entryEditRequest.range);
        const entryIndex = findEntryIndexForCtRange(ctData, mainText, apparatus, ctRange);
        const baseEntry = entryIndex !== -1 ? ApparatusEntry.clone(apparatus.entries[entryIndex]) :
          buildEmptyEntryForRange(mainText, entryEditRequest.range, ctRange);
        setEditedEntryInfo({entryIndex, entry: addCustomSubEntry(baseEntry), ctRange});
      } catch (e) {
        console.warn('Cannot open the entry editor for the requested range', e);
      }
    }
    onEntryEditRequestHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryEditRequest]);

  const quickEdit = useCallback((entryIndex: number, operation: QuickEntryOperation) => {
    return onQuickEditRef.current!(apparatus.type, entryIndex, operation);
  }, [apparatus.type]);

  const handlePanelClick = () => {
    if (selectedLemmaIndex !== null && editedEntryInfo === null && !isQuickFormOpen) {
      onSelectLemma(null);
    }
  };

  if (apparatus.entries.length === 0 && editedEntryInfo === null) {
    return <div className="apparatus-panel-click-boundary" onClick={handlePanelClick}>
      <div className="apparatus-panel empty-apparatus">No apparatus entries</div>
    </div>;
  }

  const viewerClasses = ['apparatus-viewer', `text-${lang}`];

  const editEntry = (entryIndex: number) => {
    if (!canEdit || onUpdateEntry === undefined) {
      return;
    }
    const entry = apparatus.entries[entryIndex];
    if (entry === undefined) {
      return;
    }
    try {
      const ctRange = getCtRangeForEntry(ctData, mainText, entry);
      onSelectLemma({entryIndex, range: {from: entry.from, to: entry.to}});
      setEditedEntryInfo({entryIndex, entry: ApparatusEntry.clone(entry), ctRange});
    } catch (e) {
      console.warn(`Cannot edit apparatus entry ${entryIndex}`, e);
    }
  };

  const updateEntry = async (editedEntry: ApparatusEntry) => {
    if (editedEntryInfo === null || onUpdateEntry === undefined) {
      return;
    }
    const customEntry = customEntryFromApparatusEntry(editedEntry, editedEntryInfo.ctRange);
    const applied = await onUpdateEntry(apparatus.type, customEntry, editedEntry.mainTextWords.join(' '));
    if (applied) {
      setEditedEntryInfo(null);
    }
  };

  return <div className="apparatus-panel-click-boundary" onClick={handlePanelClick}>
    <Panel className="apparatus-panel">
      <Toolbar>
        <div/>
        <div/>
        <div/>
        <div className={'toolbar-group right'}>
          <span>Show line numbers</span><SwitchToggle isOn={useLineNumbers} onTitle={'Click to show CT column numbers'}
                                                      offTitle={'Click to show main text panel line numbers'}
                                                      onClick={(state) => setUseLineNumbers(state)}/>
        </div>
      </Toolbar>
      <PanelContent>
        <ApparatusViewer className={viewerClasses.join(' ')} apparatus={apparatus}
                         mainTextToCtIndexMap={mainTextToCtIndex}
                         lineNumberMap={lineNumberMap}
                         useLineNumbers={useLineNumbers} sigla={sigla} onHoverRange={onHoverRange}
                         witnessOrder={ctData.witnessOrder} siglaGroups={siglaGroups} lang={lang} canEdit={canEdit}
                         onQuickEdit={onQuickEdit === undefined ? undefined : quickEdit}
                         onQuickFormOpenChange={setIsQuickFormOpen}
                         selectedLemmaIndex={selectedLemmaIndex} hoveredEntryIndices={hoveredEntryIndices}
                         editingEntryIndex={editedEntryInfo?.entryIndex ?? null}
                         onSelectLemma={onSelectLemma} onEditLemma={editEntry}/>
        {editedEntryInfo !== null &&
          <ApparatusEntryEditor
            key={`${editedEntryInfo.entryIndex}-${editedEntryInfo.ctRange.from}-${editedEntryInfo.ctRange.to}`}
            entry={editedEntryInfo.entry}
            entryIndex={editedEntryInfo.entryIndex}
            ctRange={editedEntryInfo.ctRange}
            lang={lang}
            sigla={sigla}
            siglaGroups={siglaGroups}
            onUpdate={updateEntry}
            onCancel={() => setEditedEntryInfo(null)}/>}
      </PanelContent>

    </Panel>
  </div>;
}

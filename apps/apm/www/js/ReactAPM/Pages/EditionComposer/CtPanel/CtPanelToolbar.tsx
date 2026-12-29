import {Button, Dropdown} from 'react-bootstrap';
import {CollationTableSearchMatch} from '@/EditionComposer/CollationTableSearch';
import CollationTableSearchControls from '@/EditionComposer/CollationTableSearchControls';
import {ToolbarCharacter} from '@/EditionComposer/ToolbarCharactersDefinition';
import {CustomApparatusInterface} from '@/CtData/CtDataInterface';
import {EraserFill, Gear} from "react-bootstrap-icons";
import MultiToggle, {MultiToggleOptionSpec} from "@/ReactAPM/Components/MultiToggle/MultiToggle";
import SwitchToggle from "@/ReactAPM/Components/NiceToggle/SwitchToggle";

export type CtPanelMode = 'search' | 'move' | 'group';

export interface CtPanelToolbarProps {
  mode: CtPanelMode;
  canEdit: boolean;
  searchQuery: string;
  searchMatches: CollationTableSearchMatch[];
  selectedSearchMatch: number;
  textDirection: string;
  lang: string;
  showPopovers: boolean;
  showNormalizations: boolean;
  normalizationsAvailable: boolean;
  toolbarCharacters: ToolbarCharacter[];
  csvContent: string;
  deletableColumnCount: number;
  apparatuses: CustomApparatusInterface[];
  hasColumnSelection: boolean;
  showAddApparatusEntry: boolean;
  onModeChange: (mode: CtPanelMode) => void;
  onSearchQueryChange: (query: string) => void;
  onNavigateSearch: (direction: -1 | 1) => void;
  onTogglePopovers: (show: boolean) => void;
  onToggleNormalizations: (show: boolean) => void;
  onOpenNormalizationSettings: () => void;
  onCompact: () => void;
  onAddApparatusEntry: (apparatusIndex: number) => void;
}

export default function CtPanelToolbar(props: CtPanelToolbarProps) {

  const modeOptions: MultiToggleOptionSpec[] = [
    {key: 'search', label: 'Search'},
    {key: 'move', label: 'Move', disabled: !props.canEdit},
    {key: 'group', label: 'Group', disabled: !props.canEdit},
  ]

  return <div className="ct-panel-toolbar panel-toolbar">

    <div className="panel-toolbar-group">
      <span>Mode:</span>
      <MultiToggle options={modeOptions} selected={props.mode}
                   onChange={(option) => props.onModeChange(option as CtPanelMode)}/>
    </div>

    <CollationTableSearchControls visible={props.mode === 'search'} query={props.searchQuery}
                                  matchCount={props.searchMatches.length}
                                  selectedMatch={props.selectedSearchMatch}
                                  textDirection={props.textDirection}
                                  onQueryChange={props.onSearchQueryChange}
                                  onNavigate={props.onNavigateSearch}/>

    <div className="panel-toolbar-group">
      <span>Popovers</span>
      <SwitchToggle isOn={props.showPopovers} onTitle={'Turn off popovers'} offTitle={'Turn on popovers'}
                    onClick={() => props.onTogglePopovers(!props.showPopovers)}/>
    </div>

    {props.normalizationsAvailable && <div className="panel-toolbar-group">
      <span>Normalizations</span>
      <SwitchToggle isOn={props.showNormalizations} onTitle={'Turn off normalizations'}
                    offTitle={'Turn on normalizations'}
                    onClick={() => props.onToggleNormalizations(!props.showNormalizations)}/>
      {props.showNormalizations && props.canEdit &&
        <Gear title={'Normalization settings'} className={'tb-btn'} onClick={props.onOpenNormalizationSettings}/>}
    </div>
    }

    {props.showAddApparatusEntry && <Dropdown className="panel-toolbar-item ct-add-entry-dropdown">
      <Dropdown.Toggle size="sm" variant="outline-secondary" disabled={!props.hasColumnSelection}
                       title="Add apparatus entry" aria-label="Add apparatus entry">
        <span>{props.hasColumnSelection ? 'Add App Entry' : 'No cols selected'}</span>
      </Dropdown.Toggle>
      <Dropdown.Menu>
        {props.apparatuses.map((apparatus, index) => <Dropdown.Item as="button" key={`${apparatus.type}-${index}`}
                                                                    onClick={() => props.onAddApparatusEntry(index)}>
          {apparatus.type}
        </Dropdown.Item>)}
      </Dropdown.Menu>
    </Dropdown>}


    {props.toolbarCharacters.length > 0 &&
      <div className="panel-toolbar-group ct-toolbar-characters">
        {props.toolbarCharacters.map((character, index) => <Button type="button" variant="outline-secondary"
                                                                   size="sm"
                                                                   className={`text-button tb-ch-button-${index} tb-button`}
                                                                   key={`${character.title}-${index}`}
                                                                   title={`${character.title} (click to copy)`}
                                                                   onClick={() => navigator.clipboard.writeText(character.character)}>
          {character.character}
        </Button>)}
      </div>
    }

    <Button type="button" variant="outline-secondary" size="sm" className={'tb-button'}
            aria-label="Compact table" disabled={!props.canEdit || props.deletableColumnCount === 0}
            onClick={props.onCompact}>
      <EraserFill title="Delete all empty columns"/>
    </Button>

    <a className="tb-btn ct-export-csv" download="ApmCollationTable.csv"
       href={`data:text/csv;charset=utf-8,${encodeURIComponent(props.csvContent)}`} title="Download CSV">
      <small>CSV</small><i className="fas fa-download"/>
    </a>
  </div>;
}
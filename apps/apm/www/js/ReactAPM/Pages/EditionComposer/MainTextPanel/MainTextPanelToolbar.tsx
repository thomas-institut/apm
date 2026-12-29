import {Form} from "react-bootstrap";
import {Apparatus} from "@/Edition/Apparatus";
import SwitchToggle from "@/ReactAPM/Components/NiceToggle/SwitchToggle";
import MultiToggle, {MultiToggleOptionSpec} from "@/ReactAPM/Components/MultiToggle/MultiToggle";

export type MainTextEditMode = 'view' | 'apparatus' | 'text';
export type ApparatusHighlightSelection = 'all' | 'none' | 'active' | number;
/** The apparatus that receives the entries added from the main text: the visible tab or a specific apparatus */
export type ApparatusTargetSelection = 'active' | number;

interface MainTextPanelToolbarProps {
  mode: MainTextEditMode;
  canEdit: boolean;
  apparatuses: Apparatus[];
  apparatusHighlightSelection: ApparatusHighlightSelection;
  showApparatusPopovers: boolean;
  numberingLabelsEnabled: boolean;
  isHebrewEdition: boolean;
  smartQMEnabled: boolean;
  apparatusTargetSelection?: ApparatusTargetSelection;
  onChangeApparatusTargetSelection?: (selection: ApparatusTargetSelection) => void;
  onModeChange: (mode: MainTextEditMode) => void;
  onChangeApparatusHighlightSelection: (selection: ApparatusHighlightSelection) => void;
  onChangeApparatusPopovers: (show: boolean) => void;
  onChangeNumberingLabels: (enabled: boolean) => void;
  onChangeSmartQM: (enabled: boolean) => void;
}

export default function MainTextPanelToolbar({
                                               mode, canEdit, apparatuses, apparatusHighlightSelection,
                                               showApparatusPopovers, onModeChange, onChangeApparatusHighlightSelection,
                                               onChangeApparatusPopovers, apparatusTargetSelection = 'active',
                                               onChangeApparatusTargetSelection, numberingLabelsEnabled,
                                               onChangeNumberingLabels, isHebrewEdition, smartQMEnabled,
                                               onChangeSmartQM
                                             }: MainTextPanelToolbarProps) {
  const modeToggleSpecs: MultiToggleOptionSpec[] = [
    {key: 'view', label: 'View'},
    {key: 'apparatus', label: 'Apparatus', disabled: !canEdit},
    {key: 'text', label: 'Text', disabled: !canEdit},
  ];

  return <div className="panel-toolbar main-text-panel-toolbar">


    <div className="panel-toolbar-group">
      <span>Mode:</span>
      <MultiToggle options={modeToggleSpecs} selected={mode}
                   onChange={(option: string) => onModeChange(option as MainTextEditMode)}/>
    </div>

    {mode === 'text' && isHebrewEdition && <div className="panel-toolbar-group main-text-smart-qm-control">
      <span>Smart QM</span>
      <SwitchToggle isOn={smartQMEnabled} onClick={onChangeSmartQM}/>
    </div>}

    {mode === 'text' && <div className="panel-toolbar-group main-text-numbering-labels-control">
      <span>Auto NL</span>
      <SwitchToggle isOn={numberingLabelsEnabled} onClick={onChangeNumberingLabels}
                    onTitle={'Click to turn off automatic numbering labels'}
                    offTitle={'Click to turn on automatic numbering labels'}/>
    </div>}


    {mode === 'view' && <div className="main-text-view-controls">
      <Form.Group className="main-text-apparatus-highlight-control" controlId="main-text-apparatus-highlights">
        <Form.Label className="mb-0">Highlight App.</Form.Label>
        <Form.Select aria-label="Highlight" value={apparatusHighlightSelection}
                     className="w-auto"
                     onChange={(event) => {
                       const value = event.currentTarget.value;
                       if (value === 'all' || value === 'none' || value === 'active') {
                         onChangeApparatusHighlightSelection(value);
                       } else {
                         const index = Number.parseInt(value, 10);
                         if (Number.isInteger(index)) {
                           onChangeApparatusHighlightSelection(index);
                         }
                       }
                     }}>
          <option value="all">All</option>
          <option value="none">None</option>
          <option value="active">Visible Tab</option>
          {apparatuses.map((apparatus, index) => <option key={`${apparatus.type}-${index}`} value={index}>
            {apparatus.type}
          </option>)}
        </Form.Select>
      </Form.Group>
      <div className='panel-toolbar-group'>
        <span>Popovers</span><SwitchToggle isOn={showApparatusPopovers}
                                           onClick={(state) => onChangeApparatusPopovers(state)}/>
      </div>
    </div>}

    {mode === 'apparatus' && onChangeApparatusTargetSelection !== undefined &&
      <div className="main-text-apparatus-target-control">
        <Form.Group className="main-text-apparatus-highlight-control" controlId="main-text-apparatus-target">
          <Form.Label className="mb-0">Add to</Form.Label>
          <Form.Select aria-label="Add to" value={apparatusTargetSelection} className="w-auto"
                       onChange={(event) => {
                         const value = event.currentTarget.value;
                         if (value === 'active') {
                           onChangeApparatusTargetSelection('active');
                         } else {
                           const index = Number.parseInt(value, 10);
                           if (Number.isInteger(index)) {
                             onChangeApparatusTargetSelection(index);
                           }
                         }
                       }}>
            <option value="active">Visible Tab</option>
            {apparatuses.map((apparatus, index) => <option key={`${apparatus.type}-${index}`} value={index}>
              {apparatus.type}
            </option>)}
          </Form.Select>
        </Form.Group>
      </div>}
  </div>;
}
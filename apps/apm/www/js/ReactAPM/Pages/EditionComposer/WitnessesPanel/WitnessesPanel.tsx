import {ArrowDown, ArrowUp, ExclamationTriangle} from 'react-bootstrap-icons';
import {Button} from 'react-bootstrap';
import {ColumnInformation, SiglaGroupInterface} from '@/CtData/CtDataInterface';
import EditableTextField from '@/ReactAPM/Components/EditableTextField';
import NiceTable, {NiceTableColumnDef} from '@/ReactAPM/Components/NiceTable/NiceTable';
import NiceToggle from '@/ReactAPM/Components/NiceToggle/NiceToggle';
import SiglaGroupsPanel from '@/ReactAPM/Components/SiglaGroupsPanel/SiglaGroupsPanel';
import * as WitnessType from '@/Witness/WitnessType';
import './WitnessesPanel.css';
import {ApmFormats} from "@/pages/common/ApmFormats";
import EntityLink from "@/ReactAPM/Components/EntityLink";
import {WitnessUpdateStatus} from "@/ReactAPM/Pages/EditionComposer/EditionComposer";
import WitnessUpdateInfo from "@/ReactAPM/Pages/EditionComposer/WitnessesPanel/WitnessUpdateInfo";

export interface EditionWitnessData {
  witnessIndex: number;
  position: number;
  type: string;
  siglum: string;
  entityId: number;
  title: string;
  timeStamp: string;
  columns: ColumnInformation[]
  excludeFromAutoCriticalApparatus: boolean;
  includeInAutoMarginalFoliation: boolean;
}

type WitnessOrderDirection = 'up' | 'down';

interface WitnessesPanelProps {
  witnesses: EditionWitnessData[] | null;
  witnessUpdates: WitnessUpdateStatus[] | null;
  checkingWitnessUpdates: boolean;
  lastCheckForWitnessUpdates: number | null;
  editionWitnessIndex: number | null;
  sigla: string[];
  siglaGroups: SiglaGroupInterface[];
  disabled?: boolean;
  isSiglumValid: (witnessIndex: number, siglum: string) => true | string;
  isSiglaGroupValid: (siglaGroupIndex: number, group: SiglaGroupInterface) => true | string;
  onMoveWitness: (witnessIndex: number, direction: WitnessOrderDirection) => boolean | Promise<boolean>;
  onChangeSiglum: (witnessIndex: number, newSiglum: string) => boolean | Promise<boolean>;
  onChangeExcludeFromAutoCriticalApparatus: (witnessIndex: number, newStatus: boolean) => boolean | Promise<boolean>;
  onChangeIncludeInAutoMarginalFoliation: (witnessIndex: number, newStatus: boolean) => boolean | Promise<boolean>;
  onDeleteSiglaGroup: (siglaGroupIndex: number) => boolean | Promise<boolean>;
  onChangeSiglaGroup: (siglaGroupIndex: number, newGroup: SiglaGroupInterface) => boolean | Promise<boolean>;
  onRequestWitnessUpdates?: () => void;
  onRequestWitnessUpdate?: (witnessIndex: number) => void;
}

export default function WitnessesPanel({
                                         witnesses,
                                         editionWitnessIndex,
                                         checkingWitnessUpdates, witnessUpdates, lastCheckForWitnessUpdates,
                                         onRequestWitnessUpdates,
                                         sigla,
                                         siglaGroups,
                                         disabled = false,
                                         isSiglumValid,
                                         isSiglaGroupValid,
                                         onMoveWitness,
                                         onChangeSiglum,
                                         onChangeExcludeFromAutoCriticalApparatus,
                                         onChangeIncludeInAutoMarginalFoliation,
                                         onDeleteSiglaGroup,
                                         onChangeSiglaGroup,
                                         onRequestWitnessUpdate,
                                       }: WitnessesPanelProps) {

  if (witnesses === null) {
    return <div>Loading witness data...</div>
  }

  const displayedWitnesses = (editionWitnessIndex === null ? witnesses : witnesses.filter(
    witness => witness.witnessIndex !== editionWitnessIndex))
  .sort((a, b) => a.position - b.position);

  const WitnessPageInfo = (witness: EditionWitnessData) => {
    if (witness.type !== WitnessType.FULL_TX) {
      return <></>;
    }
    return <>
      {witness.columns.map( (col, index) => {
        if (col.numCols === undefined || col.docId === undefined) {
          return <></>;
        }
        if (col.numCols < 1) {
          return <></>;
        }
        const label = col.numCols === 1 ? `${col.foliation}` : `${col.foliation}:${col.column}`
        return <EntityLink key={index} type={'docPage'} id={col.docId} secondaryId={col.seq} label={label} openInNewTab={true}/>
      })}
    </>
  }


  const witnessColumnDefs: NiceTableColumnDef<EditionWitnessData>[] = [
    {
      key: 'n',
      title: '#',
      width: '2em',
      cellContent: (_witness, rowIndex) => <>{rowIndex + 1}</>
    },
    {
      key: 'witness',
      title: 'Witness',
      cellContent: witness => <>{witness.type === WitnessType.FULL_TX ?
        <EntityLink type={'document'} id={witness.entityId} openInNewTab={true} label={witness.title}
                    title={witness.title}/> : witness.title}</>
    },
    {
      key: 'pages',
      title: 'Pages',
      tdClassName: 'witness-page-info',
      cellContent: w => WitnessPageInfo(w)
    },
    {
      key: 'version',
      title: 'Version',
      cellContent: witness => <>{witness.type === WitnessType.FULL_TX ? ApmFormats.timeString(witness.timeStamp) : ''}</>
    },
    {
      key: 'order',
      title: 'Order',
      width: '4em',
      cellContent: (witness, rowIndex) => <div className="witness-order-controls">
        <Button aria-label={`Move ${witness.title} up`} title={`Move ${witness.title} up`}
                disabled={disabled || rowIndex === 0} onClick={() => onMoveWitness(witness.witnessIndex, 'up')}>
          <ArrowUp/>
        </Button>
        <Button aria-label={`Move ${witness.title} down`} title={`Move ${witness.title} down`}
                disabled={disabled || rowIndex === displayedWitnesses.length - 1}
                onClick={() => onMoveWitness(witness.witnessIndex, 'down')}>
          <ArrowDown/>
        </Button>
      </div>
    },
    {
      key: 'siglum',
      title: 'Siglum',
      width: '5em',
      tdClassName: 'siglum',
      cellContent: witness => <EditableTextField
        text={witness.siglum}
        disabled={disabled}
        validator={newSiglum => isSiglumValid(witness.witnessIndex, newSiglum)}
        onConfirm={newSiglum => onChangeSiglum(witness.witnessIndex, newSiglum)}
      />
    },
    {
      key: 'criticalApparatus',
      title: 'Crit. App',
      cellContent: witness => witness.type === WitnessType.FULL_TX ?<NiceToggle
        isOn={witness.excludeFromAutoCriticalApparatus}
        on="EXCLUDED"
        off="AUTO"
        onTitle={`Click to include ${witness.title} in the automatic critical apparatus`}
        offTitle={`Click to exclude ${witness.title} from the automatic critical apparatus`}
        onClick={disabled ? undefined : newStatus => onChangeExcludeFromAutoCriticalApparatus(witness.witnessIndex, newStatus)}
      /> : <></>,
    },
    {
      key: 'marginalFoliation',
      title: 'Marg. Fol.',
      cellContent: witness => witness.type === WitnessType.FULL_TX ? <NiceToggle
        isOn={witness.includeInAutoMarginalFoliation}
        onTitle={`Click to exclude ${witness.title} from auto marginal foliation`}
        offTitle={`Click to include ${witness.title} in auto marginal foliation`}
        onClick={disabled ? undefined : newStatus => onChangeIncludeInAutoMarginalFoliation(witness.witnessIndex, newStatus)}
      /> : <></>,
    },
    {
      key: 'updateStatus',
      title: '',
      tdClassName: 'update-status',
      cellContent: witness => {
        if (witness.type !== WitnessType.FULL_TX) {
          return <></>;
        }
        if (witnessUpdates === null) {
          return <>Update status unknown</>;
        }
        const updateInfo = witnessUpdates.find(w => w.witnessIndex === witness.witnessIndex);
        if (updateInfo === undefined) {
          return <>Update status unknown</>;
        }

        if (updateInfo.isUpToDate) {
          return <></>;
        }
        return <><span
          className={'out-of-date'}><ExclamationTriangle/> Last Version: {ApmFormats.timeString(updateInfo.lastVersionTimeStamp)}
        </span>
          <Button variant='outline-secondary' size='sm' onClick={() => onRequestWitnessUpdate?.(witness.witnessIndex)}>Update</Button>
        </>;
      }
    }
  ];

  return <div className="edition-witnesses-panel">
    <div className="section witnesses">
      <h1>Witnesses</h1>
      <div className="section-content">
        {displayedWitnesses.length === 0 && <>No witnesses defined</>}
        {displayedWitnesses.length > 0 && <NiceTable columnDefs={witnessColumnDefs} rows={displayedWitnesses}/>}
        <WitnessUpdateInfo className={'witness-update-info'} witnessUpdates={witnessUpdates}
                           onRequestWitnessUpdates={onRequestWitnessUpdates}
                           checkingWitnessUpdates={checkingWitnessUpdates}
                           lastCheckForWitnessUpdates={lastCheckForWitnessUpdates}/>
      </div>
    </div>
    <SiglaGroupsPanel
      sigla={sigla}
      siglaGroups={siglaGroups}
      isSiglaGroupValid={isSiglaGroupValid}
      onDeleteSiglaGroup={onDeleteSiglaGroup}
      onChangeSiglaGroup={onChangeSiglaGroup}
      disabled={disabled}
    />
  </div>;
}
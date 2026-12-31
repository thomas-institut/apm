import {describe, expect, it} from 'vitest';
import {CtDataInterface} from '@/CtData/CtDataInterface';
import {ChangeSiglaGroupAction} from '@/ReactAPM/Pages/EditionComposer/Actions/ChangeSiglaGroupAction';
import {DeleteSiglaGroupAction} from '@/ReactAPM/Pages/EditionComposer/Actions/DeleteSiglaGroupAction';
import {UpdateExcludeFromAutoCriticalApparatusStatusAction} from '@/ReactAPM/Pages/EditionComposer/Actions/UpdateExcludeFromAutoCriticalApparatusStatusAction';
import {UpdateIncludeInAutoMarginalFoliationStatusAction} from '@/ReactAPM/Pages/EditionComposer/Actions/UpdateIncludeInAutoMarginalFoliationStatusAction';
import {UpdateSiglumAction} from '@/ReactAPM/Pages/EditionComposer/Actions/UpdateSiglumAction';
import {UpdateWitnessOrderAction} from '@/ReactAPM/Pages/EditionComposer/Actions/UpdateWitnessOrderAction';
import {UpdateWitnessAction} from '@/ReactAPM/Pages/EditionComposer/Actions/UpdateWitnessAction';
import {EditionComposerHistoryState} from '@/ReactAPM/Pages/EditionComposer/EditionComposer';
import {WitnessInterface} from '@/CtData/CtDataInterface';
import {Changes} from '@/Edition/WitnessDiffCalculator';
import {StateHistory} from '@/ReactAPM/ToolBox/StateHistory/StateHistory';

const makeState = (): EditionComposerHistoryState => ({
  ctData: {
    witnesses: [{}, {}, {}],
    sigla: ['A', 'B', 'C'],
    witnessOrder: [0, 1, 2],
    witnessTitles: ['Witness A', 'Witness B', 'Witness C'],
    excludeFromAutoCriticalApparatus: [],
    includeInAutoMarginalFoliation: [],
    siglaGroups: [{siglum: 'G1', witnesses: [0, 1]}],
    type: 'edition',
    editionWitnessIndex: 0,
  } as unknown as CtDataInterface
});

const makeWitnessUpdateState = (): EditionComposerHistoryState => ({
  ctData: {
    lang: 'en',
    witnesses: [
      {witnessType: 'edition', ApmWitnessId: 'edition', tokens: [
        {tokenType: 'word', tokenClass: 'edition', text: 'main'},
        {tokenType: 'word', tokenClass: 'edition', text: 'second'},
      ]},
      {witnessType: 'fullTx', ApmWitnessId: 'full-1', tokens: [
        {tokenType: 'word', tokenClass: 'transcription', text: 'old'},
        {tokenType: 'word', tokenClass: 'transcription', text: 'last'},
      ]},
    ],
    editionWitnessIndex: 0,
    witnessTitles: ['Edition', 'Witness'],
    witnessOrder: [0, 1],
    sigla: ['E', 'W'],
    siglaGroups: [],
    chunkId: 'chunk-1',
    tableId: 1,
    customApparatuses: [],
    schemaVersion: '1.5',
    type: 'edition',
    title: 'Test edition',
    collationMatrix: [[0, 1], [0, 1]],
    groupedColumns: [],
    automaticNormalizationsApplied: [],
    excludeFromAutoCriticalApparatus: [],
    includeInAutoMarginalFoliation: [],
    archived: false,
  } as CtDataInterface
});

const makeUpdateWitness = (tokens: string[]): WitnessInterface => ({
  witnessType: 'fullTx',
  ApmWitnessId: 'full-1',
  timeStamp: 'new-version',
  tokens: tokens.map(text => ({tokenType: 'word', tokenClass: 'transcription', text})),
});

describe('EditionComposer witness actions', () => {
  it('updates witness order on a copied CtData state', async () => {
    const state = makeState();
    const newState = await new UpdateWitnessOrderAction([0, 2, 1]).execute(state);

    expect(newState.ctData.witnessOrder).toEqual([0, 2, 1]);
    expect(state.ctData.witnessOrder).toEqual([0, 1, 2]);
  });

  it('updates sigla and both automatic apparatus statuses through CtData', async () => {
    const state = makeState();
    const siglumState = await new UpdateSiglumAction(0, 'X').execute(state);
    const excludeState = await new UpdateExcludeFromAutoCriticalApparatusStatusAction(1, true).execute(state);
    const marginalState = await new UpdateIncludeInAutoMarginalFoliationStatusAction(2, true).execute(state);

    expect(siglumState.ctData.sigla[0]).toBe('X');
    expect(excludeState.ctData.excludeFromAutoCriticalApparatus).toEqual([1]);
    expect(marginalState.ctData.includeInAutoMarginalFoliation).toEqual([2]);
    expect(state.ctData.sigla).toEqual(['A', 'B', 'C']);
    expect(state.ctData.excludeFromAutoCriticalApparatus).toEqual([]);
    expect(state.ctData.includeInAutoMarginalFoliation).toEqual([]);
  });

  it('adds, edits and deletes sigla groups through CtData', async () => {
    const state = makeState();
    const addedState = await new ChangeSiglaGroupAction(-1, {siglum: 'G2', witnesses: [1, 2]}).execute(state);
    const editedState = await new ChangeSiglaGroupAction(0, {siglum: 'G3', witnesses: [0, 2]}).execute(state);
    const deletedState = await new DeleteSiglaGroupAction(0).execute(state);

    expect(addedState.ctData.siglaGroups).toEqual([
      {siglum: 'G1', witnesses: [0, 1]},
      {siglum: 'G2', witnesses: [1, 2]}
    ]);
    expect(editedState.ctData.siglaGroups).toEqual([{siglum: 'G3', witnesses: [0, 2]}]);
    expect(deletedState.ctData.siglaGroups).toEqual([]);
    expect(state.ctData.siglaGroups).toEqual([{siglum: 'G1', witnesses: [0, 1]}]);
  });

  it('updates witness tokens and collation references on a copied CtData state', async () => {
    const state = makeWitnessUpdateState();
    const changes: Changes = {
      tokenConversionArray: [0, 1],
      nonCtChanges: [],
      ctChanges: [{type: 'replace', col: 1}],
    };
    const action = new UpdateWitnessAction({
      witnessIndex: 1,
      witnessTitle: 'Witness',
      changes,
      newWitness: makeUpdateWitness(['old', 'changed']),
    });
    const updated = await action.execute(state);

    expect(updated.ctData.witnesses[1].tokens.map(token => token.text)).toEqual(['old', 'changed']);
    expect(updated.ctData.witnesses[1].timeStamp).toBe('new-version');
    expect(state.ctData.witnesses[1].tokens.map(token => token.text)).toEqual(['old', 'last']);
    expect(state.ctData.collationMatrix[1]).toEqual([0, 1]);
    expect(action.description()).toBe('Update witness Witness');
  });

  it('inserts a collation column for an inserted witness token', async () => {
    const state = makeWitnessUpdateState();
    const changes: Changes = {
      tokenConversionArray: [1, 2],
      nonCtChanges: [],
      ctChanges: [{type: 'insertColAfter', afterCol: -1, tokenIndexInNewWitness: 0, isStartOfWitness: true}],
    };
    const updated = await new UpdateWitnessAction({
      witnessIndex: 1,
      witnessTitle: 'Witness',
      changes,
      newWitness: makeUpdateWitness(['new', 'old', 'last']),
    }).execute(state);

    expect(updated.ctData.collationMatrix).toEqual([[0, 1, 2], [0, 1, 2]]);
    expect(updated.ctData.witnesses[1].tokens.map(token => token.text)).toEqual(['new', 'old', 'last']);
    expect(state.ctData.collationMatrix).toEqual([[0, 1], [0, 1]]);
  });

  it('removes collation references for deleted witness tokens and is undoable', async () => {
    const state = makeWitnessUpdateState();
    const history = new StateHistory(state);
    const changes: Changes = {
      tokenConversionArray: [0, -1],
      nonCtChanges: [],
      ctChanges: [{type: 'emptyCell', col: 1}],
    };

    const updated = await history.do(new UpdateWitnessAction({
      witnessIndex: 1,
      witnessTitle: 'Witness',
      changes,
      newWitness: makeUpdateWitness(['old']),
    }));
    expect(updated.ctData.collationMatrix[1]).toEqual([0, -1]);
    expect(updated.ctData.witnesses[1].tokens.map(token => token.text)).toEqual(['old']);
    expect(history.undo().ctData.witnesses[1].tokens.map(token => token.text)).toEqual(['old', 'last']);
    expect(history.redo().ctData.collationMatrix[1]).toEqual([0, -1]);
  });

  it('isolates the new witness payload from CtData.updateWitness mutations', async () => {
    const state = makeWitnessUpdateState();
    const newWitness = makeUpdateWitness(['old', 'last']);
    const changes: Changes = {tokenConversionArray: [0, 1], nonCtChanges: [], ctChanges: []};

    await new UpdateWitnessAction({witnessIndex: 1, witnessTitle: 'Witness', changes, newWitness}).execute(state);

    expect(newWitness.nonTokenItemIndexes).toBeUndefined();
    expect(state.ctData.witnesses[1].nonTokenItemIndexes).toBeUndefined();
    expect(changes.tokenConversionArray).toEqual([0, 1]);
  });
});
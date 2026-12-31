import {CtData} from '@/CtData/CtData';
import {WitnessInterface} from '@/CtData/CtDataInterface';
import {Changes} from '@/Edition/WitnessDiffCalculator';
import {deepCopy} from '@/toolbox/Util';
import {EditionComposerHistoryState} from '@/ReactAPM/Pages/EditionComposer/EditionComposer';
import {StateTransformAction} from '@/ReactAPM/ToolBox/StateHistory/StateHistory';

interface UpdateWitnessActionOptions {
  witnessIndex: number;
  witnessTitle: string;
  changes: Changes;
  newWitness: WitnessInterface;
}

export class UpdateWitnessAction implements StateTransformAction<EditionComposerHistoryState> {
  constructor(private readonly options: UpdateWitnessActionOptions) {}

  async execute(state: EditionComposerHistoryState): Promise<EditionComposerHistoryState> {
    const newState = deepCopy(state);
    newState.ctData = CtData.updateWitness(
      newState.ctData,
      this.options.witnessIndex,
      deepCopy(this.options.changes),
      deepCopy(this.options.newWitness),
    );
    return newState;
  }

  description(): string {
    return `Update witness ${this.options.witnessTitle}`;
  }
}
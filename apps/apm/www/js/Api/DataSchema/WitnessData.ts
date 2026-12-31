import {WitnessInterface} from "@/CtData/CtDataInterface";


export interface ApiWitnessDataResponse {
  apiStatus: string;
  cached: boolean;
  usingCache: boolean;
  witnessData: WitnessInterface;
}

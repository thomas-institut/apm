// noinspection ES6PreferShortImport

/*
 *  Copyright (C) 2021 Universität zu Köln
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.
 *
 *  You should have received a copy of the GNU General Public License
 *  along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

import * as WitnessTokenType from '../Witness/WitnessTokenType.js';
import * as TranscriptionTokenType from '../Witness/WitnessTokenType.js';
import {SequenceWithGroups} from '../Edition/SequenceWithGroups.js';
import * as CollationTableType from '../constants/CollationTableType.js';
import {deepCopy} from '../toolbox/Util.js';
import * as NormalizationSource from '../constants/NormalizationSource.js';
import * as WitnessType from '../Witness/WitnessTokenClass.js';
import {uniq} from '../lib/ToolBox/ArrayUtil.js';

// cleaners
import {CleanerZero} from './CtDataCleaner/CleanerZero.js';
import {CleanerOnePointZero} from './CtDataCleaner/CleanerOnePointZero.js';
import {CleanerOnePointOne} from './CtDataCleaner/CleanerOnePointOne.js';
// updaters
import {UpdaterToOnePointZero} from './CtDataUpdater/UpdaterToOnePointZero.js';
import {UpdaterToOnePointOne} from './CtDataUpdater/UpdaterToOnePointOne.js';
import {UpdaterToOnePointTwo} from './CtDataUpdater/UpdaterToOnePointTwo.js';
import {CleanerOnePointTwo} from './CtDataCleaner/CleanerOnePointTwo.js';
import {UpdaterToOnePointThree} from './CtDataUpdater/UpdaterToOnePointThree.js';
import {CleanerOnePointThree} from './CtDataCleaner/CleanerOnePointThree.js';
import {CleanerOnePointFour} from './CtDataCleaner/CleanerOnePointFour.js';
import {UpdaterToOnePointFour} from './CtDataUpdater/UpdaterToOnePointFour.js';
import {UpdaterToOnePointFive} from "./CtDataUpdater/UpdaterToOnePointFive.js";
import {CleanerOnePointFive} from "./CtDataCleaner/CleanerOnePointFive.js";
import {Punctuation} from '../defaults/Punctuation.js';
import {
  ColumnInformation,
  CtDataInterface,
  CustomApparatusEntryInterface,
  CustomApparatusInterface,
  NonTokenItemIndex,
  SiglaGroupInterface,
  WitnessInterface,
  WitnessTokenInterface
} from "./CtDataInterface.js";
import {SiglaGroupUtil} from "./SiglaGroupUtil.js";
import {FULL_TX, SOURCE} from "../Witness/WitnessType.js";
import {NormalizerRegister} from "../pages/common/NormalizerRegister.js";
import {Matrix} from "../lib/Matrix.js";
import {ValidationError} from "../lib/Error/SystemError.js";
import {FmtText, fromString, getPlainText} from '@thomas-inst/fmt-text';
import * as FmtTextTokenType from '@thomas-inst/fmt-text/FmtTextTokenType';
import {EditionWitnessTokenStringParser} from '../toolbox/EditionWitnessTokenStringParser.js';
import {trimWhiteSpace} from '../toolbox/Util.js';
import {Changes} from "../Edition/WitnessDiffCalculator.js";
import {EditionWitnessReferencesCleaner} from "./CtDataCleaner/EditionWitnessReferencesCleaner.js";
import {getNonTokenItemIndices} from "../Witness/TranscriptionWitness.js";
import {CollationTableConsistencyCleaner} from "./CtDataCleaner/CollationTableConsistencyCleaner.js";

export interface CtCellShift {
  witnessIndex: number;
  firstCol: number;
  lastCol: number;
  direction: 'left' | 'right';
  numCols?: number;
}

export interface CtTokenTextEdit {
  witnessIndex: number;
  tokenIndex: number;
  newText: string;
  normalizerRegister: NormalizerRegister;
}


/*
 A collection of static methods to manipulate the CtData  structure
 */


const schemaVersions = ['0', '1.0', '1.1', '1.2', '1.3', '1.4', '1.5'];


export class CtData {


  static updateSiglum(ctData: CtDataInterface, witnessIndex: number, newSiglum: string) : CtDataInterface {
    if (witnessIndex < 0 || witnessIndex >= ctData.witnesses.length) {
      throw new ValidationError('Witness index out of range');
    }
    const isValid = this.isSiglumValid(ctData, witnessIndex, newSiglum);
    if (isValid !== true) {
      throw new ValidationError(isValid);
    }
    ctData.sigla[witnessIndex] = newSiglum.trim();
    return ctData;
  }

  static isSiglumValid(ctData: CtDataInterface, witnessIndex: number, siglum: string): true | string {
    const trimmedSiglum = siglum.trim();

    if (trimmedSiglum === '') {
      return 'Siglum must have a non-empty value';
    }

    const otherSigla = ctData.sigla.filter((_siglum, index) => index !== witnessIndex);

    if (otherSigla.some(existingSiglum => existingSiglum.trim() === trimmedSiglum)) {
      return 'Siglum is duplicated';
    }

    if (ctData.siglaGroups.some(group => group.siglum.trim() === trimmedSiglum)) {
      return 'Siglum is a sigla group siglum';
    }
    return true;
  }

  static isSiglaGroupValid(ctData: CtDataInterface, siglaGroupIndex: number, group: SiglaGroupInterface): true | string {
    return SiglaGroupUtil.isSiglaGroupValid(ctData, siglaGroupIndex, group);
  }

  static updateSiglaGroup(ctData: CtDataInterface, siglaGroupIndex: number, group: SiglaGroupInterface): CtDataInterface {
    return SiglaGroupUtil.updateSiglaGroup(ctData, siglaGroupIndex, group, this.isSiglaGroupValid);
  }

  static addSiglaGroup(ctData: CtDataInterface, group: SiglaGroupInterface): CtDataInterface {
    return SiglaGroupUtil.addSiglaGroup(ctData, group, this.isSiglaGroupValid);
  }

  static deleteSiglaGroup(ctData: CtDataInterface, siglaGroupIndex: number): CtDataInterface {
    return SiglaGroupUtil.deleteSiglaGroup(ctData, siglaGroupIndex);
  }

  static updateWitnessOrder(ctData: CtDataInterface, newWitnessOrder: number[]) : CtDataInterface {
    if (newWitnessOrder.length !== ctData.witnesses.length) {
      throw new ValidationError('New witness order must have the same length as the number of witnesses');
    }
    if (newWitnessOrder.some((witnessIndex) => witnessIndex < 0 || witnessIndex >= ctData.witnesses.length)) {
      throw new ValidationError('Witness index out of range in new witness order');
    }
    if (uniq(newWitnessOrder).length !== newWitnessOrder.length) {
      throw new ValidationError('New witness order must not contain duplicate witness indices');
    }

    if (ctData.type === 'edition') {
      // edition witness must be the first witnes
      if (newWitnessOrder[0] !== ctData.editionWitnessIndex) {
        throw new ValidationError('Edition witness must be the first witness in the new witness order');
      }
    }

    ctData.witnessOrder = newWitnessOrder;
    if (ctData.type === 'ctable') {
      // keep the edition witness as the top one in collation tables
      ctData.editionWitnessIndex = newWitnessOrder[0];
    }
    return ctData;
  }

  static updateIncludeInAutoMarginalFoliationStatus(ctData: CtDataInterface, witnessIndex: number, newIncludeInMarginalFoliationStatus: boolean) : CtDataInterface {
    if (witnessIndex < 0 || witnessIndex >= ctData.witnesses.length) {
      throw new ValidationError('Witness index out of range');
    }
    const currentStatus = ctData.includeInAutoMarginalFoliation.indexOf(witnessIndex) !== -1;
    if (currentStatus === newIncludeInMarginalFoliationStatus) {
      return ctData;
    }
    if (newIncludeInMarginalFoliationStatus) {
      ctData.includeInAutoMarginalFoliation.push(witnessIndex);
    } else {
      ctData.includeInAutoMarginalFoliation = ctData.includeInAutoMarginalFoliation.filter((index) => index !== witnessIndex);
    }
    return ctData;
  }

  static updateExcludeFromAutoCriticalApparatusStatus(ctData: CtDataInterface, witnessIndex: number, newExcludeFromAutoCriticalApparatusStatus: boolean) : CtDataInterface {
    if (witnessIndex < 0 || witnessIndex >= ctData.witnesses.length) {
      throw new ValidationError('Witness index out of range');
    }
    const currentStatus = ctData.excludeFromAutoCriticalApparatus.indexOf(witnessIndex) !== -1;
    if (currentStatus === newExcludeFromAutoCriticalApparatusStatus) {
      return ctData;
    }
    if (newExcludeFromAutoCriticalApparatusStatus) {
      ctData.excludeFromAutoCriticalApparatus.push(witnessIndex);
    } else {
      ctData.excludeFromAutoCriticalApparatus = ctData.excludeFromAutoCriticalApparatus.filter((index) => index !== witnessIndex);
    }
    return ctData;
  }

  static updateTitle(ctData: CtDataInterface, newTitle: string) : CtDataInterface {
    const normalizedTitle = newTitle.trim();
    if (normalizedTitle.length === 0) {
      throw new ValidationError('Title cannot be empty');
    }
    ctData.title = normalizedTitle;
    return ctData;
  }

  static generateCsv(ctData: CtDataInterface, sep = ',', showNormalizations = false): string {
      let sigla = ctData.sigla;
      let numWitnesses = ctData.witnesses.length;

      let output = '';
      let witnessesToInclude = [];
      for(let i = 0; i < numWitnesses; i++) {
        if (ctData.witnesses[i].witnessType === FULL_TX) {
          witnessesToInclude.push(i);
        }
      }

      if (ctData.type === CollationTableType.EDITION) {
        witnessesToInclude =  [ ctData.editionWitnessIndex, ...witnessesToInclude ];
      }



      for (let k = 0; k < witnessesToInclude.length; k++) {
        let witnessIndex = witnessesToInclude[k];
        let siglum = sigla[witnessIndex];
        output += siglum + sep;
        let ctRefRow = ctData.collationMatrix[witnessIndex];
        for (let tkRefIndex = 0; tkRefIndex < ctRefRow.length; tkRefIndex++) {
          let tokenRef = ctRefRow[tkRefIndex];
          let tokenCsvRep = '';
          if (tokenRef !== -1) {
            let token = ctData.witnesses[witnessIndex].tokens[tokenRef];
            tokenCsvRep = this.getCsvRepresentationForToken(token, showNormalizations);
          }
          output += tokenCsvRep + sep;
        }
        output += '\n';
      }
      return output;
  }

  private static getCsvRepresentationForToken(tkn: WitnessTokenInterface, showNormalizations: boolean) {
    if (tkn.tokenType === 'empty') {
      return '';
    }
    let text = tkn.text;
    if (showNormalizations && tkn.normalizedText !== undefined) {
      text = tkn.normalizedText ;
    }
    return '"' + text + '"';
  }

  /**
   * Returns the pageIds used in every witness in ctData
   * @param {CtDataInterface}ctData
   */
  static getPageIds(ctData: CtDataInterface): number[][] {
    return ctData.witnesses.map((witness, index) => {
      if (witness.witnessType !== FULL_TX) {
        return [];
      }
      if (witness.items === undefined) {
        console.warn(`FullTx witness ${index} has no items`);
        return [];
      }
      return uniq(witness.items.map((item) => {
        return item.address.pageId;
      }).sort());
    });
  }

  /**
   * Returns an array with information about every column present in a fullTx witness
   */
  static getColumnsForWitness(ctData: CtDataInterface, witnessIndex: number): ColumnInformation[] {
    if (ctData.witnesses[witnessIndex] === undefined) {
      return [];
    }
    let witness = ctData.witnesses[witnessIndex];
    if (witness.witnessType !== WitnessType.FULL_TX) {
      return [];
    }
    if (witness.items === undefined) {
      console.warn(`FullTx witness ${witnessIndex} has no items`);
      return [];
    }
    let colStringArray: string[] = uniq(witness['items'].map((item) => {
      return `${item.address.pageId}-${item.address.column}`;
    }));

    return colStringArray.map((colString) => {
      let fields = colString.split('-');
      return {
        pageId: parseInt(fields[0]), column: parseInt(fields[1])
      };
    });
  }


  /**
   * Returns an array of WitnessTokens with the tokens in the given column of the CtData's
   * collation table
   *
   * @param ctData
   * @param col
   */
  static getCollationTableColumn(ctData: CtDataInterface, col: number): WitnessTokenInterface[] {
    let column: WitnessTokenInterface[] = [];
    ctData.collationMatrix.forEach((tokenRefs, row) => {
      let ref = tokenRefs[col];
      const tokens = ctData.witnesses[row].tokens;
      if (ref === -1 || tokens === undefined) {
        column[row] = {fmtText: [], text: "", tokenClass: "", tokenType: WitnessTokenType.EMPTY};
      } else {
        column[row] = tokens[ref];
      }
    });
    return column;
  }

  static getCleanAndUpdatedCtData(sourceCtData: CtDataInterface, verbose = true, debug = false): CtDataInterface {

    function getCleanerForSchemaVersion(sourceSchemaVersion: string, verbose: boolean, debug: boolean) {
      switch (sourceSchemaVersion) {
        case '0':
          return new CleanerZero({verbose: verbose, debug: debug});
        case '1.0':
          return new CleanerOnePointZero({verbose: verbose, debug: debug});
        case '1.1':
          return new CleanerOnePointOne({verbose: verbose, debug: debug});

        case '1.2':
          return new CleanerOnePointTwo({verbose: verbose, debug: debug});

        case '1.3':
          return new CleanerOnePointThree({verbose: verbose, debug: debug});

        case '1.4':
          return new CleanerOnePointFour({verbose: verbose, debug: debug});

        case '1.5':
          return new CleanerOnePointFive({verbose: verbose, debug: debug});

        default:
          throw new Error(`Invalid source schema ${sourceSchemaVersion} requested`);
      }
    }

    function getUpdaterForTargetSchemaVersion(targetSchemaVersion: string, verbose: boolean, debug: boolean) {
      switch (targetSchemaVersion) {
        case '1.0':
          return new UpdaterToOnePointZero({verbose: verbose, debug: debug});

        case '1.1':
          return new UpdaterToOnePointOne({verbose: verbose, debug: debug});

        case '1.2':
          return new UpdaterToOnePointTwo({verbose: verbose, debug: debug});

        case '1.3':
          return new UpdaterToOnePointThree({verbose: verbose, debug: debug});

        case '1.4':
          return new UpdaterToOnePointFour({verbose: verbose, debug: debug});

        case '1.5':
          return new UpdaterToOnePointFive({verbose: verbose, debug: debug});

        default:
          throw new Error(`Invalid target schema ${targetSchemaVersion} requested`);
      }
    }

    if (sourceCtData.schemaVersion === undefined) {
      sourceCtData.schemaVersion = '0';
    }
    if (debug) {
      verbose = true;
    }

    let currentSchemaVersionIndex = schemaVersions.indexOf(sourceCtData['schemaVersion']);
    if (currentSchemaVersionIndex === -1) {
      throw new Error(`Invalid CtData schema version found: ${sourceCtData['schemaVersion']}`);
    }
    let ctData = sourceCtData;
    while (currentSchemaVersionIndex < schemaVersions.length) {
      // clean the data
      let cleaner = getCleanerForSchemaVersion(ctData['schemaVersion'], verbose, debug);
      ctData = cleaner.getCleanCtData(ctData);
      if (currentSchemaVersionIndex !== schemaVersions.length - 1) {
        // not the latest schema version, so update
        let updater = getUpdaterForTargetSchemaVersion(schemaVersions[currentSchemaVersionIndex + 1], verbose, debug);
        ctData = updater.update(ctData);
      }
      currentSchemaVersionIndex++;
    }

    return ctData;

  }

  /**
   * Returns a copy of a CtDataObject
   */
  static copyFromObject(ctDataObject: any) {
    // console.log(`Copying ctData`)
    let ctData: CtDataInterface = deepCopy(ctDataObject);
    // console.log(ctData)
    ctData = this.fixFmtText(ctData);
    return ctData;
  }

  static fixFmtText(ctData: CtDataInterface): CtDataInterface {
    if (ctData.customApparatuses === undefined) {
      // not an edition
      return ctData;
    }
    // fix FmtText
    for (let i = 0; i < ctData.customApparatuses.length; i++) {
      for (let entryN = 0; entryN < ctData.customApparatuses[i].entries.length; entryN++) {
        for (let subEntryN = 0; subEntryN < ctData.customApparatuses[i].entries[entryN].subEntries.length; subEntryN++) {
          if (ctData.customApparatuses[i].entries[entryN].subEntries[subEntryN].fmtText !== undefined) {
            // this is a custom entry, other types do not have a fmtText
            //ctData.customApparatuses[i].entries[entryN].subEntries[subEntryN].fmtText = ctData.customApparatuses[i].entries[entryN].subEntries[subEntryN].fmtText;
          }
        }
      }
    }
    return ctData;
  }

  /**
   * Finds and returns a non-empty main text token index based on the given parameters.
   * The method iterates through tokens, skipping those classified as punctuation-only or empty,
   * moving forward or backward based on the `forward` parameter.
   *
   * @param {number} ctIndex - The starting index to search for a non-empty main text token.
   * @param {number[]} ctIndexToMainTextMap - A mapping array that maps token indices to main text indices.
   * @param {WitnessTokenInterface[]} baseWitnessTokens - An array of token objects, each with a `text` property.
   * @param {boolean} forward - A flag indicating the search direction (true for forward, false for backward).
   * @param {string} [lang=''] - The language code for interpreting punctuation (optional, defaults to an empty string).
   * @return {number} The index of the found main text token, or -1 if no valid token is found.
   */
  static findNonEmptyMainTextToken(ctIndex: number, ctIndexToMainTextMap: number[], baseWitnessTokens: WitnessTokenInterface[], forward: boolean, lang: string = ''): number {
    while (ctIndex >= 0 && ctIndex < ctIndexToMainTextMap.length && (ctIndexToMainTextMap[ctIndex] === -1 || Punctuation.stringIsAllPunctuation(baseWitnessTokens[ctIndex]['text'], lang))) {
      ctIndex = forward ? ctIndex + 1 : ctIndex - 1;
    }
    if (ctIndex < 0 || ctIndex >= ctIndexToMainTextMap.length) {
      return -1;
    }
    return ctIndexToMainTextMap[ctIndex];
  }


  /**
   * Updates ctData with the given entry, which is normally produced by the apparatus entry editor
   * in EditionComposer's ApparatusPanel
   */
  static updateCustomApparatuses(ctData: CtDataInterface, apparatusType: string, editedEntry: CustomApparatusEntryInterface): CtDataInterface {
    // console.log(`Updating customs apparatuses for apparatus '${apparatusType}'`, editedEntry);
    // console.log(editedEntry);

    // First, let's get the right apparatus
    let apparatusIndex = ctData.customApparatuses.map((app) => {
      return app.type;
    }).indexOf(apparatusType);

    if (apparatusIndex === -1) {
      throw new Error(`Unknown apparatus type ${apparatusType}`);
    }

    let customApparatus = ctData.customApparatuses[apparatusIndex];
    let newEntry: CustomApparatusEntryInterface = deepCopy(editedEntry);
    // newEntry.preLemma = '';
    // newEntry.lemmaText = '';

    // new entry, first get the auto subEntries
    newEntry.subEntries = editedEntry.subEntries.filter((subEntry) => {
      return subEntry.type === 'auto';
    });
    // add all other subEntries
    newEntry.subEntries.push(...editedEntry.subEntries.filter((subEntry) => {
      return subEntry.type !== 'auto';
    }));
    // console.log(`New Entry`);
    // console.log(deepCopy(newEntry));

    // Does the entry exist already?
    let entryIndex = customApparatus.entries.map((entry) => {
      return `${entry.from}-${entry.to}`;
    }).indexOf(`${editedEntry.from}-${editedEntry.to}`);
    // console.log(`Entry Index: ${entryIndex}`);

    // Is this an entry that actually changes anything?
    if (this.isEntryEqualToDefault(newEntry)) {
      // console.log(`New entry is equal to default`);
      if (entryIndex !== -1) {
        // console.log(`Deleting entry that is now equal to default`);
        ctData.customApparatuses[apparatusIndex].entries = ctData.customApparatuses[apparatusIndex].entries.filter((_entry, index) => {
          return index !== entryIndex;
        });
      }
    } else {
      if (entryIndex === -1) {
        // console.log(`Adding new entry`);
        ctData.customApparatuses[apparatusIndex].entries.push(newEntry);
      } else {
        // console.log(`Replacing existing entry ${entryIndex}`);
        ctData.customApparatuses[apparatusIndex].entries[entryIndex] = newEntry;
      }
    }

    return ctData;
  }

  static isEntryEqualToDefault(entry: CustomApparatusEntryInterface): boolean {
    if (entry.subEntries.length !== 0 || (entry.tags ?? []).length !== 0) {
      return false;
    }
    let vars = ['preLemma', 'lemma', 'postLemma', 'separator'];
    for (let i = 0; i < vars.length; i++) {
      // @ts-ignore
      if (entry[vars[i]] !== '') {
        return false;
      }
    }
    return true;
  }

  /**
   * Empties a token in a witness
   * @param ctData
   * @param {number} witnessIndex
   * @param {number} tokenIndex
   */
  static emptyWitnessToken(ctData: CtDataInterface, witnessIndex: number, tokenIndex: number) {
   if (ctData.witnesses[witnessIndex].tokens === undefined) {
      return ctData;
    }
    ctData.witnesses[witnessIndex].tokens[tokenIndex].text = '';
    ctData.witnesses[witnessIndex].tokens[tokenIndex].tokenType = WitnessTokenType.EMPTY;
    if (ctData.type === CollationTableType.EDITION && witnessIndex === ctData.editionWitnessIndex) {
      // find CT column that refers to this token
      let ctColumnIndex = ctData.collationMatrix[witnessIndex].indexOf(tokenIndex);
      if (ctColumnIndex === -1) {
        // no reference to this token in collation table, so nothing to do
        return ctData;
      }
      return this.fixReferencesToEmptyTokensInEditionWitness(ctData, ctColumnIndex);
    }
    return ctData;
  }

  /**
   * Fixes references to empty token in the editionWitness
   * @param ctData
   * @param ctColumnIndex the CT column, if -1, looks into all columns
   */
  static fixReferencesToEmptyTokensInEditionWitness(ctData: CtDataInterface, ctColumnIndex = -1) {
    if (ctData.type !== CollationTableType.EDITION) {
      return ctData;
    }
    let editionWitnessIndex = ctData.editionWitnessIndex;
    let ctRow = ctData.collationMatrix[editionWitnessIndex];
    let editionWitnessTokens = ctData.witnesses[editionWitnessIndex].tokens;
    if (editionWitnessTokens === undefined) {
      throw new Error(`Edition witness ${editionWitnessIndex} has no tokens`);
    }
    let ctColumnStart = 0;
    let ctColumnEnd = ctRow.length - 1;
    if (ctColumnIndex >= 0) {
      ctColumnStart = ctColumnIndex;
      ctColumnEnd = ctColumnIndex;
    }

    //console.log(`Fixing references to empty tokens from column ${ctColumnStart} to ${ctColumnEnd}`)

    for (let column = ctColumnStart; column < ctRow.length && column <= ctColumnEnd; column++) {
      if (editionWitnessTokens[ctRow[column]].tokenType !== WitnessTokenType.EMPTY) {
        //console.log(`Edition witness at ${column} (index ${ctRow[column]} is not empty (type =  ${editionWitnessTokens[ctRow[column]].tokenType}) `)
        continue;
      }
      // console.log(`Edition witness token is empty at column ${column}`)
      ctData.customApparatuses.forEach((app) => {
        const entriesToDelete: number[] = [];
        app.entries = app.entries.map((entry, entryIndex) => {
          if (entry.from !== entry.to) {
            // the default action for entries associated with a range of columns
            // in which one of the ends of the range is an empty token is to
            // shrink the range
            if (entry.from === column) {
              // find the next non-empty token in the range
              let newFrom = -1;
              for (let j = entry.from + 1; j <= entry.to; j++) {
                if (ctRow[j] !== -1 && editionWitnessTokens[ctRow[j]].tokenType !== WitnessTokenType.EMPTY) {
                  newFrom = j;
                  break;
                }
              }
              if (newFrom !== -1) {
                console.warn(`Changed entry.from index in apparatus '${app.type}' to non-empty token. Before: ${entry.from}, after: ${newFrom}`);
                console.log(entry);
                entry.from = newFrom;
              } else {
                // mark the entry so that the filter below deletes it
                entriesToDelete.push(entryIndex);
                //entry.toDelete = true
              }
            }
            if (entry.to === column) {
              // find the next non-empty token in the range
              let newTo = -1;
              for (let j = entry.to - 1; j >= entry.from; j--) {
                if (ctRow[j] !== -1 && editionWitnessTokens[ctRow[j]].tokenType !== WitnessTokenType.EMPTY) {
                  newTo = j;
                  break;
                }
              }
              if (newTo !== -1) {
                console.warn(`Changed entry.to index in apparatus '${app.type}' to non-empty token. Before: ${entry.to}, after: ${newTo}`);
                console.log(entry);
                entry.to = newTo;
              } else {
                // mark the entry so that the filter below deletes it
                entriesToDelete.push(entryIndex);
                // entry.toDelete = true;
              }
            }
          }
          return entry;
        }).filter((entry, entryIndex) => {
          // remove entries marked for deletion
          if (entriesToDelete.indexOf(entryIndex) !== -1) {
            console.warn(`Removing multi-column custom apparatus entry in '${app.type}' with an end of the range referring to empty token  (ctCol ${column})`);
            console.log(entry);
            return false;
          }
          // remove single-column entries that refer to the token
          if (entry.from === column || entry.to === column) {
            console.warn(`Removing single-column custom apparatus entry in '${app.type}' referring to empty token  (ctCol ${column})`);
            console.log(entry);
            return false;
          }
          return true;
        });
      });
    }

    return ctData;
  }

  static fixDuplicatedEntriesInCustomApparatuses(ctData: CtDataInterface) {
    if (ctData.type !== CollationTableType.EDITION) {
      return ctData;
    }
    ctData.customApparatuses.forEach((app, appIndex) => {
      let entryCounts: any = [];
      app.entries.forEach((entry, entryIndex) => {
        let key = `${entry.from}_${entry.to}`;
        if (entryCounts[key] === undefined) {
          entryCounts[key] = {from: entry.from, to: entry.to, indexes: [entryIndex]};
        } else {
          entryCounts[key].indexes.push(entryIndex);
        }
      });
      let entriesToDelete: any = [];
      Object.keys(entryCounts).forEach((ecKey) => {
        let ec = entryCounts[ecKey];
        if (ec.indexes.length > 1) {
          // duplicated entry
          console.log(`Duplicated entry in custom apparatus '${app.type}' from ${ec.from} to ${ec.to}, indexes ${ec.indexes.join(', ')}`);
          // remove all but the last entry
          for (let i = 0; i < ec.indexes.length - 1; i++) {
            console.log(`... entry ${ec.indexes[i]} will be deleted`);
            entriesToDelete.push(ec.indexes[i]);
          }
        }
      });
      if (entriesToDelete.length > 0) {
        ctData.customApparatuses[appIndex].entries = ctData.customApparatuses[appIndex].entries.filter((_entry, entryIndex) => {
          return entriesToDelete.indexOf(entryIndex) === -1;
        });
      }
    });

    return ctData;

  }


  /**
   * Returns an array with the given witness tokens as they are laid out
   * in the collation table, replacing empty references with empty tokens
   *
   * @param {CtDataInterface}ctData
   * @param {number} witnessIndex
   * @return {WitnessTokenInterface[]}
   */
  static getCtWitnessTokens(ctData: CtDataInterface, witnessIndex: number): WitnessTokenInterface[] {
    return ctData.collationMatrix[witnessIndex]
    .map(tokenRef => (tokenRef === -1 || ctData.witnesses[witnessIndex].tokens === undefined) ? {
      tokenType: WitnessTokenType.EMPTY, text: '', tokenClass: '', fmtText: []
    } : ctData.witnesses[witnessIndex].tokens[tokenRef]);
  }

  static getCollationMatrix(ctData: CtDataInterface) {
    let rawCollationMatrix = ctData.collationMatrix;
    let m = new Matrix(rawCollationMatrix.length, rawCollationMatrix.length === 0 ? 0 : rawCollationMatrix[0].length, -1);
    rawCollationMatrix.forEach((row, rowIndex) => {
      row.forEach((ref, colIndex) => {
        m.setValue(rowIndex, colIndex, ref);
      });
    });
    return m;
  }

  static getCtRowWitnessIndexes(ctData: CtDataInterface): number[] {
    return ctData.witnessOrder.filter((witnessIndex) => {
      return ctData.witnesses[witnessIndex]?.witnessType !== SOURCE;
    });
  }

  static canShiftCells(ctData: CtDataInterface, shift: CtCellShift): boolean {
    const numCols = shift.numCols ?? 1;
    const numTableColumns = ctData.collationMatrix[0]?.length ?? 0;
    if (!Number.isInteger(shift.witnessIndex) ||
      !this.getCtRowWitnessIndexes(ctData).includes(shift.witnessIndex) ||
      ctData.collationMatrix[shift.witnessIndex]?.length !== numTableColumns ||
      !Number.isInteger(shift.firstCol) || !Number.isInteger(shift.lastCol) ||
      !Number.isInteger(numCols) || numCols < 1 ||
      shift.firstCol < 0 || shift.lastCol < shift.firstCol || shift.lastCol >= numTableColumns ||
      (shift.direction !== 'left' && shift.direction !== 'right')) {
      return false;
    }

    const targetStart = shift.direction === 'left' ? shift.firstCol - numCols : shift.lastCol + 1;
    const targetEnd = shift.direction === 'left' ? shift.firstCol - 1 : shift.lastCol + numCols;
    if (targetStart < 0 || targetEnd >= numTableColumns) {
      return false;
    }
    for (let col = targetStart; col <= targetEnd; col++) {
      if (!this.isCtCellEmpty(ctData, shift.witnessIndex, col)) {
        return false;
      }
    }
    return true;
  }

  static shiftCells(ctData: CtDataInterface, shift: CtCellShift): CtDataInterface {
    if (!this.canShiftCells(ctData, shift)) {
      throw new ValidationError('Cannot shift cells into the requested range');
    }

    const numCols = shift.numCols ?? 1;
    const row = ctData.collationMatrix[shift.witnessIndex].slice();
    const originalRow = row.slice();
    if (shift.direction === 'right') {
      for (let col = shift.firstCol; col < shift.firstCol + numCols; col++) {
        row[col] = -1;
      }
      for (let col = shift.firstCol + numCols; col <= shift.lastCol + numCols; col++) {
        row[col] = originalRow[col - numCols];
      }
    } else {
      for (let col = shift.lastCol; col > shift.lastCol - numCols; col--) {
        row[col] = -1;
      }
      for (let col = shift.lastCol - numCols; col >= shift.firstCol - numCols; col--) {
        row[col] = originalRow[col + numCols];
      }
    }

    if (ctData.type === CollationTableType.EDITION && shift.witnessIndex === ctData.editionWitnessIndex) {
      const tokens = ctData.witnesses[shift.witnessIndex].tokens;
      if (tokens === undefined) {
        throw new ValidationError(`Edition witness ${shift.witnessIndex} has no tokens`);
      }
      const reorderedTokens = row.map((tokenRef) => {
        if (tokenRef === -1) {
          return emptyEditionWitnessToken();
        }
        if (tokens[tokenRef] === undefined) {
          throw new ValidationError(`Edition witness token reference ${tokenRef} is invalid`);
        }
        return tokens[tokenRef];
      });
      ctData.witnesses[shift.witnessIndex].tokens = reorderedTokens;
      ctData.collationMatrix[shift.witnessIndex] = reorderedTokens.map((_token, index) => index);
      ctData.customApparatuses = this.fixReferencesInCustomApparatusesAfterEditionWitnessCellShift(
        ctData,
        shift.firstCol,
        shift.lastCol,
        numCols,
        shift.direction
      );
    } else {
      ctData.collationMatrix[shift.witnessIndex] = row;
    }
    return ctData;
  }

  static setColumnGroupedWithNext(ctData: CtDataInterface, col: number, grouped: boolean): CtDataInterface {
    const numColumns = ctData.collationMatrix[0]?.length ?? 0;
    if (!Number.isInteger(col) || col < 0 || col >= numColumns - 1) {
      throw new ValidationError(`Invalid column index ${col} for grouping`);
    }
    const sequence = new SequenceWithGroups(numColumns, ctData.groupedColumns);
    if (grouped) {
      sequence.groupWithNext(col);
    } else {
      sequence.ungroupWithNext(col);
    }
    ctData.groupedColumns = sequence.getGroupedNumbers();
    return ctData;
  }

  static isColumnEmpty(ctData: CtDataInterface, col: number): boolean {
    if (!Number.isInteger(col) || col < 0 || col >= (ctData.collationMatrix[0]?.length ?? 0)) {
      throw new ValidationError(`Invalid column index ${col}`);
    }
    return this.getCtRowWitnessIndexes(ctData).every((witnessIndex) => {
      return this.isCtCellEmpty(ctData, witnessIndex, col);
    });
  }

  static canDeleteColumn(ctData: CtDataInterface, col: number): boolean {
    const numColumns = ctData.collationMatrix[0]?.length ?? 0;
    if (!Number.isInteger(col) || col < 0 || col >= numColumns) {
      return false;
    }
    return this.isColumnEmpty(ctData, col);
  }

  static deleteColumn(ctData: CtDataInterface, col: number): CtDataInterface {
    if (!this.canDeleteColumn(ctData, col)) {
      throw new ValidationError(`Column ${col} cannot be deleted`);
    }
    if (ctData.type === CollationTableType.EDITION &&
      ctData.witnesses[ctData.editionWitnessIndex]?.tokens === undefined) {
      throw new ValidationError(`Edition witness ${ctData.editionWitnessIndex} has no tokens`);
    }

    const numColumns = ctData.collationMatrix[0].length;
    const columnSequence = new SequenceWithGroups(numColumns, ctData.groupedColumns);
    columnSequence.removeNumber(col);
    const matrix = this.getCollationMatrix(ctData);
    matrix.deleteColumn(col);
    ctData.collationMatrix = getRawCollationMatrixFromMatrixHelper(matrix);
    ctData.groupedColumns = columnSequence.getGroupedNumbers();

    if (ctData.type === CollationTableType.EDITION) {
      const editionWitnessIndex = ctData.editionWitnessIndex;
      const oldTokens = ctData.witnesses[editionWitnessIndex].tokens;
      if (oldTokens === undefined) {
        throw new ValidationError(`Edition witness ${editionWitnessIndex} has no tokens`);
      }
      const newTokens = ctData.collationMatrix[editionWitnessIndex].map((tokenRef) => {
        if (tokenRef === -1) {
          return emptyEditionWitnessToken();
        }
        if (oldTokens[tokenRef] === undefined) {
          throw new ValidationError(`Edition witness token reference ${tokenRef} is invalid`);
        }
        return oldTokens[tokenRef];
      });
      ctData.witnesses[editionWitnessIndex].tokens = newTokens;
      ctData.collationMatrix[editionWitnessIndex] = newTokens.map((_token, index) => index);
    }
    ctData.customApparatuses = this.fixReferencesInCustomApparatusesAfterColumnDelete(ctData, col);
    return ctData;
  }

  static getDeletableColumns(ctData: CtDataInterface): number[] {
    const numColumns = ctData.collationMatrix[0]?.length ?? 0;
    return Array.from({length: numColumns}, (_unused, col) => col).filter((col) => {
      return this.canDeleteColumn(ctData, col);
    });
  }

  static compactTable(ctData: CtDataInterface): CtDataInterface {
    this.getDeletableColumns(ctData).reverse().forEach((col) => {
      this.deleteColumn(ctData, col);
    });
    return ctData;
  }

  static editWitnessTokenText(ctData: CtDataInterface, edit: CtTokenTextEdit): CtDataInterface {
    const {witnessIndex, tokenIndex, normalizerRegister} = edit;
    const witness = ctData.witnesses[witnessIndex];
    if (ctData.type !== CollationTableType.EDITION || witnessIndex !== ctData.editionWitnessIndex ||
      witness === undefined || witness.witnessType !== 'edition' || !Number.isInteger(tokenIndex) ||
      tokenIndex < 0 || witness.tokens[tokenIndex] === undefined ||
      witness.tokens[tokenIndex].tokenType === WitnessTokenType.FORMAT_MARK) {
      throw new ValidationError(`Invalid edition witness token ${witnessIndex}:${tokenIndex}`);
    }

    const newText = trimWhiteSpace(edit.newText);
    const currentToken = witness.tokens[tokenIndex];
    if (currentToken.text === newText) {
      return ctData;
    }
    if (newText === '') {
      return this.emptyWitnessToken(ctData, witnessIndex, tokenIndex);
    }

    const tokenType = Punctuation.stringIsAllPunctuation(newText, ctData.lang)
      ? WitnessTokenType.PUNCTUATION
      : WitnessTokenType.WORD;
    if (currentToken.fmtText === undefined) {
      currentToken.text = newText;
    } else {
      const newFmtText = fmtTextChangePlainText(currentToken.fmtText, newText);
      currentToken.fmtText = newFmtText;
      currentToken.text = getPlainText(newFmtText);
    }
    currentToken.tokenType = tokenType;
    if (tokenType === WitnessTokenType.WORD) {
      let normalizedText: string | undefined;
      let normalizationSource: string | undefined;
      if (ctData.automaticNormalizationsApplied.length !== 0) {
        normalizedText = normalizerRegister.applyNormalizerList(ctData.automaticNormalizationsApplied, newText);
        normalizationSource = NormalizationSource.COLLATION_EDITOR_AUTOMATIC;
      }
      const parsedTokens = EditionWitnessTokenStringParser.parse(newText, ctData.lang, true, true);
      if (parsedTokens.length === 1 && parsedTokens[0].normalizedText !== '') {
        normalizedText = parsedTokens[0].normalizedText;
        normalizationSource = NormalizationSource.PARSER_NORMALIZER;
      }
      if (newText !== normalizedText) {
        currentToken.normalizedText = normalizedText;
        currentToken.normalizationSource = normalizationSource;
      } else if (currentToken.normalizationSource === NormalizationSource.COLLATION_EDITOR_AUTOMATIC ||
        currentToken.normalizationSource === NormalizationSource.PARSER_NORMALIZER) {
        delete currentToken.normalizedText;
        delete currentToken.normalizationSource;
      }
    }
    return ctData;
  }

  private static isCtCellEmpty(ctData: CtDataInterface, witnessIndex: number, col: number): boolean {
    const tokenRef = ctData.collationMatrix[witnessIndex]?.[col];
    if (tokenRef === -1) {
      return true;
    }
    if (tokenRef === undefined) {
      return false;
    }
    const witnessToken = ctData.witnesses[witnessIndex]?.tokens[tokenRef];
    return witnessToken?.tokenType === WitnessTokenType.EMPTY;
  }

  private static fixReferencesInCustomApparatusesAfterColumnDelete(ctData: CtDataInterface, deletedCol: number): CustomApparatusInterface[] {
    return ctData.customApparatuses.map((apparatus) => {
      const newApparatus = deepCopy(apparatus);
      newApparatus.entries = apparatus.entries.flatMap((entry) => {
        if (entry.from === deletedCol && entry.to === deletedCol) {
          return [];
        }
        const newEntry = deepCopy(entry);
        if (newEntry.from > deletedCol) {
          newEntry.from--;
        }
        if (newEntry.to >= deletedCol) {
          newEntry.to--;
        }
        return [newEntry];
      });
      return newApparatus;
    });
  }
  
  static updateWitness(ctData: CtDataInterface, witnessIndex: number, changeData: Changes, newWitness: WitnessInterface) : CtDataInterface {
    //process column inserts
    let insertedColumns = 0;
    let newTokenIndexes: any[] = [];
    changeData.ctChanges.forEach((change) => {
      if (change.type === 'insertColAfter') {
        console.log(`Processing insertCol after ${change.afterCol}, newTokenIndex = ${change.tokenIndexInNewWitness}`);
        if (change.afterCol === undefined) {
          console.error(`Found undefined afterCol in change data`, change);
          throw new Error(`Found undefined afterCol in change data`);
        }
        CtData.insertColumnsAfter(ctData, change.afterCol + insertedColumns, 1);
        insertedColumns++;
        newTokenIndexes.push({index: change.afterCol + insertedColumns, new: change.tokenIndexInNewWitness});
      }
    });

    // Update references in collation table
    // this takes care of all 'replace' and 'empty' changes
    console.log(`Updating references in collation table`);
    ctData.collationMatrix[witnessIndex] = ctData.collationMatrix[witnessIndex].map((ref, i) => {
      if (ref === -1) {
          return ref;
      }
      let newRef = changeData['tokenConversionArray'][ref];
      if (newRef === undefined) {
        newRef = -1;
        console.warn(`Col ${i}: Found undefined new ref in token conversion array, currentRef = ${ref}, setting to -1 for now`);
      }
      return newRef;
    });

    newTokenIndexes.forEach((nti) => {
      let oldRef = ctData.collationMatrix[witnessIndex][nti.index];
      if (oldRef !== -1) {
        console.warn(`Col: ${nti.index}, reference is not -1, cannot change to ${nti.new}. This should not happen!`);
      } else {
        console.log(`Col: ${nti.index}, ref changes from ${oldRef}  to ${nti.new}`);
        ctData.collationMatrix[witnessIndex][nti.index] = nti.new;
      }
    });

    // 3. replace witness in ctData
    ctData.witnesses[witnessIndex] = newWitness;

    //4. Clean up references
    let referencesCleaner = new EditionWitnessReferencesCleaner({verbose: true});
    ctData = referencesCleaner.getCleanCtData(ctData);

    // 5. Recalculate non-token item indices
    const calculated = getNonTokenItemIndices(newWitness.tokens, newWitness.items ?? []);
    const clean: {[key: number]: NonTokenItemIndex} = {};
    for (let i=0; i < calculated.length; i++) {
      if (calculated[i].pre.length === 0 && calculated[i].post.length === 0) {
        continue;
      }
      clean[i] = calculated[i];
    }
    ctData.witnesses[witnessIndex].nonTokenItemIndexes = clean;

    // 5.Fixes inconsistencies
    let consistencyCleaner = new CollationTableConsistencyCleaner({verbose: true});
    ctData = consistencyCleaner.getCleanCtData(ctData);
    let inconsistencyErrors = consistencyCleaner.getErrors();
    if (inconsistencyErrors.length !== 0) {
      console.warn(`Inconsistencies found after update!`, inconsistencyErrors);
    }
    return ctData;
  }

  static insertColumnsAfter(ctData: CtDataInterface, col: number, numCols: number): CtDataInterface {
    if (!Number.isInteger(numCols) || numCols < 1) {
      throw new ValidationError(`Invalid number of columns to insert: ${numCols}`);
    }
    // 1. insert columns in collation table
    let collationMatrix = this.getCollationMatrix(ctData);
    if (!Number.isInteger(col) || col < -1 || col >= collationMatrix.nCols) {
      throw new ValidationError(`Invalid column index ${col} for insertion`);
    }
    if (collationMatrix.nRows === 0) {
      return ctData;
    }
    if (ctData.type === CollationTableType.EDITION &&
      ctData.witnesses[ctData.editionWitnessIndex]?.tokens === undefined) {
      throw new ValidationError(`Edition witness ${ctData.editionWitnessIndex} has no tokens`);
    }
    let columnSequence = new SequenceWithGroups(collationMatrix.nCols, ctData['groupedColumns']);
    for (let i = 0; i < numCols; i++) {
      collationMatrix.addColumnAfter(col, -1);
      columnSequence.insertNumberAfter(col);
    }
    ctData.collationMatrix = getRawCollationMatrixFromMatrixHelper(collationMatrix);
    ctData.groupedColumns = columnSequence.getGroupedNumbers();

    if (ctData.type === CollationTableType.EDITION) {
      // 2. insert empty tokens in edition witness
      let editionIndex = ctData.editionWitnessIndex;
      if (ctData.witnesses[editionIndex].tokens === undefined) {
        throw new Error(`Edition witness ${editionIndex} has no tokens`);
      }
      for (let i = 0; i < numCols; i++) {
        ctData.witnesses[editionIndex].tokens.splice(col + 1, 0, {
          tokenClass: 'edition', tokenType: WitnessTokenType.EMPTY, text: "", fmtText: []
        });
      }
      // 3. fix references in collation matrix
      ctData.collationMatrix[editionIndex] = ctData.collationMatrix[editionIndex].map((_ref, i) => {
        return i;
      });

      // 4. fix references in custom apparatuses
      ctData.customApparatuses = this.fixReferencesInCustomApparatusesAfterColumnAdd(ctData, col, numCols);
    }

    return ctData;
  }

  static fixReferencesInCustomApparatusesAfterColumnAdd(ctData: CtDataInterface, col: number, numCols: number): CustomApparatusInterface[] {
    return ctData.customApparatuses.map((app) => {
      let newApp: CustomApparatusInterface = deepCopy(app);
      newApp.entries = app.entries.map((entry) => {
        let newEntry = deepCopy(entry);
        if (entry.from > col) {
          // console.log(`Shifting entry from=${entry.from}, new from = ${entry.from + numCols}`)
        }
        newEntry.from = entry.from > col ? entry.from + numCols : entry.from;
        newEntry.to = entry.to > col ? entry.to + numCols : entry.to;
        return newEntry;
      });
      return newApp;
    });
  }

  /**
   * Updates the custom apparatus indexes after a shift in the edition witness tokens
   */
  static fixReferencesInCustomApparatusesAfterEditionWitnessCellShift(ctData: CtDataInterface, fromCol: number, toCol: number, numCols: number, direction: string): CustomApparatusInterface[] {

    // console.log(`Fixing custom apparatus references after cell shift: ${fromCol}-${toCol}, by ${numCols} cols, ${direction}`);
    return ctData.customApparatuses.map((app) => {
      let newApp = deepCopy(app);
      let shift = numCols;
      if (direction === 'left') {
        shift = -shift;
      }
      // make sure fromCol <= toCol
      if (fromCol > toCol) {
        let tmp = fromCol;
        fromCol = toCol;
        toCol = tmp;
      }

      newApp.entries = app.entries.map((entry) => {
        let newEntry = deepCopy(entry);
        newEntry.from = entry.from;
        if (entry.from >= fromCol && entry.from <= toCol) {
          newEntry.from = entry.from + shift;
          // console.log(`Shifting app. ${app.type} entry ${i} 'from' index: ${entry.from} by ${shift} to ${newEntry.from}`);
        }
        newEntry.to = entry.to;
        if (entry.to >= fromCol && entry.to <= toCol) {
          newEntry.to = entry.to + shift;
          // console.log(`Shifting app. ${app.type} entry ${i} 'to' index: ${entry.to} by ${shift} to ${newEntry.to}`);
        }
        return newEntry;
      });
      return newApp;
    });
  }


  static getCustomApparatusEntryIndexFromType(ctData: CtDataInterface, apparatusType: string): number {
    return ctData.customApparatuses.map((app) => {
      return app.type;
    }).indexOf(apparatusType);
  }

  static getCustomApparatusEntryIndexForCtRange(ctData: CtDataInterface, apparatusType: string, ctFrom: number, ctTo: number): number {

    let apparatusIndex = this.getCustomApparatusEntryIndexFromType(ctData, apparatusType);
    if (apparatusIndex === -1) {
      return -1;
    }

    let index = -1;

    ctData.customApparatuses[apparatusIndex].entries.forEach((entry, entryIndex) => {
      // ignore 'section'
      if (entry['from'] === ctFrom && entry['to'] === ctTo) {
        index = entryIndex;
      }
    });
    return index;
  }


  static applyAutomaticNormalizations(ctData: CtDataInterface, normalizerRegister: NormalizerRegister, normalizationsToApply: string[]): CtDataInterface {

    ctData.automaticNormalizationsApplied = normalizationsToApply;

    for (let i = 0; i < ctData.witnesses.length; i++) {
      let witness = ctData.witnesses[i];
      if (witness['witnessType'] !== 'source') {
        ctData.witnesses[i]['tokens'] = this.applyNormalizationsToWitnessTokens(ctData.witnesses[i].tokens, normalizerRegister, normalizationsToApply);
      }
    }
    return ctData;
  }

  static applyNormalizationsToWitnessTokens(tokens: WitnessTokenInterface[], normalizerRegister: NormalizerRegister, normalizationsToApply: string[]) {
    let normalizationsSourcesToOverwrite = [NormalizationSource.AUTOMATIC_COLLATION, NormalizationSource.COLLATION_EDITOR_AUTOMATIC];
    return tokens.map((token) => {
      if (token['tokenType'] === TranscriptionTokenType.WORD) {
        if (normalizationsToApply.length !== 0) {
          // overwrite normalizations with newly calculated ones
          if (token['normalizationSource'] === undefined ||  // no normalization in token
            (token['normalizedText'] === '' && token['normalizationSource'] === '') || // no normalization in token, 2nd possibility
            normalizationsSourcesToOverwrite.indexOf(token['normalizationSource']) !== -1) { // normalization in token is in normalizationSourcesToOverwrite
            let normalizedText = normalizerRegister.applyNormalizerList(normalizationsToApply, token['text']);
            if (normalizedText === token['text']) {
              //no changes
              return token;
            }
            let newToken: WitnessTokenInterface = deepCopy(token);
            newToken.normalizedText = normalizedText;
            newToken.normalizationSource = NormalizationSource.COLLATION_EDITOR_AUTOMATIC;
            return newToken;
          }
          // normalization in token no in normalizationSourcesToOverwrite: no changes
          return token;
        } else {
          // no normalizations to apply
          // => remove automatic normalizations
          let newToken: WitnessTokenInterface = deepCopy(token);
          if (token.normalizedText !== undefined && normalizationsSourcesToOverwrite.indexOf(token.normalizationSource ?? '') !== -1) {
            // => remove automatic normalizations if normalization source in token is in normalizationSourcesToOverwrite
            newToken.normalizedText = undefined;
            newToken.normalizationSource = undefined;
          }
          return newToken;
        }
      } else {
        // non word token, no changes
        return token;
      }
    });
  }

  /**
   * Returns an array with the non-token item indices for each witness in ctData
   */
  static calculateAggregatedNonTokenItemIndexes(ctData: CtDataInterface): NonTokenItemIndex[][] {
    let indexes: NonTokenItemIndex[][] = [];
    for (let witnessIndex = 0; witnessIndex < ctData.witnesses.length; witnessIndex++) {
      let tokenRefs = ctData.collationMatrix[witnessIndex];
      let witness = ctData.witnesses[witnessIndex];
      indexes[witnessIndex] = this.aggregateNonTokenItemIndexes(witness, tokenRefs);
    }
    return indexes;
  }

  static aggregateNonTokenItemIndexes(witnessData: WitnessInterface, tokenRefArray: number[]): NonTokenItemIndex[] {
    if (witnessData.witnessType !== WitnessType.FULL_TX) {
      return [];
    }
    let rawNonTokenItemIndexes = witnessData.nonTokenItemIndexes ?? [];
    let numTokens = witnessData.tokens === undefined ? 0 : witnessData.tokens.length;

    let resultingArray: NonTokenItemIndex[] = [];

    // aggregate post
    let aggregatedPost: number[] = [];
    for (let i = numTokens - 1; i >= 0; i--) {
      const tokenPost: number[] = rawNonTokenItemIndexes[i]?.post ?? [];
      aggregatedPost.push(...tokenPost);
      let tokenIndexRef = tokenRefArray.indexOf(i);
      if (tokenIndexRef !== -1) {
        // token is in the collation table!
        resultingArray[i] = {post: aggregatedPost, pre: []};
        aggregatedPost = [];
      }
    }

    // aggregate pre
    let aggregatedPre: number[] = [];
    for (let i = 0; i < numTokens; i++) {
      const tokenPre: number[] = rawNonTokenItemIndexes[i]?.pre ?? [];
      aggregatedPre.push(...tokenPre);
      let tokenIndexRef = tokenRefArray.indexOf(i);
      if (tokenIndexRef !== -1) {
        // token is in the collation table!
        resultingArray[i].pre = aggregatedPre;
        aggregatedPre = [];
      }
    }
    return resultingArray;
  }

  static getCtIndexForWitnessTokenIndex(ctData: CtDataInterface, witnessIndex: number, witnessTokenIndex: number): number {
    return ctData.collationMatrix[witnessIndex].indexOf(witnessTokenIndex);
  }

  static getCtIndexForEditionWitnessTokenIndex(ctData: CtDataInterface, editionTokenIndex: number) {
    if (ctData.type !== 'edition') {
      return -1;
    }
    return this.getCtIndexForWitnessTokenIndex(ctData, ctData['editionWitnessIndex'], editionTokenIndex);
  }

}


function getRawCollationMatrixFromMatrixHelper(m: Matrix<number>): number[][] {
  let rawMatrix = [];

  for (let row = 0; row < m.nRows; row++) {
    let theRow = [];
    for (let col = 0; col < m.nCols; col++) {
      theRow.push(m.getValue(row, col));
    }
    rawMatrix.push(theRow);
  }

  return rawMatrix;
}

function emptyEditionWitnessToken(): WitnessTokenInterface {
  return {
    tokenClass: WitnessType.EDITION,
    tokenType: WitnessTokenType.EMPTY,
    text: '',
    fmtText: []
  };
}

function fmtTextChangePlainText(fmtText: FmtText, newPlainText: string): FmtText {
  if (fmtText.length === 0) {
    return fromString(newPlainText);
  }
  const textTokens = fmtText.filter((token) => token.type === FmtTextTokenType.TOKEN_TYPE_TEXT);
  if (textTokens.length === 0) {
    return fmtText;
  }
  const textToken = deepCopy(textTokens[0]);
  textToken.text = newPlainText;
  return [textToken];
}


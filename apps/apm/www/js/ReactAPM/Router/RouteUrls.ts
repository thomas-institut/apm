import {Tid} from "@/Tid/Tid";
import {TimeString} from "@/toolbox/TimeString";

let baseUrl = '';
let betaPathInfix = 'beta';

export class RouteUrls {

  static setBaseUrl(url: string) {
    baseUrl = url;
    if (baseUrl === '') {
      betaPathInfix = '/' + betaPathInfix;
    }
  }

  static home() {
    return baseUrl;
  }
  static homeWithTrailingSlash() {
    return baseUrl + '/';
  }

  static dashboard() {
    return baseUrl + '/dashboard';
  }

  static help() {
    return baseUrl + '/help';
  }

  static docs() {
    return baseUrl + '/documents';
  }

  static search() {
    return baseUrl + '/search';
  }

  static tags() {
    return baseUrl + '/tags';
  }

  static works() {
    return baseUrl + '/works';
  }

  static people() {
    return baseUrl + '/people';
  }

  static login() {
    return baseUrl + '/login';
  }

  static logout() {
    return baseUrl + '/logout';
  }

  static patternPerson() {
    return baseUrl + betaPathInfix + '/person/:id';
  }

  static person(id: number|string) {
    return baseUrl + betaPathInfix + '/person/' + id;
  }

  static patternCollationTable() {
     return baseUrl + betaPathInfix + '/collationTable/:id';
  }

  static collationTable(id: number) {
    return baseUrl + betaPathInfix + '/collationTable/' + id;
  }

  static patternSingleChunkEdition() {
    return baseUrl + betaPathInfix + '/edition/:id/:version?';
  }

  static singleChunkEdition(id: number|string, versionTimeString?: string) {
    if (versionTimeString !== undefined) {
      return baseUrl + betaPathInfix + '/edition/' + id + '/' + TimeString.compactEncode(versionTimeString);
    }
    return baseUrl + betaPathInfix + '/edition/' + id;
  }

  static patternMultiChunkEdition() {
    return baseUrl + '/multiChunkEdition/:id/:version?';
  }

  static multiChunkEdition(id: number | 'new', versionTimeString?: string) {
    if (versionTimeString !== undefined) {
      return baseUrl + '/multiChunkEdition/' + id + '/' + TimeString.compactEncode(versionTimeString);
    }
    return baseUrl + '/multiChunkEdition/' + id;
  }


  static patternWork() {
    return baseUrl + '/work/:workId';
  }

  static work(id: number|string) {
    return baseUrl + '/work/' + id;
  }

  static patternAdminEntity() {
    return baseUrl + '/entity/:id/admin';
  }

  static adminEntity(id: number|string) {
    return baseUrl + '/entity/' + id + '/admin';
  }

  static patternDocDefinePages() {
    return baseUrl + '/doc/:id/definePages';
  }

  static docDefinePages(id: number|string) {
    return baseUrl + '/doc/' + id + '/definePages';
  }

  static patternDocumentBeta() {
    return baseUrl + betaPathInfix +  '/doc/:id/*';
  }

  static documentBeta(id: number|string) {
    return baseUrl +  betaPathInfix + '/doc/' + id;
  }

  static document(id: number|string) {
    return baseUrl +  '/doc/' + id;
  }

  static docPage(id: number|string, page: number) {
    return baseUrl + '/doc/' + id + '/page/' + page + '/view';
  }

  static patternChunk() {
    return baseUrl + betaPathInfix +  '/work/:workId/chunk/:chunkId';
  }

  static chunk(workId: number|string, chunkId: number) {
    if(typeof workId === 'number') {
      workId = Tid.toCanonicalString(workId);
    }
    return baseUrl + betaPathInfix +'/work/' + workId + '/chunk/' + chunkId;
  }


}
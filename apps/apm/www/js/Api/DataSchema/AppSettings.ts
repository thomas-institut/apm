
export interface AppSettings {
  info: string;
  baseUrl: string;
  devMode: boolean;
  showLanguageSelector: boolean;
  copyrightNotice: string;
  appName: string;
  appVersion: string;
  versionDate: string;
  versionExtra: string;
  cacheDataId: string;
  urls: {
    apmWiki: string;
    bilderberg: string;
    uniKoeln: string;
    localImageRepository: string;
    fontCss: string;
    thomasInstitut: string;
    averroesProjectWebsite: string;
  };
}
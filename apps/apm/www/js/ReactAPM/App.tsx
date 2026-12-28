import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {WebStorageKeyCache} from "@/toolbox/KeyCache/WebStorageKeyCache";
import {ApmApiClient} from "@/Api/ApmApiClient";
import {setBaseUrl} from "@/pages/common/SiteUrlGen";
import {DataId_EC_ViewOptions} from "@/constants/WebStorageDataId";
import {setSiteLanguage} from "@/pages/common/SiteLang";
import {ApmFormats} from "@/pages/common/ApmFormats";
import {BrowserRouter, Navigate, Route, Routes, useLocation, useMatch, useNavigate} from "react-router";
import Login from "@/ReactAPM/Login";
import {Context, createContext, lazy, StrictMode, useContext, useEffect, useRef, useState} from "react";
import NormalPageContainer from "@/ReactAPM/NormalPageContainer";
import TopBar from "@/ReactAPM/TopBar";
import {RouteUrls} from './Router/RouteUrls';
import {deleteToken, retrieveToken, storeToken} from "@/ReactAPM/ToolBox/AuthenticationUtilities";
import {trimCharacters} from "@/toolbox/Util";
import NotFound from "@/ReactAPM/NotFound";
import {Tid} from "@/Tid/Tid";
import Help from "@/ReactAPM/Pages/Help";
import {AppSettings} from "@/Api/DataSchema/AppSettings";


// @ts-ignore
const Dashboard = lazy(() => import('@/ReactAPM/Pages/Dashboard/Dashboard.js'));
// @ts-ignore
const Works = lazy(() => import('./Pages/Works/Works.js'));
// @ts-ignore
const People = lazy(() => import('./Pages/People/People.js'));
// @ts-ignore
const Search = lazy(() => import('./Pages/Search/Search.js'));
// @ts-ignore
const Docs = lazy(() => import('@/ReactAPM/Pages/Docs/Docs.js'));
// @ts-ignore
const MultiChunkEdition = lazy(() => import('./Pages/MceComposer/MceComposer.js'));
// @ts-ignore
const Work = lazy(() => import('./Pages/Work/Work.js'));
// @ts-ignore
const Chunk = lazy(() => import('./Pages/Chunk/Chunk.js'));
// @ts-ignore
const Person = lazy(() => import('./Pages/Person/Person.js'));
// @ts-ignore
const EditionComposer = lazy(() => import('./Pages/EditionComposer/EditionComposer.js'));
// @ts-ignore
const Document = lazy(() => import('./Pages/Document/Document.js'));
// @ts-ignore
const DocDefinePages = lazy(() => import('./Pages/Document/DefinePages.js'));
// @ts-ignore
const AdminEntity = lazy(() => import('./Pages/AdminEntity/AdminEntity.js'));
// @ts-ignore
const Tags = lazy(() => import('./Pages/Tags/Tags.js'));

const AppSettingsUrl: string = "app-settings";
const ReactAppBaseUrlSuffix = '';
const ApmTokenKey = 'apm-token';
const ApmTokenCookie = 'rme2';
const DefaultSiteLanguage = 'en';
const ProductionSubDirs = ['apm'];

export interface AppContextProps {
  devMode: boolean;
  userId: number;
  userName: string;
  userIsAdmin: boolean;
  userCanManageUsers: boolean;
  baseUrl: string;
  apiBaseUrl: string;
  reactAppBaseUrl: string,
  localCache: WebStorageKeyCache;
  apiClient: ApmApiClient;
  versionTag: string;
  urls: AppUrls;
}

export interface AppUrls {
  apmWiki: string;
  bilderberg: string;
  uniKoeln: string;
  localImageRepository: string;
  fontCss: string;
  thomasInstitut: string;
  averroesProjectWebsite: string;
}

const DefaultAppContext: AppContextProps = {
  devMode: false,
  userId: -1,
  userName: 'Guest',
  userIsAdmin: false,
  userCanManageUsers: false,
  baseUrl: '',
  apiBaseUrl: '',
  reactAppBaseUrl: ReactAppBaseUrlSuffix,
  localCache: new WebStorageKeyCache('local', ''),
  apiClient: new ApmApiClient('', []),
  versionTag: '',
  urls: { apmWiki: '', bilderberg: '', uniKoeln: '', localImageRepository: '', fontCss: '', thomasInstitut: '', averroesProjectWebsite: ''},
};
export const AppContext: Context<AppContextProps> = createContext(DefaultAppContext);

const StatusStart = 'Start';
const StatusLoadingSettings = 'Loading settings';
const StatusInitializing = 'Initializing app';
const StatusInitializationReady = 'Initialization ready';
const StatusCheckingAuthentication = 'Checking authentication';
const StatusErrorLoadingSettings = 'errorLoadingSettings';
const StatusErrorCheckingAuthentication = 'errorCheckingAuthentication';
const StatusNavigatingToLogin = 'navigatingToLogin';
const StatusReady = 'ready';


function App() {
  return (<StrictMode>
    <BrowserRouter>
      <RealApp/>
    </BrowserRouter>
  </StrictMode>);
}

export default App;

function RealApp() {

  const queryClient = new QueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState(StatusStart);
  const [firstRun, setFirstRun] = useState(true);

  function getApmBasePathName(baseUrl: string): string {
    const url = new URL(baseUrl);
    return url.pathname;
  }

  const appSettingsLoader: () => Promise<AppSettings> = async () => {
    const debug = false;

    const basePathName = trimCharacters(window.location.pathname, ['/']);
    debug && console.log(`Base path name is '${basePathName}'`);
    let subDirs = basePathName.split('/');
    debug && console.log(`Sub directories are`, subDirs);

    if (subDirs.length > 0 && ProductionSubDirs.includes(subDirs[0])) {
      debug && console.log(`It seems that we're running in a production sub directory, namely '${subDirs[0]}'`);
    } else {
      debug && console.log(`Production sub directory not detected, will try from the root of the domain`);
      subDirs = ['', ...subDirs];
      debug && console.log(`New sub directories are`, subDirs);
    }

    const appSettingsPossibleUrls: string[] = [];
    let currentPath = '';
    subDirs.forEach(dir => {
      const newPath = dir === '' ? '' : `${currentPath}/${dir}`;
      appSettingsPossibleUrls.push(newPath + '/' + AppSettingsUrl);
      currentPath = newPath;
    });

    debug && console.log(`Possible app settings paths`, appSettingsPossibleUrls);

    for (let i = 0; i < appSettingsPossibleUrls.length; i++) {
      const appSettingsPath = appSettingsPossibleUrls[i];
      debug && console.log(`Trying app settings path '${appSettingsPath}'`);
      const response = await fetch(appSettingsPath);
      if (response.ok) {
        try {
          const data = await response.json() as AppSettings;
          if (data.devMode) {
            console.log(`Loaded app settings from '${appSettingsPath}'`);
          }
          return data;
        } catch (error) {
          // console.log(`Error parsing JSON from '${appSettingsPath}': ${error}`);
        }
      }
    }
    throw new Error(`Could not find app settings file '${AppSettingsUrl}' in any of the subdirectories of '${basePathName}'`);
  };

  const appContext = useRef<AppContextProps>(DefaultAppContext);
  const initialize = () => {
    if (status !== StatusStart) {
      return;
    }
    setStatus(StatusLoadingSettings);
    appSettingsLoader().then(async (data) => {
      // console.log(`Loaded app settings`, data);
      setStatus(StatusInitializing);
      console.log(`Welcome to APM ${data.appVersion} (${data.versionDate}${data.versionExtra !== '' ? ', ' + data.versionExtra : ''})`);
      if (data.devMode) {
        console.log('Running in development mode');
        console.log(` - cacheDataId = ${data.cacheDataId}`);
        console.log(` - baseUrl = ${data.baseUrl}`);
      }
      const baseUrl: string = data.baseUrl;
      const apiBaseUrl: string = data.baseUrl + '/api';
      const apmBasePathName: string = getApmBasePathName(baseUrl);

      const reactAppBaseUrl: string = (apmBasePathName === '/' ? '' : apmBasePathName) + ReactAppBaseUrlSuffix;

      setBaseUrl(baseUrl, apiBaseUrl);
      const localCache = new WebStorageKeyCache('local', data.cacheDataId);
      const apmDataProxy = new ApmApiClient(data.cacheDataId, [DataId_EC_ViewOptions]);
      setSiteLanguage(DefaultSiteLanguage);
      ApmFormats.setLanguage(DefaultSiteLanguage);

      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      ApmFormats.setTimeZone(timeZone);

      console.log(`Client timezone is '${timeZone}', currently ${ApmFormats.getTimeZoneOffsetStringForDate(new Date(), false, false)}`);
      await apmDataProxy.initialize();
      apmDataProxy.withBearerAuthentication(async () => retrieveToken(localCache, ApmTokenKey, ApmTokenCookie),

        async (token: string, ttl: number) => storeToken(localCache, ApmTokenKey, token, ttl, ApmTokenCookie));
      appContext.current = {
        devMode: data.devMode ?? false,
        userId: -1,
        userName: 'Guest',
        userIsAdmin: false,
        userCanManageUsers: false,
        baseUrl: baseUrl,
        apiBaseUrl: apiBaseUrl,
        reactAppBaseUrl: reactAppBaseUrl,
        localCache: localCache,
        apiClient: apmDataProxy,
        versionTag: `${data.appVersion} (${data.versionDate}${data.versionExtra !== '' ? ', ' + data.versionExtra : ''})`,
        urls: data.urls,
      };
      RouteUrls.setBaseUrl(reactAppBaseUrl);
      setStatus(StatusInitializationReady);
      setFirstRun(false);
    }).catch((error) => {
      console.log(`Error loading app settings: ${error}`);
      setStatus(StatusErrorLoadingSettings);
    });
  };
  const checkAuthentication = async () => {
    // console.log(`Checking authentication, status is ${status} and firstRun is ${firstRun}`);
    const firingStates = [StatusInitializationReady, StatusReady];
    if (!firingStates.includes(status)) {
      return;
    }

    if (status !== StatusReady) {
      // only change the state when initializing... when status is StatusReady this function
      // will run in the background and will either navigate to login or finish silently
      setStatus(StatusCheckingAuthentication);
    }

    try {
      const userData = await appContext.current.apiClient.whoAmI();
      if (userData === null) {
        console.log('User is not authenticated');
        console.log('Navigating to login', RouteUrls.login());
        navigate(RouteUrls.login());
        setStatus(StatusNavigatingToLogin);
      } else {
        appContext.current.userId = userData.id;
        appContext.current.userName = userData.name;
        appContext.current.userIsAdmin = userData.isRoot ?? false;
        appContext.current.userCanManageUsers = userData.manageUsers ?? false;
        if (appContext.current.devMode) {
          console.log(` - User '${appContext.current.userName}' (${appContext.current.userId} = ${Tid.toCanonicalString(appContext.current.userId)})`);
          console.log(` - User is admin: ${appContext.current.userIsAdmin}`);
          console.log(` - User can manage users: ${appContext.current.userCanManageUsers}`);
        }
        setStatus(StatusReady);
      }
    } catch (error) {
      console.log(`Error checking authentication: ${error}`);
      setStatus(StatusErrorCheckingAuthentication);
    }
  };

  useEffect(() => {
    initialize();
  });

  useEffect(() => {
    checkAuthentication().then();
  }, [firstRun, location.pathname, navigate]);

  const handleLogout = () => {
    deleteToken(appContext.current.localCache, ApmTokenKey, ApmTokenCookie);
    navigate(RouteUrls.login());
  };


  const routesWithTopBar = [
    RouteUrls.home(), RouteUrls.dashboard(), RouteUrls.docs(),
    RouteUrls.works(), RouteUrls.people(), RouteUrls.search(), RouteUrls.tags(), RouteUrls.help(),
    RouteUrls.patternAdminEntity(), RouteUrls.patternPerson(), RouteUrls.patternWork(),
    RouteUrls.patternChunk(), RouteUrls.patternDocumentBeta(), RouteUrls.patternDocDefinePages()
  ];

  const routeMatches = routesWithTopBar.map(path => useMatch(path));
  const routeShouldHaveTopBar = routeMatches.some(match => match !== null);

  switch (status) {
    case StatusStart:
    case StatusLoadingSettings:
    case StatusInitializing:
    case StatusInitializationReady:
    case StatusCheckingAuthentication:
      return (<NormalPageContainer>Loading...</NormalPageContainer>);


    case StatusErrorLoadingSettings:
      return (<div className="text-danger">Error loading settings</div>);

    case StatusErrorCheckingAuthentication:
      return (<div className="text-danger">Error checking authentication</div>);

    case StatusReady:
    case StatusNavigatingToLogin:
      return (<AppContext value={appContext.current}>
        <QueryClientProvider client={queryClient}>
          <div style={{
            height: "100%", display: "flex", flexDirection: "column",
          }}>
            {routeShouldHaveTopBar && (<TopBar style={{flexGrow: 0}} onLogout={handleLogout}/>)}
            <Routes>
              <Route id="home" path={RouteUrls.home()} element={<Navigate to={RouteUrls.dashboard()} replace/>}/>
              <Route id="home2" path={RouteUrls.homeWithTrailingSlash()}
                     element={<Navigate to={RouteUrls.dashboard()} replace/>}/>
              <Route id="dashboard" path={RouteUrls.dashboard()} element={<Dashboard/>}/>
              <Route id="docs" path={RouteUrls.docs()} element={<Docs/>}/>
              <Route id="works" path={RouteUrls.works()} element={<Works/>}/>
              <Route id="people" path={RouteUrls.people()} element={<People/>}/>
              <Route id="search" path={RouteUrls.search()} element={<Search/>}/>
              <Route id="tags" path={RouteUrls.tags()} element={<Tags/>}/>
              <Route id="mce" path={RouteUrls.patternMultiChunkEdition()} element={<MultiChunkEdition/>}/>
              <Route id="ec" path={RouteUrls.patternSingleChunkEdition()} element={<EditionComposer/>}/>
              <Route id="ct" path={RouteUrls.patternCollationTable()} element={<EditionComposer/>}/>
              <Route id="chunk" path={RouteUrls.patternChunk()} element={<Chunk/>}/>
              <Route id="work" path={RouteUrls.patternWork()} element={<Work/>}/>
              <Route id="person" path={RouteUrls.patternPerson()} element={<Person/>}/>
              <Route id="doc" path={RouteUrls.patternDocumentBeta()} element={<Document/>}/>
              <Route id="doc-define-pages" path={RouteUrls.patternDocDefinePages()} element={<DocDefinePages/>}/>
              <Route id="admin-entity" path={RouteUrls.patternAdminEntity()} element={<AdminEntity/>}/>
              <Route id="help" path={RouteUrls.help()} element={<Help/>}/>
              <Route id="login" path={RouteUrls.login()} element={<Login/>}/>
              <Route id="logout" path={RouteUrls.logout()} element={<Logout/>}/>
              <Route id="catchall" path="*" element={<NotFound/>}></Route>
            </Routes>
          </div>
          )
        </QueryClientProvider>
      </AppContext>);

  }
}


function Logout() {
  const navigate = useNavigate();
  const appContext = useContext(AppContext);
  const handleLogout = () => {
    deleteToken(appContext.localCache, ApmTokenKey, ApmTokenCookie);
    navigate(RouteUrls.login());
  };

  useEffect(() => {
    handleLogout();
  }, []);
  return (<div>Logging out...</div>);
}
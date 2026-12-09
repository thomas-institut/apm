import NormalPageContainer from "@/ReactAPM/NormalPageContainer";
import {AppContext} from "@/ReactAPM/App";
import {useContext} from "react";


export default function Help() {
  const appContext = useContext(AppContext);
  document.title = 'About/Help';

  return (
    <NormalPageContainer>
      <h1>About</h1>

      <p>This is APM version <b>{appContext.versionTag}</b></p>

      <p>
        APM is open source software developed at the <a href={'https://thomasinstitut.uni-koeln.de/'}
                                                        title={'Thomas-Institut'}>Thomas-Institut</a> of the <a
        href={'https://uni-koeln.de'} title={"Uni Köln"}>University of Cologne</a>.
        It is the main tool for the creation of transcriptions and critical editions in the <a
        href="https://averroes.uni-koeln.de" title={'Averroes Project'}>Averroes Project</a>.
      </p><p>
      Code and further technical information can be found in the project's <a
      href="https://github.com/thomas-institut/apm/" title={"APM's Github Page"}>GitHub page</a>.
    </p>

      <h4 style={{marginTop: '1em'}}>How to get help</h4>
      <ul>
        <li>User guides can be found in the APM's wiki: <a
          href={'https://averroes.uni-koeln.de/apm/wiki'}>https://averroes.uni-koeln.de/apm/wiki</a></li>
        <li>If your question or concern is not addressed in the Wiki, or if you found a problem you want to report,
          please create an issue on Github: <a
            href={'https://github.com/thomas-institut/apm/issues'}>https://github.com/thomas-institut/apm/issues</a>
        </li>
      </ul>

      <h4 style={{marginTop: '2em'}}>Data Privacy and Protection</h4>

      <p>APM aims to protect your privacy and ensure the security of your data. We take appropriate measures to protect
        your data from unauthorized access, use, or disclosure. The research data you generate in APM will never
      be published outside of the system without your consent or without acknowledgement.</p>

      <p>APM uses cookies for user authentication, and caches data using the browser's local storage. You can delete
        all that data at any time in your browser. Please bear in mind that if you disable those features APM will not
        work properly.</p>

      <p>For debugging and software maintenance purposes the APM server maintains a log of all operations that involve
        communication between your browser and the server. Every entry includes IP address, url visited and time,
        but does not include any personal information. Only log in attempts capture the user id involved. Due to the
        nature of this project, this data is kept available to developers only for up to one year. It is possible to
        remove log entries at any time on request.</p>

      <p>As long as you continue to be a user of APM, APM will store your name and the email address you provided when
        your account was created. You can change either one at any time. User accounts cannot be deleted if they have
        saved any research data on the site; they can only be deactivated to prevent further use. If your account is
        deactivated, your email address will be removed from the server.</p>

      <p>Bear in mind that it is possible for you to add personal data in your profile, for example your date and place
        of birth, as well as identifiers in other research platforms. This data is not automatically removed when your
        account is deactivated, but can be removed on request. You can remove it at any time yourself.</p>

      <p>APM is hosted at the University of Cologne, the
        university's general provisions for data privacy and protection apply as well: <a
          href={'https://uni-koeln.de/en/privacy-protection-statement'}>
          University of Cologne's Privacy Protection Statement</a></p>

      <h4 style={{marginTop: '1em'}}>Impressum</h4>

      The Averroes Edition Project is responsible for this service. Refer to the <a
      href="https://averroes.uni-koeln.de/impressum"
      title={'Averroes Project'}>Averroes Edition Project's impressum</a> for more information.


    </NormalPageContainer>
  );
}
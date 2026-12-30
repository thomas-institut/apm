import {ApmFormats} from "@/pages/common/ApmFormats";
import {WitnessUpdateStatus} from "@/ReactAPM/Pages/EditionComposer/EditionComposer";
import {Button, Spinner} from "react-bootstrap";


export interface WitnessUpdateInfoProps {
  className?: string;
  witnessUpdates: WitnessUpdateStatus[] | null;
  checkingWitnessUpdates: boolean;
  lastCheckForWitnessUpdates: number | null;
  onRequestWitnessUpdates?: () => void;
}


export default function WitnessUpdateInfo({
                                            className,
                                            checkingWitnessUpdates,
                                            lastCheckForWitnessUpdates,
                                            witnessUpdates,
                                            onRequestWitnessUpdates
                                          }: WitnessUpdateInfoProps) {

  const CheckNowButton = () => {
    return <Button variant={'outline-secondary'} size={'sm'} onClick={onRequestWitnessUpdates}>Check now</Button>
  }

  const Checking = () => {
    return <Button variant={'outline-secondary'} disabled={checkingWitnessUpdates} size={'sm'} onClick={onRequestWitnessUpdates}>Checking <Spinner size={'sm'}/></Button>
  }

  if (lastCheckForWitnessUpdates === null) {
    return <div className={className + ' no-data'}>
      Last check for updates: Never. {checkingWitnessUpdates ? <Checking/> : <CheckNowButton/>}
    </div>
  }

  const classes = [];
  if (className !== '') {
    classes.push(className);
  }
  const allUpToDate = witnessUpdates?.every(w => w.isUpToDate) ?? false;
  if (allUpToDate) {
    classes.push('all-up-to-date')
  } else {
    classes.push('not-all-up-to-date')
  }
  return <div className={classes.join(' ')}>
    {allUpToDate && 'All witnesses up to date.'} Last check for
    updates: {ApmFormats.time(lastCheckForWitnessUpdates / 1000)} {checkingWitnessUpdates ? <Checking/> :
    <CheckNowButton/>}
  </div>

}
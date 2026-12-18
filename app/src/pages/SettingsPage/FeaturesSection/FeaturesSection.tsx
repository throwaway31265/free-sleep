import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined';
import { Box, CircularProgress, Switch } from '@mui/material';
import Section from '../Section.tsx';
import SettingToggle from '../SettingToggle.tsx';
import { Services, useServices, postServices } from '@api/services.ts';
import { useAppStore } from '@state/appStore.tsx';
import { DeepPartial } from 'ts-essentials';

export default function FeaturesSection() {
  const { data: services, refetch, isLoading } = useServices();
  const setIsUpdating = useAppStore(state => state.setIsUpdating);
  const isUpdating = useAppStore(state => state.isUpdating);

  const updateServices = (services: DeepPartial<Services>) => {
    setIsUpdating(true);

    postServices(services)
      .then(() => refetch())
      .catch(error => {
        console.error(error);
      })
      .finally(() => setIsUpdating(false));
  };

  if (isLoading || !services) return <CircularProgress />;

  return (
    <Section title="Features" icon={ <ExtensionOutlinedIcon/> }>
      <Box sx={ { display: 'flex', flexDirection: 'column', gap: 2.5 } }>
        <SettingToggle
          control={
            <Switch
              disabled={ isUpdating || services?.biometrics.jobs.installation.status !== 'healthy' }
              checked={ services.biometrics.enabled }
              onChange={ (event) => updateServices({ biometrics: { enabled: event.target.checked } }) }
            />
          }
          label="Biometrics"
        >
          Calculate biometrics for the pod.
          Requires you to run this command on your pod. Once installation completes successfully, you can toggle this on/off.
          <Box
            component="code"
            sx={ { display: 'block', p: 1.5, mt: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, fontSize: 11 } }
          >
            sh /home/dac/free-sleep/scripts/enable_biometrics.sh
          </Box>
        </SettingToggle>
      </Box>
    </Section>
  );
}

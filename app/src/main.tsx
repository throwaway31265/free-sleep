import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import { CssBaseline } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { theme } from './theme';

import ControlTempPage from './pages/ControlTempPage/ControlTempPage';
import SettingsPage from './pages/SettingsPage/SettingsPage';
import Layout from './components/Layout';
import { AppStoreProvider } from '@state/appStore.tsx';
import SchedulePage from './pages/SchedulePage/SchedulePage.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { GlobalStyles } from '@mui/material';
import SleepPage from './pages/DataPage/SleepPage/SleepPage.tsx';
import DataPage from './pages/DataPage/DataPage.tsx';
import VitalsPage from './pages/DataPage/VitalsPage/VitalsPage.tsx';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterMoment } from '@mui/x-date-pickers/AdapterMoment';
import LogsPage from './pages/DataPage/LogsPage/LogsPage.tsx';
import StatusPage from './pages/StatusPage/StatusPage.tsx';
import BaseControlPage from './pages/BaseControlPage/BaseControlPage.tsx';
import {
  TEMPERATURE_ROUTE,
  ELEVATION_ROUTE,
  SCHEDULES_ROUTE,
  DATA_ROUTE,
  STATUS_ROUTE,
  SETTINGS_ROUTE,
} from './components/pages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 3,
    },
  },
});

const App = () => {
  return (

    <QueryClientProvider client={ queryClient }>
      <ThemeProvider theme={ theme }>
        <LocalizationProvider dateAdapter={ AdapterMoment }>

          <AppStoreProvider>
            <CssBaseline/>
            <GlobalStyles
              styles={ {
                'html, body': {
                  overscrollBehavior: 'none', // Prevent rubber-banding
                },
              } }
            />
            <BrowserRouter basename="/">
              <Routes>
                <Route path="/" element={ <Layout/> }>
                  <Route index element={ <ControlTempPage/> }/>
                  <Route path={ TEMPERATURE_ROUTE } element={ <ControlTempPage/> }/>
                  <Route path="left" element={ <ControlTempPage/> }/>
                  <Route path="right" element={ <ControlTempPage/> }/>
                  <Route path={ STATUS_ROUTE } element={ <StatusPage /> } />
                  <Route path={ ELEVATION_ROUTE } element={ <BaseControlPage /> } />

                  <Route path={ DATA_ROUTE } element={ <DataPage /> }>
                    <Route path="sleep" element={ <SleepPage/> }/>
                    <Route path="logs" element={ <LogsPage/> }/>
                    <Route path="vitals" element={ <VitalsPage/> }/>
                  </Route>

                  <Route path={ SETTINGS_ROUTE } element={ <SettingsPage/> }/>
                  <Route path={ SCHEDULES_ROUTE } element={ <SchedulePage/> }/>
                </Route>
              </Routes>
            </BrowserRouter>
          </AppStoreProvider>
        </LocalizationProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};


async function enableMocking() {
  if (import.meta.env.VITE_ENV !== 'demo') {
    return;
  }
  // eslint-disable-next-line no-console
  console.info('Enabling MSW worker!');

  const { worker } = await import('./mocks/browser');

  // `worker.start()` returns a Promise that resolves
  // once the Service Worker is up and ready to intercept requests.
  return worker.start();
}

enableMocking().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary componentName='App'>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
});

import { ReactElement } from 'react';
import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined';
import ThermostatOutlinedIcon from '@mui/icons-material/ThermostatOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import GraphicEqOutlinedIcon from '@mui/icons-material/GraphicEqOutlined';
import BedOutlinedIcon from '@mui/icons-material/BedOutlined';

type Page = { title: string; route: string; icon: ReactElement };

// Pages listed here appear in navigation; Navbar hides `ELEVATION_ROUTE` unless a base is detected.
export const TEMPERATURE_ROUTE = '/temperature';
export const ELEVATION_ROUTE = '/base-control';
export const SCHEDULES_ROUTE = '/schedules';
export const DATA_ROUTE = '/data';
export const STATUS_ROUTE = '/status';
export const SETTINGS_ROUTE = '/settings';

export const PAGES: Page[] = [
  { title: 'Temperature', route: TEMPERATURE_ROUTE, icon: <ThermostatOutlinedIcon/> },
  { title: 'Elevation', route: ELEVATION_ROUTE, icon: <BedOutlinedIcon/> },
  { title: 'Schedules', route: SCHEDULES_ROUTE, icon: <ScheduleOutlinedIcon/> },
  { title: 'Data', route: DATA_ROUTE, icon: <BarChartOutlinedIcon/> },
  { title: 'Status', route: STATUS_ROUTE, icon: <GraphicEqOutlinedIcon/> },
  { title: 'Settings', route: SETTINGS_ROUTE, icon: <SettingsOutlinedIcon/> },
];

export const getPageForPath = (pathname: string) => {
  if (['/', '/left', '/right'].includes(pathname)) return PAGES[0];
  return PAGES.find(page => pathname === page.route || pathname.startsWith(`${page.route}/`)) ?? PAGES[0];
};

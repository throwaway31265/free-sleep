import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import axiosInstance from './api';

// WARNING! - Any changes to these schemas MUST stay in sync with the server
import { BaseStatusSchema } from '../../../server/src/routes/baseControl/baseControlSchema.ts';
import type {
  BasePosition,
  BasePreset,
  BaseStatus,
} from '../../../server/src/routes/baseControl/baseControlSchema.ts';
export type { BasePosition, BasePreset, BaseStatus };
export { BASE_PRESETS } from '../../../server/src/8sleep/presets.ts';

// API functions
const getBaseStatus = async (): Promise<BaseStatus> => {
  const response = await axiosInstance.get('/base-control');
  return BaseStatusSchema.parse(response.data);
};

// Command responses are not read by the UI; failures surface as thrown axios errors.
const setBasePosition = async (position: BasePosition) => {
  const response = await axiosInstance.post<unknown>('/base-control', position);
  return response.data;
};

const setBasePreset = async (preset: BasePreset) => {
  const response = await axiosInstance.post<unknown>('/base-control/preset', { preset });
  return response.data;
};

const stopBase = async () => {
  const response = await axiosInstance.post<unknown>('/base-control/stop');
  return response.data;
};

// Polls for position only while the Elevation page is open; otherwise fetches once.
export const useBaseStatus = () => {
  const { pathname } = useLocation();
  const isOnElevationRoute = pathname === '/base-control';

  return useQuery({
    queryKey: ['baseStatus'],
    queryFn: getBaseStatus,
    refetchInterval: isOnElevationRoute ? 2000 : false,
    select: (data) => ({
      // Omit lastUpdate so polling does not re-render the page on every tick
      head: data.head,
      feet: data.feet,
      isMoving: data.isMoving,
      isConfigured: data.isConfigured,
    }),
  });
};

export const useSetBasePosition = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: setBasePosition,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['baseStatus'] }),
  });
};

export const useSetBasePreset = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: setBasePreset,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['baseStatus'] }),
  });
};

export const useStopBase = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: stopBase,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['baseStatus'] }),
  });
};

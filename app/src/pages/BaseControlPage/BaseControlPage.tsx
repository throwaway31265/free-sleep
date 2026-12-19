import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import {
  BASE_PRESETS,
  BasePosition,
  BasePreset,
  useBaseStatus,
  useSetBasePosition,
  useSetBasePreset,
  useStopBase,
} from '@api/baseControl.ts';
import PageContainer from '../PageContainer.tsx';
import PageHeader from '@components/PageHeader.tsx';
import BedVisualization from './BedVisualization.tsx';
import AngleControl from './AngleControl.tsx';

const HEAD_LIMIT = 60;
const FEET_LIMIT = 45;
const FEED_RATE = 50;
const DEBOUNCE_MS = 1_000;
// Keep "moving" showing briefly after a command, so the base has time to start reporting motion.
const MIN_OPTIMISTIC_MS = 2000;

const PRESET_NAMES = Object.keys(BASE_PRESETS) as BasePreset[];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function BaseControlPage() {
  const [position, setPosition] = useState<BasePosition>({ head: 0, feet: 0, feedRate: FEED_RATE });
  const [isOptimisticallyMoving, setIsOptimisticallyMoving] = useState(false);
  const [optimisticStartedAt, setOptimisticStartedAt] = useState<number | null>(null);
  const [movingToPreset, setMovingToPreset] = useState<BasePreset | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: baseStatus } = useBaseStatus();
  const setPositionMutation = useSetBasePosition();
  const setPresetMutation = useSetBasePreset();
  const stopMutation = useStopBase();

  const startOptimistic = () => {
    setIsOptimisticallyMoving(true);
    setOptimisticStartedAt(Date.now());
  };

  const stopOptimistic = () => {
    setIsOptimisticallyMoving(false);
    setOptimisticStartedAt(null);
    setMovingToPreset(null);
  };

  // Always mirror the backend position, which is the source of truth.
  useEffect(() => {
    if (!baseStatus) return;
    setPosition((previous) =>
      previous.head === baseStatus.head && previous.feet === baseStatus.feet
        ? previous
        : { ...previous, head: baseStatus.head, feet: baseStatus.feet },
    );
  }, [baseStatus?.head, baseStatus?.feet]);

  // Clear the optimistic "moving" flag once the backend reports the motors have stopped.
  useEffect(() => {
    if (!baseStatus || baseStatus.isMoving || !isOptimisticallyMoving) return;
    if (optimisticStartedAt && Date.now() - optimisticStartedAt > MIN_OPTIMISTIC_MS) {
      stopOptimistic();
    }
  }, [baseStatus?.isMoving, isOptimisticallyMoving, optimisticStartedAt]);

  // Cancel any pending debounced move when leaving the page.
  useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
  }, []);

  if (!baseStatus) {
    return <PageContainer><PageHeader title="Elevation"/></PageContainer>;
  }

  if (baseStatus.isConfigured === false) {
    return (
      <PageContainer>
        <PageHeader title="Elevation"/>
        <Alert severity="info">
          Elevation is unavailable on this device. It is hidden from navigation because no elevation-capable base was detected.
        </Alert>
      </PageContainer>
    );
  }

  const isActuallyMoving = isOptimisticallyMoving || baseStatus.isMoving;
  const isMutating = setPositionMutation.isPending || setPresetMutation.isPending || stopMutation.isPending;
  const activePreset = PRESET_NAMES.find(
    (name) => BASE_PRESETS[name].head === position.head && BASE_PRESETS[name].feet === position.feet,
  );

  // Runs a backend command, surfacing any failure in the page instead of an unhandled rejection.
  const runCommand = async (command: () => Promise<unknown>) => {
    setCommandError(null);
    try {
      await command();
    } catch {
      stopOptimistic();
      setCommandError('The base did not accept the command. Check the connection and try again.');
    }
  };

  const sendPosition = (next: BasePosition) => {
    startOptimistic();
    void runCommand(() => setPositionMutation.mutateAsync({ ...next, feedRate: FEED_RATE }));
  };

  // Steps are debounced so holding +/- sends a single move once the user pauses.
  const updatePosition = (next: BasePosition) => {
    setPosition(next);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => sendPosition(next), DEBOUNCE_MS);
  };

  const handleStop = () => {
    stopOptimistic();
    void runCommand(() => stopMutation.mutateAsync());
  };

  const handlePresetClick = (preset: BasePreset) => {
    // Tapping the preset that is currently moving acts as a stop button.
    if (movingToPreset === preset && isActuallyMoving) {
      handleStop();
      return;
    }
    startOptimistic();
    setMovingToPreset(preset);
    void runCommand(() => setPresetMutation.mutateAsync(preset));
  };

  return (
    <PageContainer sx={ { maxWidth: 560 } }>
      <PageHeader title="Elevation"/>

      <BedVisualization headPosition={ position.head } feetPosition={ position.feet }/>

      <Box sx={ { display: 'flex', justifyContent: 'center', gap: { xs: 3, sm: 5 } } }>
        <AngleControl
          label="Head"
          value={ position.head }
          max={ HEAD_LIMIT }
          onChange={ (head) => updatePosition({ ...position, head }) }
        />
        <AngleControl
          label="Feet"
          value={ position.feet }
          max={ FEET_LIMIT }
          onChange={ (feet) => updatePosition({ ...position, feet }) }
        />
      </Box>

      { isActuallyMoving && !isMutating && (
        <Typography variant="body2" align="center" sx={ { color: 'text.secondary' } }>Base is moving…</Typography>
      ) }
      { commandError && <Alert severity="error">{ commandError }</Alert> }

      <Box sx={ { display: 'flex', flexDirection: 'column', gap: 1.5 } }>
        { PRESET_NAMES.map((preset) => {
          const isStopButton = movingToPreset === preset && isActuallyMoving;
          const isActive = activePreset === preset;
          const isDisabled = !isStopButton && (isActuallyMoving || isMutating);
          const { head, feet } = BASE_PRESETS[preset];

          return (
            <Button
              key={ preset }
              variant="outlined"
              fullWidth
              onClick={ () => handlePresetClick(preset) }
              disabled={ isDisabled }
              aria-pressed={ isActive }
              sx={ {
                justifyContent: 'space-between', py: 1.5, px: 2.5,
                color: isStopButton ? 'error.main' : isActive ? 'text.primary' : 'text.secondary',
                bgcolor: isActive ? 'action.selected' : 'transparent',
                borderColor: isStopButton ? 'error.main' : 'divider',
              } }
            >
              <Box sx={ { display: 'flex', alignItems: 'center', gap: 1.5 } }>
                <img
                  src={ `/icons/preset-${preset}-active.svg` }
                  alt=""
                  width={ 24 }
                  height={ 24 }
                  style={ { opacity: isActive || isStopButton ? 1 : 0.5 } }
                />
                <span>{ isStopButton ? 'Stop' : capitalize(preset) }</span>
              </Box>
              <Typography variant="body2" sx={ { color: 'inherit', fontVariantNumeric: 'tabular-nums' } }>
                { isStopButton ? 'Moving…' : `${head}° • ${feet}°` }
              </Typography>
            </Button>
          );
        }) }
      </Box>

      { isActuallyMoving && !movingToPreset && (
        <Box
          sx={ {
            position: 'fixed', left: '50%', transform: 'translateX(-50%)', zIndex: 1200,
            bottom: { xs: 'calc(88px + env(safe-area-inset-bottom))', md: 40 },
          } }
        >
          <Button
            variant="contained"
            color="error"
            size="large"
            onClick={ handleStop }
            disabled={ stopMutation.isPending }
            sx={ { borderRadius: 3, px: 4, boxShadow: 3 } }
          >
            { stopMutation.isPending ? 'Stopping…' : 'Stop movement' }
          </Button>
        </Box>
      ) }
    </PageContainer>
  );
}

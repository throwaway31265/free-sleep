import { Box, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';

type AngleControlProps = {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
};

// One +/- stepper for a single angle (head or feet), clamped to 0..max.
export default function AngleControl({ label, value, max, onChange }: AngleControlProps) {
  const lowerLabel = label.toLowerCase();

  return (
    <Box sx={ { textAlign: 'center', minWidth: 120 } }>
      <Typography variant="overline" sx={ { color: 'text.secondary' } }>{ label }</Typography>
      <Box sx={ { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5, mt: 1 } }>
        <IconButton
          aria-label={ `Decrease ${lowerLabel} angle` }
          onClick={ () => onChange(Math.max(0, value - 1)) }
          disabled={ value <= 0 }
        >
          <RemoveIcon/>
        </IconButton>
        <Typography variant="h2" sx={ { minWidth: 64, fontVariantNumeric: 'tabular-nums' } }>{ value }°</Typography>
        <IconButton
          aria-label={ `Increase ${lowerLabel} angle` }
          onClick={ () => onChange(Math.min(max, value + 1)) }
          disabled={ value >= max }
        >
          <AddIcon/>
        </IconButton>
      </Box>
    </Box>
  );
}

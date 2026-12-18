import { Box } from '@mui/material';
import { useEffect } from 'react';

const MAX_HEAD_IMAGE = 45;
const MAX_FEET_IMAGE = 20;
const MAX_FEET_ANGLE = 30; // Feet angles are shown on a 0-20 image scale

type BedVisualizationProps = {
  headPosition: number; // degrees, 0-45
  feetPosition: number; // degrees, 0-30
};

// Zero-pads an image index so it matches the asset file names (e.g. 05).
const padIndex = (index: number) => index.toString().padStart(2, '0');

const headImageFor = (headPosition: number) => {
  const clamped = Math.round(Math.max(0, Math.min(MAX_HEAD_IMAGE, headPosition)));
  return `/assets/bed/base-head_${padIndex(clamped)}_Normal.png`;
};

const feetImageFor = (feetPosition: number) => {
  const scaled = (feetPosition / MAX_FEET_ANGLE) * MAX_FEET_IMAGE;
  const clamped = Math.round(Math.max(0, Math.min(MAX_FEET_IMAGE, scaled)));
  return `/assets/bed/base-legs_${padIndex(clamped)}_Normal.png`;
};

// Warms the browser cache so position changes swap images without a flash.
const preloadBedImages = () => {
  for (let headIndex = 0; headIndex <= MAX_HEAD_IMAGE; headIndex++) {
    new Image().src = `/assets/bed/base-head_${padIndex(headIndex)}_Normal.png`;
  }
  for (let feetIndex = 0; feetIndex <= MAX_FEET_IMAGE; feetIndex++) {
    new Image().src = `/assets/bed/base-legs_${padIndex(feetIndex)}_Normal.png`;
  }
};

// Two half-bed images side by side: head section on the left, feet section on the right.
export default function BedVisualization({ headPosition, feetPosition }: BedVisualizationProps) {
  useEffect(() => {
    preloadBedImages();
  }, []);

  const description = `Bed elevation: head ${Math.round(headPosition)} degrees, feet ${Math.round(feetPosition)} degrees`;
  const bedSize = { width: { xs: 320, sm: 360, md: 400 }, height: { xs: 200, sm: 225, md: 250 } };

  return (
    <Box
      role="img"
      aria-label={ description }
      sx={ {
        position: 'relative', width: '100%', height: { xs: 200, sm: 225, md: 250 },
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      } }
    >
      <Box
        sx={ { position: 'relative', maxWidth: '90vw', ...bedSize } }
      >
        <Box
          sx={ {
            position: 'absolute', left: 0, top: 0, width: '50%', height: '100%', zIndex: 2,
            backgroundImage: `url(${headImageFor(headPosition)})`, backgroundSize: 'auto 100%',
            backgroundRepeat: 'no-repeat', backgroundPosition: 'right center',
          } }
        />
        <Box
          sx={ {
            position: 'absolute', right: 0, top: 0, width: '50%', height: '100%', zIndex: 1,
            backgroundImage: `url(${feetImageFor(feetPosition)})`, backgroundSize: 'auto 100%',
            backgroundRepeat: 'no-repeat', backgroundPosition: 'left center',
          } }
        />
      </Box>
    </Box>
  );
}

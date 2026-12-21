import { createContext } from 'react';
import type { HealthFigure } from '../../helpers/adminSettings';

/** Who shows the system status: only with Mio, the pictures have his paws (see `plain.tsx`) */
export const FigureContext = createContext<HealthFigure>('mio');

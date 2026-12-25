import React from 'react';
import { useHealthFigure } from '../../helpers/adminSettings';
import Cat, { type Pose } from './Cat';
import Iobi from './Iobi';

/** The figure of the system status: Mio, or Iobix for those who chose him. Without a figure, the caller shows a symbol */
export default function Figure({ pose }: { pose: Pose }): React.JSX.Element {
    const [figure] = useHealthFigure();
    return figure === 'iobi' ? <Iobi pose={pose} /> : <Cat pose={pose} />;
}

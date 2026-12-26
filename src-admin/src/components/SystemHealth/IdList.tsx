/**
 * The IDs of a finding as a list: for the states without an object also when each was written last and, for one
 * that is kept, where it is named. Shows the first ones, "Show all" the rest.
 */
import React, { useState } from 'react';

import { Box, Button } from '@mui/material';

import { I18n } from '@iobroker/gui-components';

import { usedByText, type Translate } from './messages';
import type { Finding } from './types';

interface Props {
    ids: string[];
    /** The finding the IDs belong to: its `written` and `usedBy` */
    finding: Pick<Finding, 'written' | 'usedBy'>;
    /** How many are shown before "Show all" */
    shown: number;
    t: Translate;
    /** The box around the list */
    sx?: Record<string, unknown>;
}

export default function IdList({ ids, finding, shown, t, sx }: Props): React.JSX.Element {
    const [all, setAll] = useState(false);
    const lang = I18n.getLanguage();
    return (
        <>
            <Box
                component="ul"
                sx={{ m: 0, fontFamily: 'monospace', fontSize: 12, overflowWrap: 'anywhere', ...sx }}
            >
                {(all ? ids : ids.slice(0, shown)).map(id => {
                    const ts = finding.written?.[id];
                    const reason = finding.usedBy?.[id];
                    const note = [
                        ts ? t('last written %s', new Date(ts).toLocaleDateString(lang)) : '',
                        reason ? usedByText(reason, id, t) : '',
                    ]
                        .filter(Boolean)
                        .join(' · ');
                    return (
                        <li key={id}>
                            {id}
                            {note ? (
                                <Box
                                    component="span"
                                    data-id-note
                                    sx={{ fontFamily: 'initial', color: 'text.secondary', ml: 1 }}
                                >
                                    {note}
                                </Box>
                            ) : null}
                        </li>
                    );
                })}
            </Box>
            {ids.length > shown ? (
                <Button
                    size="small"
                    color="inherit"
                    sx={{ textTransform: 'none' }}
                    onClick={() => setAll(!all)}
                >
                    {all ? t('Show less') : `${t('Show all')} (${ids.length})`}
                </Button>
            ) : null}
        </>
    );
}

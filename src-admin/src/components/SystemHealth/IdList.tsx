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
    /** How an ID is shown, e.g. as a link to the object browser; the ID as text if not given */
    renderId?: (id: string) => React.ReactNode;
}

/** When an ID was written last and why it is kept, after the ID */
export function IdNote({
    finding,
    id,
    t,
}: {
    finding: Pick<Finding, 'written' | 'usedBy'>;
    id: string;
    t: Translate;
}): React.JSX.Element | null {
    const ts = finding.written?.[id];
    const reason = finding.usedBy?.[id];
    const note = [
        ts ? t('last written %s', new Date(ts).toLocaleDateString(I18n.getLanguage())) : '',
        reason ? usedByText(reason, id, t) : '',
    ]
        .filter(Boolean)
        .join(' · ');
    return note ? (
        <Box
            component="span"
            data-id-note
            sx={{ fontFamily: 'initial', color: 'text.secondary', ml: 1 }}
        >
            {note}
        </Box>
    ) : null;
}

export default function IdList({ ids, finding, shown, t, sx, renderId }: Props): React.JSX.Element {
    const [all, setAll] = useState(false);
    return (
        <>
            <Box
                component="ul"
                sx={{ m: 0, fontFamily: 'monospace', fontSize: 12, overflowWrap: 'anywhere', ...sx }}
            >
                {(all ? ids : ids.slice(0, shown)).map(id => (
                    <li key={id}>
                        {renderId ? renderId(id) : id}
                        <IdNote
                            finding={finding}
                            id={id}
                            t={t}
                        />
                    </li>
                ))}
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

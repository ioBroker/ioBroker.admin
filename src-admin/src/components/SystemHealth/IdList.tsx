/**
 * The IDs of a finding as a list: for the states without an object also when each was written last and, for one
 * that is kept, where it is named. Shows the first ones, "Show all" the rest.
 */
import React, { useState } from 'react';

import { Box, Button, IconButton } from '@mui/material';
import { OpenInNew } from '@mui/icons-material';

import { I18n } from '@iobroker/gui-components';

import { usedByText, type Translate } from './messages';
import type { Finding, UsageReason } from './types';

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
    /** Opens the place that names an ID; without it, the place is only text */
    onOpenPlace?: (reason: UsageReason) => void;
}

/** When an ID was written last and why it is kept, after the ID */
export function IdNote({
    finding,
    id,
    t,
    onOpenPlace,
}: {
    finding: Pick<Finding, 'written' | 'usedBy'>;
    id: string;
    t: Translate;
    onOpenPlace?: (reason: UsageReason) => void;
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
            {reason?.link && onOpenPlace ? (
                <IconButton
                    size="small"
                    color="primary"
                    title={t('Open')}
                    aria-label={`${t('Open')}: ${usedByText(reason, id, t)}`}
                    sx={{ p: 0.25 }}
                    onClick={() => onOpenPlace(reason)}
                >
                    <OpenInNew sx={{ fontSize: 14 }} />
                </IconButton>
            ) : null}
        </Box>
    ) : null;
}

export default function IdList({ ids, finding, shown, t, sx, renderId, onOpenPlace }: Props): React.JSX.Element {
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
                            onOpenPlace={onOpenPlace}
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

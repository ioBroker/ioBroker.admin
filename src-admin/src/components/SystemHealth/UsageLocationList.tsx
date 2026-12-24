import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import { OpenInNew } from '@mui/icons-material';
import { usageLocationLabel, usageLocationsById, type Item, type Translate } from './messages';

interface Props {
    item: Item;
    t: Translate;
    onOpen: (link: string) => void;
}

/** VIS-2 displays the referring widget first, like an alias and its missing target. */
function VisUsageLocationList({ item, t, onOpen }: Props): React.JSX.Element {
    const widgets = new Map<string, { label: string; fullPath: string; link?: string; ids: string[] }>();
    const withoutLocations: string[] = [];
    for (const { id, locations } of usageLocationsById(item)) {
        if (!locations.length) {
            withoutLocations.push(id);
        }
        for (const location of locations) {
            const key = JSON.stringify([location.where, location.link]);
            const widget = widgets.get(key);
            if (widget) {
                widget.ids.push(id);
            } else {
                widgets.set(key, { ...usageLocationLabel(item, location), link: location.link, ids: [id] });
            }
        }
    }

    return (
        <Box
            component="ul"
            sx={{ listStyle: 'none', m: 0, mt: 0.5, pl: 1, overflowWrap: 'anywhere' }}
        >
            {[...widgets.entries()].map(([key, widget]) => (
                <Box
                    component="li"
                    key={key}
                    sx={{ mb: 0.5 }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <Typography
                            variant="body2"
                            component="span"
                            color="text.primary"
                            title={widget.fullPath}
                        >
                            {widget.label || (widget.link ? t('Open') : '')}
                        </Typography>
                        {widget.link ? (
                            <IconButton
                                size="small"
                                color="primary"
                                aria-label={`${t('Open')}: ${widget.fullPath || widget.link}`}
                                title={t('Open')}
                                onClick={() => onOpen(widget.link!)}
                            >
                                <OpenInNew sx={{ fontSize: 16 }} />
                            </IconButton>
                        ) : null}
                    </Box>
                    <Box
                        component="ul"
                        sx={{ listStyle: 'none', m: 0, p: 0 }}
                    >
                        {widget.ids.map(id => (
                            <Typography
                                key={id}
                                component="li"
                                variant="caption"
                                color="text.secondary"
                                sx={{ fontFamily: 'monospace' }}
                            >
                                {id}
                            </Typography>
                        ))}
                    </Box>
                </Box>
            ))}
            {withoutLocations.map(id => (
                <Typography
                    key={id}
                    component="li"
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontFamily: 'monospace' }}
                >
                    {id}
                </Typography>
            ))}
        </Box>
    );
}

/** All missing objects and their exact adapter-reported locations; there is no hidden detail state. */
export default function UsageLocationList({ item, t, onOpen }: Props): React.JSX.Element {
    if (item.source?.startsWith('vis-2.')) {
        return (
            <VisUsageLocationList
                item={item}
                t={t}
                onOpen={onOpen}
            />
        );
    }

    return (
        <Box
            component="ul"
            sx={{ listStyle: 'none', m: 0, mt: 0.5, pl: 1, overflowWrap: 'anywhere' }}
        >
            {usageLocationsById(item).map(({ id, locations }) => (
                <Box
                    component="li"
                    key={id}
                    sx={{ mb: 0.5 }}
                >
                    <Typography
                        variant="caption"
                        component="div"
                        sx={{ fontFamily: 'monospace', fontWeight: 600 }}
                    >
                        {id}
                    </Typography>
                    {locations.length ? (
                        <Box
                            component="ul"
                            sx={{ listStyle: 'none', m: 0, pl: 1 }}
                        >
                            {locations.map(location => {
                                const { label, fullPath } = usageLocationLabel(item, location);
                                return (
                                    <Box
                                        component="li"
                                        key={JSON.stringify([location.where, location.link])}
                                    >
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <Typography
                                                variant="caption"
                                                component="span"
                                                color="text.primary"
                                                title={fullPath}
                                            >
                                                {label || (location.link ? t('Open') : '')}
                                            </Typography>
                                            {location.link ? (
                                                <IconButton
                                                    size="small"
                                                    color="primary"
                                                    aria-label={`${t('Open')}: ${id} — ${fullPath || location.link}`}
                                                    title={t('Open')}
                                                    onClick={() => onOpen(location.link!)}
                                                >
                                                    <OpenInNew sx={{ fontSize: 16 }} />
                                                </IconButton>
                                            ) : null}
                                        </Box>
                                    </Box>
                                );
                            })}
                        </Box>
                    ) : null}
                </Box>
            ))}
        </Box>
    );
}

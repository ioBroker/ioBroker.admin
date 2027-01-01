import React from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import { ExpandLess, ExpandMore, OpenInNew } from '@mui/icons-material';
import { usageLocationLabel, usageLocationsById, type Item, type Translate } from './messages';

interface Props {
    item: Item;
    t: Translate;
    onOpen: (link: string) => void;
}

const PREVIEW_SIZE = 5;

function preview<T>(entries: T[], expanded: boolean): T[] {
    return expanded ? entries : entries.slice(0, PREVIEW_SIZE);
}

/** Render only the preview entries until the user expands the finding. */
function UsagePreview({
    expanded,
    truncated,
    t,
    onToggle,
    children,
}: {
    expanded: boolean;
    truncated: boolean;
    t: Translate;
    onToggle: () => void;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <>
            <Box
                component="ul"
                sx={{ listStyle: 'none', m: 0, mt: 0.5, pl: 1, overflowWrap: 'anywhere' }}
            >
                {children}
            </Box>
            {truncated ? (
                <Button
                    size="small"
                    color="inherit"
                    sx={{ textTransform: 'none' }}
                    aria-expanded={expanded}
                    endIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                    onClick={onToggle}
                >
                    {expanded ? t('Show less') : t('Show all')}
                </Button>
            ) : null}
        </>
    );
}

/** VIS-2 displays the referring widget first, like an alias and its missing target. */
function VisUsageLocationList({
    item,
    t,
    onOpen,
    expanded,
    onToggle,
}: Props & { expanded: boolean; onToggle: () => void }): React.JSX.Element {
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

    const visibleWidgets = preview([...widgets.entries()], expanded);
    const visibleWithoutLocations = expanded
        ? withoutLocations
        : withoutLocations.slice(0, PREVIEW_SIZE - visibleWidgets.length);
    const truncated =
        widgets.size + withoutLocations.length > PREVIEW_SIZE ||
        [...widgets.values()].some(widget => widget.ids.length > PREVIEW_SIZE);
    return (
        <UsagePreview
            expanded={expanded}
            truncated={truncated}
            t={t}
            onToggle={onToggle}
        >
            {visibleWidgets.map(([key, widget]) => (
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
                        {preview(widget.ids, expanded).map(id => (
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
            {visibleWithoutLocations.map(id => (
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
        </UsagePreview>
    );
}

/** Show a bounded preview of exact usage locations for each finding. */
export default function UsageLocationList({ item, t, onOpen }: Props): React.JSX.Element {
    const [expanded, setExpanded] = React.useState(false);
    const onToggle = (): void => setExpanded(value => !value);
    if (item.check !== 'wrongUsageType' && item.source?.startsWith('vis-2.')) {
        return (
            <VisUsageLocationList
                item={item}
                t={t}
                onOpen={onOpen}
                expanded={expanded}
                onToggle={onToggle}
            />
        );
    }

    const entries = usageLocationsById(item);
    const truncated = entries.length > PREVIEW_SIZE || entries.some(entry => entry.locations.length > PREVIEW_SIZE);
    return (
        <UsagePreview
            expanded={expanded}
            truncated={truncated}
            t={t}
            onToggle={onToggle}
        >
            {preview(entries, expanded).map(({ id, locations }) => (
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
                            {preview(locations, expanded).map(location => {
                                const { label, fullPath } = usageLocationLabel(item, location);
                                return (
                                    <Box
                                        component="li"
                                        key={JSON.stringify([location.where, location.link, location.expectedTypes])}
                                    >
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <Typography
                                                variant="caption"
                                                component="span"
                                                color="text.primary"
                                                title={fullPath}
                                            >
                                                {label || (location.link ? t('Open') : '')}
                                                {location.actualType && location.expectedTypes?.length
                                                    ? ` (${t('Expected object type: %s; actual: %s', location.expectedTypes.join(', '), location.actualType)})`
                                                    : ''}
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
        </UsagePreview>
    );
}

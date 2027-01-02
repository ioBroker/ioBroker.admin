import React, { useState, type JSX } from 'react';
import {
    Alert,
    Box,
    Chip,
    Collapse,
    IconButton,
    LinearProgress,
    Paper,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import {
    AccountTree as ObjectsIcon,
    CheckCircle as SameIcon,
    ErrorOutlined as ProblemIcon,
    ExpandMore as OpenIcon,
    Extension as AdaptersIcon,
    FolderCopy as FoldersIcon,
    HourglassTop as WaitingIcon,
    InsertDriveFile as FilesIcon,
    LinkOff as DisconnectedIcon,
    SettingsBackupRestore as BackupsIcon,
    Speed as StatesIcon,
    StackedLineChart as RecordsIcon,
    Sync as CopyingIcon,
} from '@mui/icons-material';

import { I18n, Icon, Utils, type Translate } from '@iobroker/gui-components';

import {
    AREA_NAMES,
    describeReason,
    getHostRecords,
    getMainArea,
    getPercent,
    getSyncAreas,
    sumFolders,
    type AdapterDetails,
    type AreaName,
    type AreaState,
    type HostRecords,
    type PairDetails,
    type SyncArea,
} from '@/helpers/redundancyDetails';

const AREA_ICONS: Record<AreaName, typeof ObjectsIcon> = {
    objects: ObjectsIcon,
    states: StatesIcon,
    files: FilesIcon,
    folders: FoldersIcon,
    adapters: AdaptersIcon,
    backups: BackupsIcon,
    records: RecordsIcon,
};

/** Color, icon and name of every state */
const AREA_STATES: Record<
    AreaState,
    { color: 'success' | 'info' | 'warning' | 'error'; icon: typeof ObjectsIcon; text: string }
> = {
    same: { color: 'success', icon: SameIcon, text: 'The same' },
    behind: { color: 'info', icon: CopyingIcon, text: 'Changes on the way' },
    copying: { color: 'info', icon: CopyingIcon, text: 'Is being copied' },
    waiting: { color: 'info', icon: WaitingIcon, text: 'Waiting' },
    disconnected: { color: 'error', icon: DisconnectedIcon, text: 'Not connected' },
    problem: { color: 'warning', icon: ProblemIcon, text: 'Problem' },
};

/** The same for the adapters */
const ADAPTER_STATES: Record<AdapterDetails['state'], { state: AreaState; text: string }> = {
    same: { state: 'same', text: 'The same' },
    copying: { state: 'copying', text: 'Is being copied' },
    ready: { state: 'waiting', text: 'Copied, is used as soon as the master uses it' },
    installing: { state: 'copying', text: 'Is being installed' },
    different: { state: 'problem', text: 'The same version, maybe with other code' },
    failed: { state: 'problem', text: 'Problem' },
};

const styles: Record<string, any> = {
    area: {
        display: 'grid',
        gridTemplateColumns: { xs: '24px 1fr auto 32px', sm: '24px minmax(150px, 1fr) minmax(0, 1.4fr) 200px 32px' },
        alignItems: 'center',
        columnGap: 1.5,
        minHeight: 48,
        px: 1.5,
        py: 0.5,
    },
    detail: {
        gridColumn: { xs: '2 / -1', sm: 'auto' },
        gridRow: { xs: 2, sm: 'auto' },
        minWidth: 0,
    },
    path: {
        display: 'block',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    bar: {
        height: 8,
        borderRadius: 4,
    },
    list: {
        px: { xs: 0, sm: 5 },
        pb: 1,
        overflowX: 'auto',
    },
    adapter: {
        display: 'flex',
        alignItems: 'center',
        gap: 1,
    },
    icon: {
        width: 20,
        height: 20,
    },
};

interface PairSyncProps {
    details: PairDetails;
    /** Bytes per second the master sends, null if it is not known */
    speed: number | null;
    /** The instances of the pair, for the icons of the adapters */
    instances: ioBroker.InstanceObject[] | null;
    t: Translate;
}

/**
 * Say how long ago something was
 *
 * @param ms the time
 * @param t translates it
 */
function formatAge(ms: number, t: Translate): string {
    const seconds = Math.max(0, Math.round(ms / 1_000));
    if (seconds < 3) {
        return t('just now');
    }
    if (seconds < 90) {
        return t('%s seconds ago', seconds);
    }
    return seconds < 90 * 60
        ? t('%s minutes ago', Math.round(seconds / 60))
        : t('%s hours ago', Math.round(seconds / 3_600));
}

/** Shows whether both hosts have the same, and what is being copied */
export default function PairSync({ details, speed, instances, t }: PairSyncProps): JSX.Element {
    const [open, setOpen] = useState<AreaName | ''>('');
    const areas = getSyncAreas(details);
    const { databases, folders, packages, backups } = details;
    const records = getHostRecords(details.records);

    /** What is there, e.g. `5,312 objects` */
    const describeAmount = (name: AreaName): string => {
        if (name === 'folders') {
            if (!folders.progress) {
                return '';
            }
            const { files, size } = sumFolders(folders.progress);
            const count = Object.keys(folders.progress).length;
            return `${t('%s directories', count)}, ${t('%s files', files.toLocaleString(I18n.getLanguage()))}, ${Utils.formatBytes(size)}`;
        }
        if (name === 'adapters') {
            return packages?.total
                ? `${t('%s adapters', Object.keys(packages.adapters).length)}, ${t('%s packages', packages.total)}`
                : '';
        }
        if (name === 'backups') {
            const { files, size } = backups?.progress ?? {};
            return files === undefined
                ? backups!.dir
                : `${t('%s files', files.toLocaleString(I18n.getLanguage()))}, ${Utils.formatBytes(size!)}`;
        }
        if (name === 'records') {
            return [...new Set(records.map(({ instance }) => instance))].join(', ');
        }
        const { count, type } = databases[name]!;
        return [count?.toLocaleString(I18n.getLanguage()), type].filter(Boolean).join(', ');
    };

    /** What the user can know besides the state */
    const describeState = ({ name, state, missingSize, files }: SyncArea): string => {
        if (name === 'adapters' && packages?.reason) {
            const reason = t(...describeReason(packages.reason));
            return t(packages.state === 'npm' ? 'npm installs them: %s' : 'The packages cannot be copied: %s', reason);
        }
        if (name === 'backups' && backups?.isOnNetworkDrive) {
            return t('On a network drive, so there is nothing to copy');
        }
        if (name === 'backups' && state === 'problem') {
            return t('%s are missing', Utils.formatBytes(missingSize ?? 0));
        }
        if (name === 'records') {
            return state === 'same' ? '' : t('A host does not have all values yet');
        }
        if (state === 'copying' || state === 'problem' || state === 'waiting') {
            if (name === 'adapters' && packages?.state === 'ready') {
                return t('Copied, is used as soon as the master uses it');
            }
            if (state !== 'copying') {
                return t(state === 'waiting' ? 'Is being compared' : 'See the list');
            }
            if (files) {
                return t('%s files', files.total === null ? files.done : `${files.done} / ${files.total}`);
            }
            const isTimeKnown = !!missingSize && !!speed && speed > 1_000;
            return [
                missingSize ? t('%s are missing', Utils.formatBytes(missingSize)) : '',
                isTimeKnown ? t('about %s s left', Math.ceil(missingSize / speed)) : '',
            ]
                .filter(Boolean)
                .join(', ');
        }
        if (state === 'behind') {
            return t('%s changes still to copy', databases[name as 'objects']?.behind ?? 0);
        }
        const time = name === 'folders' ? folders.copiedAt : databases[name as 'objects']?.sentAt;
        if (state === 'same' && time) {
            const age = formatAge(details.time - time, t);
            return name === 'folders' ? t('Compared %s', age) : t('Last change %s', age);
        }
        return '';
    };

    const renderChip = (state: AreaState, text: string): JSX.Element => {
        const { color, icon: StateIcon } = AREA_STATES[state];
        return (
            <Chip
                size="small"
                variant="outlined"
                color={color}
                icon={
                    <StateIcon
                        sx={
                            state === 'copying'
                                ? {
                                      animation: 'pair-turn 2s linear infinite',
                                      '@keyframes pair-turn': { to: { transform: 'rotate(-360deg)' } },
                                      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                                  }
                                : undefined
                        }
                    />
                }
                label={text}
            />
        );
    };

    const renderFolders = (): JSX.Element => (
        <Table size="small">
            <TableHead>
                <TableRow>
                    <TableCell>{t('Directory')}</TableCell>
                    <TableCell align="right">{t('Files')}</TableCell>
                    <TableCell align="right">{t('Size')}</TableCell>
                    <TableCell sx={{ width: '35%' }}>{t('On the slave')}</TableCell>
                </TableRow>
            </TableHead>
            <TableBody>
                {Object.entries(folders.progress ?? {}).map(([name, { files, size, missingFiles, missingSize }]) => (
                    <TableRow key={name}>
                        <TableCell>{name}</TableCell>
                        <TableCell align="right">{files.toLocaleString(I18n.getLanguage())}</TableCell>
                        <TableCell align="right">{Utils.formatBytes(size)}</TableCell>
                        <TableCell>
                            {missingFiles ? (
                                <>
                                    <LinearProgress
                                        variant="determinate"
                                        aria-label={name}
                                        value={getPercent(size - missingSize, size) ?? 0}
                                        sx={styles.bar}
                                    />
                                    <Typography variant="caption">
                                        {t(
                                            '%s files are missing, %s',
                                            missingFiles.toLocaleString(I18n.getLanguage()),
                                            Utils.formatBytes(missingSize),
                                        )}
                                    </Typography>
                                </>
                            ) : (
                                renderChip('same', t('The same'))
                            )}
                        </TableCell>
                    </TableRow>
                ))}
                {folders.notCopied.map(text => (
                    <TableRow key={text}>
                        <TableCell colSpan={3}>{t(...describeReason(text))}</TableCell>
                        <TableCell>{renderChip('problem', t('Is not copied'))}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );

    const renderAdapters = (): JSX.Element => (
        <Table size="small">
            <TableHead>
                <TableRow>
                    <TableCell>{t('Adapter')}</TableCell>
                    <TableCell>{t('On the master')}</TableCell>
                    <TableCell>{t('On the slave')}</TableCell>
                    <TableCell />
                </TableRow>
            </TableHead>
            <TableBody>
                {Object.entries(packages?.adapters ?? {})
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([name, { version, installed, state, reason }]) => {
                        const icon = instances?.find(({ common }) => common.name === name)?.common.icon;
                        return (
                            <TableRow key={name}>
                                <TableCell>
                                    <Box sx={styles.adapter}>
                                        <Box sx={styles.icon}>
                                            {icon ? (
                                                <Icon
                                                    src={`adapter/${name}/${icon}`}
                                                    style={styles.icon}
                                                />
                                            ) : null}
                                        </Box>
                                        {name}
                                    </Box>
                                </TableCell>
                                <TableCell>{version}</TableCell>
                                <TableCell>{installed ?? '-'}</TableCell>
                                <TableCell>
                                    {renderChip(ADAPTER_STATES[state].state, t(ADAPTER_STATES[state].text))}
                                    {reason ? (
                                        <Typography
                                            variant="caption"
                                            component="div"
                                            color="textSecondary"
                                        >
                                            {t(...describeReason(reason))}
                                        </Typography>
                                    ) : null}
                                </TableCell>
                            </TableRow>
                        );
                    })}
            </TableBody>
        </Table>
    );

    /** The time in which a host has not recorded, or why it does not get the values */
    const describeRecords = ({ from, to, changes, reason }: HostRecords): string[] => {
        const format = (ts: number): string => new Date(ts).toLocaleString(I18n.getLanguage());
        return [
            to ? (from ? t('%s to %s', format(from), format(to)) : t('Everything until %s', format(to))) : '',
            changes ? t('%s changes still to copy', changes) : '',
            reason ? t(...describeReason(reason)) : '',
        ].filter(Boolean);
    };

    const renderRecords = (): JSX.Element => (
        <Table size="small">
            <TableHead>
                <TableRow>
                    <TableCell>{t('Instance')}</TableCell>
                    <TableCell>{t('Address')}</TableCell>
                    <TableCell>{t('Missing time')}</TableCell>
                    <TableCell />
                </TableRow>
            </TableHead>
            <TableBody>
                {records.map(item => {
                    const { instance, host, state, done, total, values } = item;
                    const percent = state === 'copying' && total ? getPercent(done ?? 0, total) : null;
                    const texts = describeRecords(item);
                    return (
                        <TableRow key={`${instance}/${host}`}>
                            <TableCell>{instance}</TableCell>
                            <TableCell>{host}</TableCell>
                            <TableCell>
                                {texts.length
                                    ? texts.map(text => (
                                          <Typography
                                              key={text}
                                              variant="body2"
                                          >
                                              {text}
                                          </Typography>
                                      ))
                                    : '-'}
                            </TableCell>
                            <TableCell>
                                {renderChip(state, percent === null ? t(AREA_STATES[state].text) : `${percent} %`)}
                                {values ? (
                                    <Typography
                                        variant="caption"
                                        component="div"
                                        color="textSecondary"
                                    >
                                        {t('%s values copied', values.toLocaleString(I18n.getLanguage()))}
                                    </Typography>
                                ) : null}
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );

    const lists: Partial<Record<AreaName, () => JSX.Element>> = {
        folders: renderFolders,
        adapters: renderAdapters,
        records: renderRecords,
    };

    const renderArea = (area: SyncArea): JSX.Element => {
        const { name, state, percent, current } = area;
        const AreaIcon = AREA_ICONS[name];
        const hasList =
            name === 'records' ||
            (name === 'folders' && !!folders.progress) ||
            (name === 'adapters' && !!Object.keys(packages?.adapters ?? {}).length);
        const isOpen = hasList && open === name;
        const isCopying = state === 'copying';
        const text = isCopying && percent !== null ? `${percent} %` : t(AREA_STATES[state].text);
        const title = t(AREA_NAMES[name]);
        return (
            <React.Fragment key={name}>
                <Box
                    sx={{ ...styles.area, ...(hasList && { cursor: 'pointer' }) }}
                    onClick={hasList ? () => setOpen(isOpen ? '' : name) : undefined}
                >
                    <AreaIcon color="action" />
                    <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body1">{title}</Typography>
                        <Typography
                            variant="caption"
                            color="textSecondary"
                        >
                            {describeAmount(name)}
                        </Typography>
                    </Box>
                    <Box sx={styles.detail}>
                        {isCopying ? (
                            <LinearProgress
                                variant={percent === null ? 'indeterminate' : 'determinate'}
                                aria-label={title}
                                value={percent ?? undefined}
                                sx={styles.bar}
                            />
                        ) : null}
                        <Typography
                            variant="caption"
                            color="textSecondary"
                            component="div"
                        >
                            {describeState(area)}
                        </Typography>
                        {isCopying && current ? (
                            <Typography
                                variant="caption"
                                color="textSecondary"
                                sx={styles.path}
                                title={current}
                            >
                                {current}
                            </Typography>
                        ) : null}
                    </Box>
                    <Box sx={{ justifySelf: 'end' }}>{renderChip(state, text)}</Box>
                    {hasList ? (
                        <IconButton
                            size="small"
                            aria-label={title}
                            aria-expanded={isOpen}
                        >
                            <OpenIcon
                                sx={{ transition: 'transform 0.2s', ...(isOpen && { transform: 'rotate(180deg)' }) }}
                            />
                        </IconButton>
                    ) : null}
                </Box>
                {hasList ? (
                    <Collapse
                        in={isOpen}
                        unmountOnExit
                    >
                        <Box sx={styles.list}>{lists[name]?.()}</Box>
                    </Collapse>
                ) : null}
            </React.Fragment>
        );
    };

    const main = getMainArea(areas);
    const mainName = t(AREA_NAMES[main.name]);
    const summary: Record<AreaState, string> = {
        same: t('Both hosts have the same data.'),
        behind: t('Both hosts have the same data, only the last changes are on the way.'),
        copying: `${t('Is being copied')}: ${mainName}${main.percent === null ? '' : `, ${main.percent} %`}`,
        waiting: `${mainName}: ${describeState(main)}`,
        disconnected: t('The slave gets no changes right now.'),
        problem: `${t('Problem')}: ${mainName}`,
    };
    const { color, icon: MainIcon } = AREA_STATES[main.state];
    return (
        <>
            <Alert
                severity={color}
                icon={<MainIcon />}
                sx={{ mb: 1 }}
            >
                {summary[main.state]}
            </Alert>
            <Paper
                variant="outlined"
                sx={{ '& > div + div:not(.MuiCollapse-root)': { borderTop: 1, borderColor: 'divider' } }}
            >
                {areas.map(renderArea)}
            </Paper>
        </>
    );
}

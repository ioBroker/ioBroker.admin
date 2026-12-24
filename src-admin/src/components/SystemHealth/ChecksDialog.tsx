import React from 'react';
import {
    Alert,
    Autocomplete,
    Avatar,
    Box,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    MenuItem,
    Stack,
    Switch,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
    createFilterOptions,
} from '@mui/material';
import type { AdminConnection } from '@iobroker/gui-components';
import { adminHref } from '../../helpers/utils';
import CheckIcon, { LensIcon } from './CheckIcon';
import { CHECKS, LENS_TITLES, type Translate } from './messages';
import { useHealthFigure, useHealthSwitch, type HealthFigure } from '../../helpers/adminSettings';
import Cat from './Cat';
import Iobi from './Iobi';
import { HelpFigure } from './plain';
import { AUDIT_EVERY, LENSES, type AdapterHealthSource, type HealthSettings, type SettingsChange } from './types';

/** Who may show the system status. The names are the same in every language and for each choice */
const FIGURES: { value: HealthFigure; name?: string; text: string; picture: React.JSX.Element }[] = [
    { value: 'mio', name: 'Mio', text: 'the tomcat', picture: <Cat pose="sitting" /> },
    { value: 'iobi', name: 'Iobix', text: 'the power button', picture: <Iobi pose="sitting" /> },
    { value: 'none', text: 'a symbol and plain words', picture: <HelpFigure size={48} /> },
];

/** The choices for the deep check in the background, by minutes */
const EVERY_TITLES: Record<number, string> = {
    0: 'Never',
    15: 'Every 15 minutes',
    30: 'Every 30 minutes',
    60: 'Every hour',
    180: 'Every 3 hours',
    360: 'Every 6 hours',
    1440: 'Once a day',
};

interface Props {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    /** The settings for the whole system, from the admin adapter */
    settings: HealthSettings;
    /** May the user change them: only administrators */
    canChange: boolean;
    onChange: (change: SettingsChange) => void;
    onClose: () => void;
    /** The instances that report their own findings, from the last deep check */
    adapters?: AdapterHealthSource[];
    /** The kinds of findings that adapters reported, `<adapter>:<kind>`, with their headings */
    adapterChecks?: { check: string; title: string }[];
    t: Translate;
}

/** How an instance answered, in a few words */
function answerText(source: AdapterHealthSource, t: Translate): string {
    if (source.skipped) {
        return t('not asked');
    }
    if (source.notRunning) {
        return t('not running');
    }
    if (source.timeout) {
        return t('did not answer');
    }
    if (source.error) {
        return t('error: %s', source.error);
    }
    return source.count === 1 ? t('1 finding') : t('%s findings', String(source.count));
}

/** An instance that can be hidden */
interface InstanceChoice {
    /** e.g. `shelly.0` */
    id: string;
    title: string;
    icon: string;
}

/** The instances of all hosts, for the choice of an instance to hide */
function useInstances(socket: AdminConnection, lang: ioBroker.Languages): InstanceChoice[] {
    const [instances, setInstances] = React.useState<InstanceChoice[]>([]);
    React.useEffect(() => {
        let active = true;
        socket
            .getObjectViewSystem('instance', 'system.adapter.', 'system.adapter.\u9999')
            .then(objects => {
                if (!active) {
                    return;
                }
                setInstances(
                    Object.values(objects || {})
                        .filter(obj => obj?.common?.name)
                        .map(({ _id, common }) => ({
                            id: _id.replace(/^system\.adapter\./, ''),
                            title:
                                (common.titleLang && typeof common.titleLang === 'object'
                                    ? common.titleLang[lang] || common.titleLang.en
                                    : common.title) || '',
                            icon: common.icon ? adminHref(`adapter/${common.name}/${common.icon}`) : '',
                        }))
                        .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
                );
            })
            .catch(() => {
                // without the list, an instance can still be typed as an exception
            });
        return () => {
            active = false;
        };
    }, [socket, lang]);
    return instances;
}

/** An instance is found by its ID and by its title */
const filterInstances = createFilterOptions<InstanceChoice>({ stringify: option => `${option.id} ${option.title}` });

/**
 * The objects that are not reported, for the whole system: an ID with everything below it, or a pattern with `*`
 * and `?`. Mostly for data points that change seldom on purpose, e.g. a setting of a script. An instance that is an
 * exception hides also what is reported about it or by it, e.g. an adapter that disturbs.
 */
function Exceptions({
    socket,
    lang,
    exceptions,
    canChange,
    onChange,
    t,
}: {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    exceptions: string[];
    canChange: boolean;
    onChange: (change: SettingsChange) => void;
    t: Translate;
}): React.JSX.Element {
    const [text, setText] = React.useState('');
    const [search, setSearch] = React.useState('');
    const instances = useInstances(socket, lang);
    const icons = React.useMemo(
        () => Object.fromEntries(instances.map(instance => [instance.id, instance.icon])),
        [instances],
    );
    const add = (): void => {
        const id = text.trim();
        if (id && !exceptions.includes(id)) {
            onChange({ exceptions: [...exceptions, id] });
        }
        setText('');
    };
    return (
        <Box sx={{ mt: 2 }}>
            <Typography
                variant="subtitle2"
                color="text.secondary"
            >
                {t('Exceptions')}
            </Typography>
            <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mb: 1 }}
            >
                {t(
                    'Objects that are not reported: an ID with everything below it, or a pattern with * and ?, e.g. 0_userdata.0.settings.*',
                )}{' '}
                {t(
                    'A hidden instance is not reported either: not when it does not run, not its own findings and not the objects that its scripts or views use but that do not exist.',
                )}
            </Typography>
            {exceptions.length ? (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1 }}>
                    {exceptions.map(id => (
                        <Chip
                            key={id}
                            size="small"
                            label={id}
                            avatar={
                                icons[id] ? (
                                    <Avatar
                                        src={icons[id]}
                                        alt=""
                                        variant="square"
                                        sx={{ bgcolor: 'transparent' }}
                                    />
                                ) : undefined
                            }
                            sx={{ fontFamily: 'monospace' }}
                            onDelete={
                                canChange
                                    ? () => onChange({ exceptions: exceptions.filter(item => item !== id) })
                                    : undefined
                            }
                        />
                    ))}
                </Box>
            ) : null}
            <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: 'center' }}
            >
                <TextField
                    size="small"
                    variant="standard"
                    disabled={!canChange}
                    value={text}
                    placeholder="0_userdata.0.settings.*"
                    onChange={event => setText(event.target.value)}
                    onKeyDown={event => event.key === 'Enter' && add()}
                    slotProps={{ htmlInput: { 'aria-label': t('Exception') } }}
                    sx={{ flex: 1 }}
                />
                <Button
                    size="small"
                    disabled={!canChange || !text.trim()}
                    onClick={add}
                >
                    {t('Add')}
                </Button>
            </Stack>
            <Autocomplete
                size="small"
                disabled={!canChange}
                options={instances.filter(instance => !exceptions.includes(instance.id))}
                filterOptions={filterInstances}
                getOptionLabel={option => option.id}
                value={null}
                inputValue={search}
                onInputChange={(_event, value, reason) => setSearch(reason === 'reset' ? '' : value)}
                onChange={(_event, option) => option && onChange({ exceptions: [...exceptions, option.id] })}
                blurOnSelect
                renderOption={({ key, ...props }, option) => (
                    <Box
                        component="li"
                        key={key}
                        {...props}
                        sx={{ gap: 1 }}
                    >
                        {option.icon ? (
                            <Box
                                component="img"
                                src={option.icon}
                                alt=""
                                sx={{ width: 20, height: 20, objectFit: 'contain' }}
                            />
                        ) : (
                            <Box sx={{ width: 20 }} />
                        )}
                        <span>{option.id}</span>
                        {option.title ? (
                            <Typography
                                component="span"
                                variant="body2"
                                color="text.secondary"
                            >
                                {option.title}
                            </Typography>
                        ) : null}
                    </Box>
                )}
                renderInput={params => (
                    <TextField
                        {...params}
                        variant="standard"
                        placeholder={t('Hide an instance')}
                        slotProps={{
                            ...params.slotProps,
                            htmlInput: { ...params.slotProps.htmlInput, 'aria-label': t('Hide an instance') },
                        }}
                    />
                )}
                sx={{ mt: 1 }}
            />
        </Box>
    );
}

/**
 * What Mio checks, for the whole system: whether he pops up, sits and walks (in `system.config`), how often the admin
 * adapter checks in the background, whether it sends notifications, and a switch per kind of finding, by area.
 */
export default function ChecksDialog({
    socket,
    lang,
    settings,
    canChange,
    onChange,
    onClose,
    adapters,
    adapterChecks,
    t,
}: Props): React.JSX.Element {
    const [watch, setWatch] = useHealthSwitch('watch');
    const [popup, setPopup] = useHealthSwitch('popup');
    const [figure, setFigure] = useHealthFigure();
    const mio = figure !== 'none';
    const [cat, setCat] = useHealthSwitch('cat');
    const [stroll, setStroll] = useHealthSwitch('stroll');
    const off = settings.checksOff;

    /**
     * The kinds of findings of an adapter: those it reported, and those that are switched off - without a finding
     * now, only their name is known
     */
    function kindsOf(name: string): { check: string; title: string }[] {
        const kinds = (adapterChecks || []).filter(kind => kind.check.startsWith(`${name}:`));
        for (const check of off) {
            if (check.startsWith(`${name}:`) && !kinds.some(kind => kind.check === check)) {
                kinds.push({ check, title: check.substring(name.length + 1) });
            }
        }
        return kinds;
    }

    /** One switch per adapter that reports its own findings, with how each instance answered */
    function renderAdapters(list: AdapterHealthSource[]): React.JSX.Element {
        const byAdapter = new Map<string, AdapterHealthSource[]>();
        for (const source of list) {
            byAdapter.set(source.adapter, [...(byAdapter.get(source.adapter) || []), source]);
        }
        return (
            <Box sx={{ mt: 2 }}>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                >
                    {t('What adapters report about themselves')}
                </Typography>
                {[...byAdapter].map(([name, sources]) => {
                    const key = `adapter:${name}`;
                    return (
                        <Box key={key}>
                            <FormControlLabel
                                disabled={!canChange}
                                sx={{ alignItems: 'center' }}
                                control={
                                    <Switch
                                        size="small"
                                        checked={!off.includes(key)}
                                        onChange={(_event, checked) =>
                                            onChange({
                                                checksOff: checked ? off.filter(check => check !== key) : [...off, key],
                                            })
                                        }
                                    />
                                }
                                label={
                                    <Stack
                                        direction="row"
                                        spacing={1}
                                        component="span"
                                        sx={{ alignItems: 'center' }}
                                    >
                                        <Box
                                            component="span"
                                            sx={{ p: 0.25, borderRadius: 1.5, bgcolor: '#e5f2fc', lineHeight: 0 }}
                                        >
                                            {sources[0].icon ? (
                                                <Box
                                                    component="img"
                                                    src={sources[0].icon}
                                                    alt=""
                                                    onError={event => {
                                                        event.currentTarget.style.visibility = 'hidden';
                                                    }}
                                                    sx={{ width: 24, height: 24, objectFit: 'contain', p: '3px' }}
                                                />
                                            ) : (
                                                <CheckIcon
                                                    check={key}
                                                    size={24}
                                                />
                                            )}
                                        </Box>
                                        <span>
                                            {name}
                                            <Typography
                                                component="span"
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{ ml: 1 }}
                                            >
                                                {sources
                                                    .map(source => `${source.instance}: ${answerText(source, t)}`)
                                                    .join(', ')}
                                            </Typography>
                                        </span>
                                    </Stack>
                                }
                            />
                            {kindsOf(name).map(kind => (
                                <Box
                                    key={kind.check}
                                    sx={{ pl: 4 }}
                                >
                                    <FormControlLabel
                                        disabled={!canChange || off.includes(key)}
                                        control={
                                            <Switch
                                                size="small"
                                                checked={!off.includes(kind.check) && !off.includes(key)}
                                                onChange={(_event, checked) =>
                                                    onChange({
                                                        checksOff: checked
                                                            ? off.filter(check => check !== kind.check)
                                                            : [...off, kind.check],
                                                    })
                                                }
                                            />
                                        }
                                        label={<Typography variant="body2">{kind.title}</Typography>}
                                    />
                                </Box>
                            ))}
                        </Box>
                    );
                })}
            </Box>
        );
    }

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="sm"
            fullWidth
            aria-labelledby="mio-checks-title"
        >
            <DialogTitle id="mio-checks-title">{t('What Mio checks')}</DialogTitle>
            <DialogContent dividers>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                >
                    {t('For the whole system')}
                </Typography>
                {!canChange ? (
                    <Alert
                        severity="info"
                        sx={{ my: 1 }}
                    >
                        {t('Only administrators may change this.')}
                    </Alert>
                ) : null}
                <Box>
                    <FormControlLabel
                        disabled={!canChange}
                        control={
                            <Switch
                                size="small"
                                checked={watch}
                                onChange={(_event, checked) => setWatch(checked)}
                            />
                        }
                        label={t('Monitor system health')}
                    />
                </Box>
                <Box>
                    <FormControlLabel
                        disabled={!canChange || !watch}
                        control={
                            <Switch
                                size="small"
                                checked={watch && popup}
                                onChange={(_event, checked) => setPopup(checked)}
                            />
                        }
                        label={t('Pop up with problems')}
                    />
                </Box>
                <Box sx={{ my: 1 }}>
                    <Typography
                        id="mio-figure-label"
                        variant="body2"
                    >
                        {t('Who shows the system status')}
                    </Typography>
                    <ToggleButtonGroup
                        exclusive
                        size="small"
                        disabled={!canChange}
                        value={figure}
                        aria-labelledby="mio-figure-label"
                        onChange={(_event, value: HealthFigure | null) => value && setFigure(value)}
                        sx={{ mt: 0.5, flexWrap: 'wrap' }}
                    >
                        {FIGURES.map(({ value, name, text, picture }) => (
                            <ToggleButton
                                key={value}
                                value={value}
                                sx={{ width: 132, flexDirection: 'column', textTransform: 'none', lineHeight: 1.3 }}
                            >
                                <Box
                                    sx={{
                                        width: 76,
                                        height: 64,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        opacity: canChange ? 1 : 0.5,
                                    }}
                                >
                                    {picture}
                                </Box>
                                <Box sx={{ fontWeight: 600 }}>{name || t('Nobody')}</Box>
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ lineHeight: 1.2 }}
                                >
                                    {t(text)}
                                </Typography>
                            </ToggleButton>
                        ))}
                    </ToggleButtonGroup>
                </Box>
                <Box>
                    <FormControlLabel
                        disabled={!canChange || !watch || !mio}
                        control={
                            <Switch
                                size="small"
                                checked={watch && mio && cat}
                                onChange={(_event, checked) => setCat(checked)}
                            />
                        }
                        label={t('Show the cat Mio on the overview when all is well')}
                    />
                </Box>
                <Box>
                    <FormControlLabel
                        disabled={!canChange || !watch || !mio}
                        control={
                            <Switch
                                size="small"
                                checked={watch && mio && stroll}
                                onChange={(_event, checked) => setStroll(checked)}
                            />
                        }
                        label={t('Mio walks across the screen now and then')}
                    />
                </Box>
                <TextField
                    select
                    variant="standard"
                    size="small"
                    disabled={!canChange}
                    label={t('Deep check in the background')}
                    helperText={t('Admin checks also when no browser is open.')}
                    value={settings.every}
                    onChange={event => onChange({ every: Number(event.target.value) })}
                    sx={{ ml: 1, my: 1, minWidth: 280 }}
                >
                    {AUDIT_EVERY.map(minutes => (
                        <MenuItem
                            key={minutes}
                            value={minutes}
                        >
                            {t(EVERY_TITLES[minutes])}
                        </MenuItem>
                    ))}
                </TextField>
                <Box>
                    <FormControlLabel
                        disabled={!canChange}
                        control={
                            <Switch
                                size="small"
                                checked={settings.notify}
                                onChange={(_event, checked) => onChange({ notify: checked })}
                            />
                        }
                        label={t('Report new errors as a notification')}
                    />
                </Box>
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 2, mb: 1 }}
                >
                    {t('A check that is switched off is not done, and the pop-up does not report it either.')}
                </Typography>
                {LENSES.map(lens => (
                    <Box
                        key={lens}
                        sx={{ mt: 2 }}
                    >
                        <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: 'center' }}
                        >
                            <LensIcon
                                lens={lens}
                                size={26}
                            />
                            <Typography
                                variant="subtitle2"
                                color="text.secondary"
                            >
                                {t(LENS_TITLES[lens])}
                            </Typography>
                        </Stack>
                        {CHECKS.filter(item => item.lens === lens).map(item => (
                            <Box key={item.check}>
                                <FormControlLabel
                                    disabled={!canChange}
                                    control={
                                        <Switch
                                            size="small"
                                            checked={!off.includes(item.check)}
                                            onChange={(_event, checked) =>
                                                onChange({
                                                    checksOff: checked
                                                        ? off.filter(check => check !== item.check)
                                                        : [...off, item.check],
                                                })
                                            }
                                        />
                                    }
                                    label={
                                        <Stack
                                            direction="row"
                                            spacing={1}
                                            component="span"
                                            sx={{ alignItems: 'center' }}
                                        >
                                            <Box
                                                component="span"
                                                sx={{ p: 0.25, borderRadius: 1.5, bgcolor: '#e5f2fc', lineHeight: 0 }}
                                            >
                                                <CheckIcon
                                                    check={item.check}
                                                    size={24}
                                                />
                                            </Box>
                                            <span>{t(item.title)}</span>
                                        </Stack>
                                    }
                                />
                            </Box>
                        ))}
                    </Box>
                ))}
                {adapters?.length ? renderAdapters(adapters) : null}
                <Exceptions
                    socket={socket}
                    lang={lang}
                    exceptions={settings.exceptions || []}
                    canChange={canChange}
                    onChange={onChange}
                    t={t}
                />
            </DialogContent>
            <DialogActions>
                <Button
                    color="inherit"
                    disabled={!off.length || !canChange}
                    onClick={() => onChange({ checksOff: [] })}
                >
                    {t('Check everything')}
                </Button>
                <Button
                    variant="contained"
                    onClick={onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

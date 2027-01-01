import React, { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import QRCode from 'react-qr-code';

import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    InputAdornment,
    LinearProgress,
    MenuItem,
    TextField,
    Typography,
} from '@mui/material';
import { Close as CloseIcon, QrCode2 as QrCodeIcon, Visibility, VisibilityOff } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { buildVisuAppCode, getWebInstances, VISU_APP_CODE_SECONDS, type VisuAppCode } from '@/helpers/visuApp';

interface VisuAppDialogProps {
    socket: AdminConnection;
    t: Translate;
    /** Instance of this admin, like `admin.0` */
    adminInstance: string;
    onClose: () => void;
}

/**
 * Shows the QR code from which the app "ioBroker Visu" reads its connection.
 *
 * If the web instance asks for a login, its password must be entered: ioBroker knows only the hash of it. A code with
 * passwords disappears by itself, and nothing of it is kept.
 */
export default function VisuAppDialog({ socket, t, adminInstance, onClose }: VisuAppDialogProps): JSX.Element {
    const [instances, setInstances] = useState<ioBroker.InstanceObject[] | null>(null);
    const [webId, setWebId] = useState('');
    const [user, setUser] = useState('');
    const [password, setPassword] = useState('');
    const [passwordVisible, setPasswordVisible] = useState(false);
    const [code, setCode] = useState<VisuAppCode | null>(null);
    const [secondsLeft, setSecondsLeft] = useState(0);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');
    const closed = useRef(false);

    const webs = useMemo(() => getWebInstances(instances || []), [instances]);
    const web = webs.find(({ _id }) => _id === webId) || webs[0] || null;
    const auth = !!web?.native.auth;

    const show = useCallback(
        async (
            all: ioBroker.InstanceObject[],
            instance: ioBroker.InstanceObject | null,
            login?: { user: string; password: string },
        ): Promise<void> => {
            setWorking(true);
            setError('');
            try {
                const result = await buildVisuAppCode(socket, {
                    instances: all,
                    web: instance,
                    adminInstance,
                    hostname: window.location.hostname,
                    ...login,
                });
                if (!closed.current) {
                    setCode(result);
                    setSecondsLeft(VISU_APP_CODE_SECONDS);
                }
            } catch (e) {
                setError((e as Error)?.message || String(e));
            }
            setPassword('');
            setPasswordVisible(false);
            setWorking(false);
        },
        [socket, adminInstance],
    );

    useEffect(() => {
        closed.current = false;
        void (async () => {
            try {
                const all = await socket.getAdapterInstances('');
                if (closed.current) {
                    return;
                }
                setInstances(all);
                const found = getWebInstances(all);
                if (found.some(({ native }) => native.auth)) {
                    const current: unknown = await socket.getCurrentUser().catch(() => '');
                    setUser(typeof current === 'string' && current ? current.replace(/^system\.user\./, '') : 'admin');
                } else if (found.length < 2) {
                    // nothing to ask
                    await show(all, found[0] || null);
                }
            } catch (e) {
                setInstances([]);
                setError((e as Error)?.message || String(e));
            }
        })();
        return () => {
            closed.current = true;
        };
    }, [socket, show]);

    // by the clock, because browsers slow down the timers of hidden tabs
    useEffect(() => {
        if (!code?.hasPassword) {
            return undefined;
        }
        const end = Date.now() + VISU_APP_CODE_SECONDS * 1_000;
        const interval = setInterval(() => {
            const left = Math.ceil((end - Date.now()) / 1_000);
            if (left > 0) {
                setSecondsLeft(left);
            } else {
                setCode(null);
            }
        }, 250);
        return () => clearInterval(interval);
    }, [code]);

    const renderForm = (): JSX.Element => (
        <Box
            component="form"
            id="visu-app-form"
            sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
            onSubmit={e => {
                e.preventDefault();
                void show(instances || [], web, auth ? { user: user.trim(), password } : undefined);
            }}
        >
            {webs.length > 1 ? (
                <TextField
                    select
                    variant="standard"
                    label={t('Instance')}
                    value={web?._id || ''}
                    onChange={e => setWebId(e.target.value)}
                >
                    {webs.map(({ _id, native }) => (
                        <MenuItem
                            key={_id}
                            value={_id}
                        >
                            {`${_id.replace('system.adapter.', '')} (${native.secure ? 'https' : 'http'}, ${native.port})`}
                        </MenuItem>
                    ))}
                </TextField>
            ) : null}
            {auth ? (
                <>
                    <Typography>{t('visu_app_login', web?._id.replace('system.adapter.', '') || '')}</Typography>
                    <TextField
                        variant="standard"
                        label={t('User')}
                        name="username"
                        autoComplete="username"
                        value={user}
                        onChange={e => setUser(e.target.value)}
                    />
                    <TextField
                        variant="standard"
                        label={t('Password')}
                        name="password"
                        type={passwordVisible ? 'text' : 'password'}
                        autoComplete="current-password"
                        autoFocus
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        slotProps={{
                            input: {
                                endAdornment: password ? (
                                    <InputAdornment position="end">
                                        <IconButton
                                            size="small"
                                            tabIndex={-1}
                                            title={t('Show password')}
                                            onClick={() => setPasswordVisible(!passwordVisible)}
                                        >
                                            {passwordVisible ? <VisibilityOff /> : <Visibility />}
                                        </IconButton>
                                    </InputAdornment>
                                ) : null,
                            },
                        }}
                    />
                </>
            ) : null}
        </Box>
    );

    const renderCode = (result: VisuAppCode): JSX.Element => (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Typography>{t('visu_app_scan')}</Typography>
            {/* white frame: scanners need the light border around the code, also in the dark theme */}
            <Box
                id="visu-app-code"
                sx={{ alignSelf: 'center', background: '#fff', p: 2, borderRadius: 1, lineHeight: 0, maxWidth: '100%' }}
            >
                <QRCode
                    value={result.code}
                    size={280}
                    level="M"
                    style={{ maxWidth: '100%', height: 'auto' }}
                />
            </Box>
            {result.hasPassword ? (
                <Box>
                    <LinearProgress
                        variant="determinate"
                        value={(secondsLeft / VISU_APP_CODE_SECONDS) * 100}
                    />
                    <Typography
                        variant="body2"
                        sx={{ mt: 0.5 }}
                    >
                        {t('visu_app_hides_in', secondsLeft)}
                    </Typography>
                </Box>
            ) : null}
            <Typography
                variant="body2"
                sx={{ opacity: 0.8, wordBreak: 'break-word' }}
            >
                {t('visu_app_local')}: {result.localUrls.join(', ') || '-'}
                <br />
                {t('visu_app_remote')}: {result.account ? `${result.account.login} (${result.account.source})` : '-'}
            </Typography>
            {!result.localUrls.length ? <Alert severity="info">{t('visu_app_no_local')}</Alert> : null}
            {!result.account ? (
                <Alert severity="info">
                    {result.unreadable.length
                        ? t('visu_app_unreadable', result.unreadable.join(', '))
                        : t('visu_app_no_account')}
                </Alert>
            ) : null}
        </Box>
    );

    return (
        <Dialog
            open={!0}
            onClose={onClose}
            maxWidth="xs"
            fullWidth
        >
            <DialogTitle>{t('visu_app_title')}</DialogTitle>
            <DialogContent>
                {!instances || working ? <LinearProgress /> : null}
                {error ? <Alert severity="error">{error}</Alert> : null}
                {code ? renderCode(code) : instances && !working ? renderForm() : null}
            </DialogContent>
            <DialogActions>
                {!code ? (
                    <Button
                        variant="contained"
                        type="submit"
                        form="visu-app-form"
                        disabled={!instances || working || (auth && (!user.trim() || !password))}
                        startIcon={<QrCodeIcon />}
                    >
                        {t('visu_app_show')}
                    </Button>
                ) : null}
                <Button
                    variant="contained"
                    color="grey"
                    onClick={onClose}
                    startIcon={<CloseIcon />}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

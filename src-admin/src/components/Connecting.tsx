import React, { useEffect, useState, type JSX } from 'react';

import { Button, CircularProgress } from '@mui/material';

import { I18n, IconConnectionState } from '@iobroker/gui-components';

import { findMovedAdmin } from '@/helpers/slavePage';

/** A short interruption, e.g. a reconnect of the socket, is not worth an overlay */
const CONNECTION_LOST_DELAY = 2_000;
/** How often admin looks whether this host is the slave of a redundant pair now */
const SLAVE_CHECK_INTERVAL = 3_000;
/** Most tabs are loaded faster than this, and a spinner that only flashes up confuses */
const LOADING_DELAY = 400;

const styles: Record<string, React.CSSProperties> = {
    root: {
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        position: 'fixed',
        background: 'rgba(0, 0, 0, .3)',
        zIndex: 20000,
    },
    rootLoading: {
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        position: 'fixed',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 20000,
    },
    connecting: {
        left: '50%',
        top: '40%',
        width: 120,
        height: 120,
        marginLeft: -60,
        marginTop: -60,
        position: 'absolute',
        borderRadius: '50%',
        background: 'rgba(0, 0, 0, .7)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
    },
    icon: {
        width: 64,
        height: 64,
    },
    text: {
        position: 'absolute',
        top: 'calc(40% + 76px)',
        left: 16,
        right: 16,
        textAlign: 'center',
    },
    textBox: {
        display: 'inline-block',
        padding: '8px 16px',
        borderRadius: 4,
        background: 'rgba(0, 0, 0, .7)',
        color: '#fff',
        fontSize: 16,
    },
    movedBox: {
        // a dialog can be behind it
        background: '#111827',
        border: '1px solid #4b5563',
        padding: '16px 24px 8px',
    },
};

/**
 * Without a connection, find out whether the role of the master has moved to the other host of a redundant pair. Admin
 * never comes back at this address then, and only the user can decide when to leave a page with unsaved input
 *
 * @param isConnectionLost whether the connection is gone
 * @returns where admin is now, null if it is only gone for a moment
 */
function useMovedAdmin(isConnectionLost: boolean): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!isConnectionLost) {
            return undefined;
        }
        let isMounted = true;
        const timer = setInterval(() => {
            void findMovedAdmin(window.location.href).then(result => isMounted && setUrl(result));
        }, SLAVE_CHECK_INTERVAL);
        return () => {
            isMounted = false;
            clearInterval(timer);
        };
    }, [isConnectionLost]);
    return url;
}

interface ConnectingProps {
    /** Explains why the spinner is shown, e.g. a lost connection */
    text?: string;
    /**
     * The code of a tab is being loaded, the connection is fine: a neutral spinner instead of the
     * crossed out connection symbol
     */
    loading?: boolean;
}

function Connecting(props: ConnectingProps): JSX.Element | null {
    // nothing at first, then crossed out (the connection is gone), then the waves run while admin connects again
    const [state, setState] = useState<'hidden' | 'disconnected' | 'connecting'>('hidden');
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = setTimeout(
            () => {
                setState('disconnected');
                timer = props.loading ? null : setTimeout(() => setState('connecting'), 900);
            },
            props.loading ? LOADING_DELAY : CONNECTION_LOST_DELAY,
        );
        return () => {
            if (timer) {
                clearTimeout(timer);
            }
        };
    }, [props.loading]);

    const movedAdmin = useMovedAdmin(!props.loading);

    if (state === 'hidden') {
        return null;
    }

    if (props.loading) {
        return (
            <div style={styles.rootLoading}>
                <CircularProgress />
            </div>
        );
    }

    return (
        <div style={styles.root}>
            <div style={styles.connecting}>
                <IconConnectionState
                    // nobody connects again here
                    state={movedAdmin ? 'disconnected' : state}
                    style={styles.icon}
                    ariaLabel={props.text}
                />
            </div>
            {movedAdmin ? (
                <div style={styles.text}>
                    <div style={{ ...styles.textBox, ...styles.movedBox }}>
                        <div>
                            {I18n.t('This host is the slave of the redundant pair now. Admin runs on the other host.')}
                        </div>
                        <Button
                            sx={{ my: 1 }}
                            variant="contained"
                            href={movedAdmin}
                        >
                            {I18n.t('Open admin there')}
                        </Button>
                    </div>
                </div>
            ) : props.text ? (
                <div style={styles.text}>
                    <span style={styles.textBox}>{props.text}</span>
                </div>
            ) : null}
        </div>
    );
}

export default Connecting;

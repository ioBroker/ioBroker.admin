import React, { useEffect, useMemo, useState, type JSX } from 'react';
import { Box, IconButton, Tooltip, type SxProps, type Theme } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { SmartToy as AiIcon } from '@mui/icons-material';

import { Router, type AdminConnection, type Translate } from '@iobroker/gui-components';

/**
 * The states where the MCP servers report their open sessions (`@iobroker/mcp-server`): the mcp instances, also
 * when they run as a web extension, and the own endpoint of admin.
 */
const CLIENTS_STATES = ['mcp.*.info.clients', 'admin.*.info.mcp.clients'];

/** An access is shown this long (ms) */
const SHOW_TIME = 5 * 60_000;

/** The symbol pulses this long after an access (ms) */
const PULSE_TIME = 30_000;

const pulse = keyframes`
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.2); opacity: 0.6; }
`;

/** An open MCP session, as `@iobroker/mcp-server` writes it to `info.clients` */
interface McpClient {
    /** The ioBroker user of the session, e.g. `admin` */
    user: string;
    /** The MCP client as it introduced itself, e.g. `Claude Code` */
    client: string;
    version?: string;
    /** When the session was opened (ms) */
    since: number;
    /** When the client last called a tool, read a resource or got a prompt (ms); null if not yet */
    lastRequest: number | null;
}

/** A session that accessed ioBroker within {@link SHOW_TIME} */
interface ActiveClient extends McpClient {
    lastRequest: number;
    /** The instance that serves the endpoint, e.g. `mcp.0` or `admin.0` */
    instance: string;
}

/**
 * Read the sessions from the value of `info.clients`
 *
 * @param value the JSON array
 */
function parseClients(value: ioBroker.StateValue | undefined): McpClient[] {
    if (typeof value !== 'string' || !value) {
        return [];
    }
    try {
        const clients: unknown = JSON.parse(value);
        return Array.isArray(clients)
            ? (clients as McpClient[]).filter(client => client && typeof client === 'object')
            : [];
    } catch {
        return [];
    }
}

const styles: Record<string, SxProps<Theme>> = {
    /** In the lower right corner of the element around it, which has to be positioned */
    badge: {
        position: 'absolute',
        right: 0,
        bottom: 0,
        width: 18,
        height: 18,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'background.paper',
        color: 'warning.main',
        cursor: 'pointer',
    },
};

interface McpActivityProps {
    /** Null until App is connected */
    socket: AdminConnection | null;
    t: Translate;
    /**
     * Small, as a badge in the lower right corner of the element around it. For the floating menu button: the tabs
     * keep only the room of that one button free.
     */
    badge?: boolean;
}

/**
 * A symbol that shows while an AI client accesses ioBroker over MCP: through an mcp instance or the endpoint
 * of admin. The tooltip names the user, the client and the time of the last access; a click opens the settings
 * of the instance.
 *
 * A session alone is not shown: many clients connect to all their MCP servers when they start, whether they use
 * them or not, and never end the session.
 *
 * @param props the properties
 */
export default function McpActivity(props: McpActivityProps): JSX.Element | null {
    const { socket, t } = props;
    /** The open sessions by the ID of their state */
    const [clients, setClients] = useState<Record<string, McpClient[]>>({});
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!socket) {
            return undefined;
        }
        const onChange = (id: string, state: ioBroker.State | null | undefined): void => {
            setClients(old => ({ ...old, [id]: parseClients(state?.val) }));
            setNow(Date.now());
        };
        void socket.subscribeState(CLIENTS_STATES, onChange);
        return () => socket.unsubscribeState(CLIENTS_STATES, onChange);
    }, [socket]);

    const active = useMemo((): ActiveClient[] => {
        const result: ActiveClient[] = [];
        for (const [id, list] of Object.entries(clients)) {
            const instance = id.match(/^[^.]+\.\d+/)?.[0] || id;
            for (const client of list) {
                if (typeof client.lastRequest === 'number' && now - client.lastRequest < SHOW_TIME) {
                    result.push({ ...client, lastRequest: client.lastRequest, instance });
                }
            }
        }
        return result.sort((a, b) => b.lastRequest - a.lastRequest);
    }, [clients, now]);

    const newest = active[0]?.lastRequest;
    const pulsing = newest !== undefined && now - newest < PULSE_TIME;

    // Look again when the pulse ends or the oldest access is not shown any more
    const nextCheck = active.length
        ? Math.min(pulsing ? newest + PULSE_TIME : Infinity, ...active.map(client => client.lastRequest + SHOW_TIME))
        : 0;
    useEffect(() => {
        if (!nextCheck) {
            return undefined;
        }
        const timer = setTimeout(() => setNow(Date.now()), Math.max(1000, nextCheck - Date.now() + 100));
        return () => clearTimeout(timer);
    }, [nextCheck]);

    if (!active.length) {
        return null;
    }

    const instance = active[0].instance;
    const onClick = (): void => Router.doNavigate('tab-instances', 'config', `system.adapter.${instance}`);
    const iconSx = pulsing ? { animation: `${pulse} 1.5s ease-in-out infinite` } : undefined;

    return (
        <Tooltip
            title={
                <div>
                    <div style={{ fontWeight: 'bold', marginBottom: 4 }}>{t('AI accesses ioBroker via MCP')}</div>
                    {active.map((client, i) => (
                        <div key={i}>
                            {`${client.user} · ${client.client || t('unknown client')} · ${new Date(
                                client.lastRequest,
                            ).toLocaleTimeString()} (${client.instance})`}
                        </div>
                    ))}
                    <div style={{ marginTop: 4, fontStyle: 'italic' }}>
                        {t('Click to open the settings of %s', instance)}
                    </div>
                </div>
            }
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            {props.badge ? (
                <Box
                    onClick={onClick}
                    sx={styles.badge}
                >
                    <AiIcon sx={{ ...iconSx, fontSize: 14 }} />
                </Box>
            ) : (
                <IconButton
                    color="warning"
                    onClick={onClick}
                >
                    <AiIcon sx={iconSx} />
                </IconButton>
            )}
        </Tooltip>
    );
}

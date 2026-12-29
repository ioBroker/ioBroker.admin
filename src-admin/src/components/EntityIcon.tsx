/**
 * The own picture of a host, a room, a function or another category, a user or a group (`common.icon`). Wherever the
 * name of one of them is shown, its picture belongs in front of it: the user has chosen it to recognise it faster.
 */
import React, { useEffect, useState, type JSX } from 'react';

import { Box } from '@mui/material';
import { Group as GroupIcon, List as ListIcon, Person as UserIcon, Storage as StorageIcon } from '@mui/icons-material';

import { type AdminConnection, Icon } from '@iobroker/gui-components';

import type { CompactHost } from '@/types';

/** What is shown for an object without a picture, or if its picture cannot be loaded */
const FALLBACKS = {
    host: StorageIcon,
    enum: ListIcon,
    user: UserIcon,
    group: GroupIcon,
};

interface EntityIconProps {
    type: keyof typeof FALLBACKS;
    /** `common.icon` of the object */
    src?: string;
    size?: number;
    /** The space to the text behind it */
    gap?: number;
}

/**
 * The picture of a host, a category, a user or a group. The name stands next to it, so it has no text of its own
 *
 * @param props properties
 */
export default function EntityIcon(props: EntityIconProps): JSX.Element {
    const size = props.size || 20;
    // a picture that cannot be loaded is not shown broken
    const [failed, setFailed] = useState('');
    const src = props.src && props.src !== failed ? props.src : '';
    const Fallback = FALLBACKS[props.type];
    return (
        <Box
            component="span"
            data-entity-icon={props.type}
            aria-hidden="true"
            sx={{
                display: 'inline-flex',
                flexShrink: 0,
                verticalAlign: 'middle',
                width: size,
                height: size,
                mr: `${props.gap ?? 8}px`,
                // on white as in the host selector of the toolbar: many host icons are dark and vanish in the dark theme
                ...(src && props.type === 'host'
                    ? { p: size > 20 ? '2px' : '1px', boxSizing: 'border-box', borderRadius: '3px', background: '#fff' }
                    : undefined),
            }}
        >
            {src ? (
                <Icon
                    src={src}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    onError={() => setFailed(src)}
                />
            ) : (
                <Fallback style={{ width: '100%', height: '100%', opacity: 0.7 }} />
            )}
        </Box>
    );
}

/** The part of the connection that knows the hosts */
type HostsSocket = Pick<AdminConnection, 'getCompactHosts'>;

interface HostIconProps {
    socket: HostsSocket;
    /** The host with or without `system.host.` */
    host: string;
    size?: number;
    gap?: number;
}

/**
 * The picture of a host, of which only the name or the ID is known. The connection keeps the list of the hosts, so
 * many of them on a page do not mean many requests
 *
 * @param props properties
 */
export function HostIcon(props: HostIconProps): JSX.Element {
    const { socket, host } = props;
    const [icon, setIcon] = useState<string | undefined>();

    useEffect(() => {
        let active = true;
        const id = host.startsWith('system.host.') ? host : `system.host.${host}`;
        const read = async (): Promise<void> => {
            try {
                const hosts: CompactHost[] = await socket.getCompactHosts();
                if (active) {
                    setIcon(hosts.find(item => item._id === id)?.common?.icon);
                }
            } catch {
                // no rights to read the hosts or no connection: the general icon stays
            }
        };
        void read();
        return () => {
            active = false;
        };
    }, [socket, host]);

    return (
        <EntityIcon
            type="host"
            src={icon}
            size={props.size}
            gap={props.gap}
        />
    );
}

/** Marks the place of `%s` in a translated text */
const MARK = '\u0001';

interface TextWithIconsProps {
    /** Translates the text with the value of its `%s`, e.g. `value => t('Update on %s', value)` */
    text: (value: string) => string;
    /** What stands at the place of `%s` */
    children: React.ReactNode;
}

/**
 * A translated text with icons at the place of its `%s`: the languages put it at different places
 *
 * @param props properties
 */
export function TextWithIcons(props: TextWithIconsProps): JSX.Element {
    const [before, ...after] = props.text(MARK).split(MARK);
    return (
        <>
            {before}
            {props.children}
            {after.join('')}
        </>
    );
}

interface HostListProps {
    /** Without a connection only the names are shown */
    socket?: HostsSocket;
    /** The hosts and what follows their names, e.g. the installed version */
    hosts: { host: string; name?: string; note?: string }[];
}

/**
 * Several hosts in a text, e.g. "nuc (1.2.3), pi (1.2.0)", each with its picture
 *
 * @param props properties
 */
export function HostList(props: HostListProps): JSX.Element {
    const { socket, hosts } = props;
    return (
        <>
            {hosts.map((item, i) => (
                <React.Fragment key={item.host}>
                    {/* the picture stays with its name when the line breaks */}
                    <span style={{ whiteSpace: 'nowrap' }}>
                        {socket ? (
                            <HostIcon
                                socket={socket}
                                host={item.host}
                                size={16}
                                gap={4}
                            />
                        ) : null}
                        {item.name || item.host.replace(/^system\.host\./, '')}
                        {item.note ? ` (${item.note})` : ''}
                        {i < hosts.length - 1 ? ',' : ''}
                    </span>
                    {i < hosts.length - 1 ? ' ' : ''}
                </React.Fragment>
            ))}
        </>
    );
}

/**
 * The house of the system health: the floors with their rooms, in them the devices with a radio or a problem. A line
 * leads from each device to its hub, or through the Zigbee mesh to its router; how it is drawn tells how strong the
 * signal is. The rooms come from the categories (`enum.rooms`), a floor is a room with rooms below it.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    ButtonBase,
    CircularProgress,
    IconButton,
    LinearProgress,
    Paper,
    Stack,
    Tooltip,
    Typography,
} from '@mui/material';
import { Hub, Refresh, Router, Sensors, Wifi, WarningAmber, BatteryAlert } from '@mui/icons-material';
import { DeviceTypeIcon, type AdminConnection } from '@iobroker/gui-components';
import type { Types } from '@iobroker/type-detector';
import { requestHouse } from './api';
import Figure from './Figure';
import {
    findingsByDevice,
    linkCounts,
    lqiLevel,
    meshUplinks,
    nameOf,
    pathToHub,
    PROTOCOLS,
    protocolColor,
    signalLevel,
    signalText,
    usedRouters,
    type House,
    type HouseDevice,
    type HouseHub,
    type Level,
    type MeshAnswer,
    type Protocol,
    type Uplink,
} from './house';
import { openLink, type Item, type Translate } from './messages';
import EntityIcon from '@/components/EntityIcon';

/** The color of a link that is too weak or failed, and of a device that is not reached */
const BAD_COLOR = '#e5484d';

/** How long the zigbee adapter needs at most to build its map of the mesh */
const MESH_BUILD_TIMEOUT = 10 * 60_000;
const MESH_POLL = 15_000;
/** An old zigbee adapter builds the map when it is asked: that takes a while */
const MESH_ASK_TIMEOUT = 5 * 60_000;
const MESH_CACHED_TIMEOUT = 20_000;

/** The space between the rooms, for the lines */
const LANE = 30;

const LEVEL_TITLES: Record<Level, string> = {
    strong: 'Strong',
    okay: 'Okay',
    weak: 'Weak',
    bad: 'Too weak',
    unknown: 'No value',
};

interface MeshState {
    answer?: MeshAnswer;
    loading?: boolean;
    /** The adapter builds a new map since then */
    building?: number;
    error?: string;
}

interface Link {
    from: string;
    /** A device, or a hub with the prefix `hub:` */
    to: string;
    level: Level;
    protocol: Protocol;
    unreachable: boolean;
    /** LQI of the mesh or the signal of the device, as text */
    text: string;
}

interface Props {
    socket: AdminConnection;
    lang: ioBroker.Languages;
    t: Translate;
    /** The findings that count, the ignored ones left out */
    items: Item[];
    /** Mio or Iobix sits on the roof, else nobody */
    figure: boolean;
    /** When the last deep check ran: the house is read again after each one, e.g. after admin restarted */
    checkedAt?: number;
}

/** Whether the adapter keeps its map: since 3.0 it gives the last one at once and builds a new one on request */
function keepsMap(hub: HouseHub): boolean {
    return parseInt(hub.version || '0', 10) >= 3;
}

/** `sendTo` with a timeout: an adapter that does not run never answers */
function sendWithTimeout<T>(
    socket: AdminConnection,
    instance: string,
    command: string,
    data: unknown,
    ms: number,
): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), ms);
        socket.sendTo(instance, command, data).then(
            (answer: T) => {
                clearTimeout(timer);
                resolve(answer);
            },
            (error: unknown) => {
                clearTimeout(timer);
                reject(error instanceof Error ? error : new Error(String(error)));
            },
        );
    });
}

/** A path through the points with round corners */
function roundedPath(points: [number, number][], radius = 6): string {
    const clean = points.filter((point, i) => !i || point[0] !== points[i - 1][0] || point[1] !== points[i - 1][1]);
    if (clean.length < 2) {
        return '';
    }
    let d = `M${clean[0][0]},${clean[0][1]}`;
    for (let i = 1; i < clean.length - 1; i++) {
        const [px, py] = clean[i - 1];
        const [x, y] = clean[i];
        const [nx, ny] = clean[i + 1];
        const r = Math.min(radius, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
        const ax = x - Math.sign(x - px) * r;
        const ay = y - Math.sign(y - py) * r;
        const bx = x + Math.sign(nx - x) * r;
        const by = y + Math.sign(ny - y) * r;
        d += ` L${ax},${ay} Q${x},${y} ${bx},${by}`;
    }
    const last = clean[clean.length - 1];
    return `${d} L${last[0]},${last[1]}`;
}

/** The stroke of a line by its level */
function strokeOf(link: Pick<Link, 'level' | 'protocol' | 'unreachable'>): React.SVGProps<SVGPathElement> {
    if (link.unreachable || link.level === 'bad') {
        return { stroke: BAD_COLOR, strokeWidth: 2, strokeDasharray: '6 4' };
    }
    const stroke = protocolColor(link.protocol);
    switch (link.level) {
        case 'strong':
            return { stroke, strokeWidth: 2.6 };
        case 'okay':
            return { stroke, strokeWidth: 1.4 };
        case 'weak':
            return { stroke, strokeWidth: 2, strokeDasharray: '0.5 5', strokeLinecap: 'round' };
        default:
            return { stroke, strokeWidth: 1, strokeOpacity: 0.45 };
    }
}

/** The picture of a device: its own icon, else one for what it is, else one for its radio */
function DevicePicture({ device }: { device: HouseDevice }): React.JSX.Element {
    const [broken, setBroken] = useState(false);
    if (device.icon && !broken) {
        return (
            <Box
                component="img"
                src={device.icon}
                alt=""
                onError={() => setBroken(true)}
                sx={{ width: 22, height: 22, objectFit: 'contain' }}
            />
        );
    }
    if (device.kind) {
        return (
            <DeviceTypeIcon
                type={device.kind as Types}
                style={{ width: 20, height: 20 }}
            />
        );
    }
    return device.protocol === 'wlan' ? <Wifi sx={{ fontSize: 20 }} /> : <Sensors sx={{ fontSize: 20 }} />;
}

function HubPicture({ hub, size }: { hub: HouseHub; size: number }): React.JSX.Element {
    const [broken, setBroken] = useState(false);
    if (hub.icon && !broken) {
        return (
            <Box
                component="img"
                src={hub.icon}
                alt=""
                onError={() => setBroken(true)}
                sx={{ width: size, height: size, objectFit: 'contain' }}
            />
        );
    }
    return hub.protocol === 'wlan' ? <Router sx={{ fontSize: size }} /> : <Hub sx={{ fontSize: size }} />;
}

/** A small line for the legend */
function LegendLine({ link }: { link: Pick<Link, 'level' | 'protocol' | 'unreachable'> }): React.JSX.Element {
    return (
        <svg
            width="34"
            height="12"
            aria-hidden="true"
        >
            <path
                d="M2,6 L32,6"
                fill="none"
                {...strokeOf(link)}
            />
            {link.unreachable ? (
                <path
                    d="M13,2 L21,10 M21,2 L13,10"
                    stroke={BAD_COLOR}
                    strokeWidth="2"
                />
            ) : null}
        </svg>
    );
}

export default function HouseView({ socket, lang, t, items, figure, checkedAt }: Props): React.JSX.Element {
    const [house, setHouse] = useState<House | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [reload, setReload] = useState(0);
    const [values, setValues] = useState<Record<string, unknown>>({});
    const [meshes, setMeshes] = useState<Record<string, MeshState>>({});
    const [hidden, setHidden] = useState<Protocol[]>([]);
    const [hover, setHover] = useState<string | null>(null);
    const [paths, setPaths] = useState<{ key: string; d: string; x?: [number, number]; link: Link }[]>([]);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const container = useRef<HTMLDivElement>(null);
    const elements = useRef(new Map<string, HTMLElement>());
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        setLoading(true);
        setError('');
        requestHouse(socket)
            .then(result => {
                if (mounted.current) {
                    setHouse(result);
                }
            })
            .catch((e: unknown) => {
                if (mounted.current) {
                    setError(e instanceof Error ? e.message : String(e));
                }
            })
            .finally(() => {
                if (mounted.current) {
                    setLoading(false);
                }
            });
    }, [socket, reload, checkedAt]);

    // the signals live
    useEffect(() => {
        const ids = (house?.devices || []).map(device => device.signal).filter(Boolean) as string[];
        if (!ids.length) {
            return;
        }
        const onState: ioBroker.StateChangeHandler = (id, state) => {
            setValues(old => (old[id] === state?.val ? old : { ...old, [id]: state?.val }));
        };
        void socket.subscribeState(ids, onState).catch(() => {});
        return () => socket.unsubscribeState(ids, onState);
    }, [socket, house]);

    const zigbeeHubs = useMemo(() => (house?.hubs || []).filter(hub => hub.adapter === 'zigbee'), [house]);

    const askMesh = useCallback(
        async (hub: HouseHub, rebuild: boolean, quiet = false): Promise<void> => {
            setMeshes(old => ({ ...old, [hub.id]: { ...old[hub.id], loading: true, error: undefined } }));
            try {
                const cached = keepsMap(hub);
                let answer = await sendWithTimeout<MeshAnswer>(
                    socket,
                    hub.id,
                    'getMap',
                    rebuild && cached ? { rebuild: true } : {},
                    cached ? MESH_CACHED_TIMEOUT : MESH_ASK_TIMEOUT,
                );
                // asked for: an adapter that has no map yet is asked to make one
                if (cached && !rebuild && !quiet && answer && !answer.lqis?.length) {
                    rebuild = true;
                    answer = await sendWithTimeout<MeshAnswer>(
                        socket,
                        hub.id,
                        'getMap',
                        { rebuild: true },
                        MESH_CACHED_TIMEOUT,
                    );
                }
                if (!mounted.current) {
                    return;
                }
                setMeshes(old => ({
                    ...old,
                    [hub.id]: {
                        answer: answer?.lqis ? answer : old[hub.id]?.answer,
                        loading: false,
                        building: rebuild && cached ? Date.now() : undefined,
                    },
                }));
            } catch (e: unknown) {
                if (mounted.current) {
                    const message = e instanceof Error ? e.message : String(e);
                    setMeshes(old => ({
                        ...old,
                        [hub.id]: {
                            ...old[hub.id],
                            loading: false,
                            building: undefined,
                            // asked by itself on opening: an adapter that does not run is no news here
                            error: quiet
                                ? undefined
                                : message === 'timeout'
                                  ? t('The adapter does not answer')
                                  : message,
                        },
                    }));
                }
            }
        },
        [socket, t],
    );

    // the map that the zigbee adapter keeps; an old adapter would build it now, so it is only asked on request
    useEffect(() => {
        zigbeeHubs.filter(keepsMap).forEach(hub => void askMesh(hub, false, true));
    }, [zigbeeHubs, askMesh]);

    // while the adapter builds a new map: ask until it has a newer one
    useEffect(() => {
        const building = Object.entries(meshes).filter(([, mesh]) => mesh.building && !mesh.loading);
        if (!building.length) {
            return;
        }
        const timer = setTimeout(() => {
            for (const [hubId, mesh] of building) {
                const hub = zigbeeHubs.find(item => item.id === hubId);
                if (!hub) {
                    continue;
                }
                if (Date.now() - (mesh.building || 0) > MESH_BUILD_TIMEOUT) {
                    setMeshes(old => ({ ...old, [hubId]: { ...old[hubId], building: undefined } }));
                    continue;
                }
                sendWithTimeout<MeshAnswer>(socket, hubId, 'getMap', {}, MESH_CACHED_TIMEOUT)
                    .then(answer => {
                        if (!mounted.current) {
                            return;
                        }
                        setMeshes(old => {
                            const before = old[hubId]?.answer?.timestamp || 0;
                            const newer = !!answer?.lqis && (answer.timestamp || 0) > before;
                            return {
                                ...old,
                                [hubId]: {
                                    ...old[hubId],
                                    answer: newer ? answer : old[hubId]?.answer,
                                    building: newer ? undefined : old[hubId]?.building,
                                },
                            };
                        });
                    })
                    .catch(() => {});
            }
        }, MESH_POLL);
        return () => clearTimeout(timer);
    }, [meshes, zigbeeHubs, socket]);

    const deviceIds = useMemo(() => (house?.devices || []).map(device => device.id), [house]);
    const problems = useMemo(() => findingsByDevice(items, deviceIds), [items, deviceIds]);

    // the ways through the mesh, by device
    const uplinks = useMemo(() => {
        const all = new Map<string, Uplink>();
        const known = new Set(deviceIds);
        for (const hub of zigbeeHubs) {
            const entries = meshes[hub.id]?.answer?.lqis;
            if (entries?.length) {
                for (const [id, link] of meshUplinks(hub.id, entries, known)) {
                    all.set(id, link);
                }
            }
        }
        return all;
    }, [zigbeeHubs, meshes, deviceIds]);
    const hubIds = useMemo(() => new Set((house?.hubs || []).map(hub => hub.id)), [house]);
    const routers = useMemo(() => usedRouters(uplinks, hubIds), [uplinks, hubIds]);

    const links = useMemo((): Link[] => {
        if (!house) {
            return [];
        }
        return house.devices
            .filter(device => !hidden.includes(device.protocol))
            .map((device): Link => {
                const unreachable = !!problems.get(device.id)?.some(item => item.check === 'unreachable');
                const uplink = uplinks.get(device.id);
                if (uplink) {
                    return {
                        from: device.id,
                        to: hubIds.has(uplink.to) ? `hub:${uplink.to}` : uplink.to,
                        level: lqiLevel(uplink.lqi),
                        protocol: device.protocol,
                        unreachable,
                        text: `LQI ${uplink.lqi}`,
                    };
                }
                const value = device.signal ? values[device.signal] : undefined;
                return {
                    from: device.id,
                    to: `hub:${device.hub}`,
                    level: device.signal ? signalLevel(device.signal, device.signalCommon, value) : 'unknown',
                    protocol: device.protocol,
                    unreachable,
                    text: device.signal ? signalText(device.signal, device.signalCommon, value) : '',
                };
            });
    }, [house, hidden, problems, uplinks, values, hubIds]);

    const linkOf = useMemo(() => new Map(links.map(link => [link.from, link])), [links]);

    // what the hovered device passes on its way to the hub
    const highlighted = useMemo(() => {
        if (!hover || !house) {
            return null;
        }
        const device = house.devices.find(item => item.id === hover);
        if (!device) {
            return null;
        }
        const chain = new Set([hover, ...pathToHub(hover, uplinks, device.hub)]);
        // the devices that go through a hovered router
        for (const [id, link] of linkOf) {
            if (link.to === hover) {
                chain.add(id);
            }
        }
        return chain;
    }, [hover, house, uplinks, linkOf]);

    const register = useCallback(
        (key: string) =>
            (element: HTMLElement | null): void => {
                if (element) {
                    elements.current.set(key, element);
                } else {
                    elements.current.delete(key);
                }
            },
        [],
    );

    // the lines along the gaps between the rooms, after the layout
    const layout = useCallback((): void => {
        const box = container.current;
        if (!box) {
            return;
        }
        const origin = box.getBoundingClientRect();
        const rect = (key: string): DOMRect | null => {
            const element = elements.current.get(key);
            if (!element) {
                return null;
            }
            const r = element.getBoundingClientRect();
            return new DOMRect(r.left - origin.left, r.top - origin.top, r.width, r.height);
        };
        const rooms = rect('rooms');
        const hubsColumn = rect('hubs');
        // on a narrow screen the hubs are below the rooms: no lines then
        if (!rooms || !hubsColumn || hubsColumn.x < rooms.x + rooms.width) {
            setPaths([]);
            setSize({ width: box.scrollWidth, height: box.scrollHeight });
            return;
        }
        const roomOf = new Map((house?.devices || []).map(device => [device.id, device.room || '']));
        const hubRoom = new Map((house?.hubs || []).map(hub => [hub.id, hub.room || '']));
        const result: { key: string; d: string; x?: [number, number]; link: Link }[] = [];
        links.forEach((link, i) => {
            const source = rect(`device:${link.from}`);
            const target = rect(link.to.startsWith('hub:') ? link.to : `device:${link.to}`);
            const sourceRoom = rect(`room:${roomOf.get(link.from) || ''}`);
            if (!source || !target || !sourceRoom) {
                return;
            }
            const offset = (i % 7) * 3;
            const sx = source.x + source.width / 2;
            const sy = source.y + source.height;
            const laneS = sourceRoom.y + sourceRoom.height + 6 + offset;
            const targetId = link.to.startsWith('hub:') ? link.to.slice(4) : link.to;
            const targetRoomId = link.to.startsWith('hub:') ? hubRoom.get(targetId) : roomOf.get(targetId);
            const targetRoom = targetRoomId !== undefined ? rect(`room:${targetRoomId}`) : null;
            let points: [number, number][];
            if (link.to.startsWith('hub:') && !targetRoomId) {
                // a hub in the column on the right
                const trunk = hubsColumn.x - 8 - offset;
                const ty = target.y + target.height / 2;
                points = [
                    [sx, sy],
                    [sx, laneS],
                    [trunk, laneS],
                    [trunk, ty],
                    [target.x, ty],
                ];
            } else if (targetRoom) {
                const tx = target.x + target.width / 2;
                const ty = target.y + target.height;
                const laneT = targetRoom.y + targetRoom.height + 6 + offset;
                if (Math.abs(laneT - laneS) < 1) {
                    points = [
                        [sx, sy],
                        [sx, laneS],
                        [tx, laneS],
                        [tx, ty],
                    ];
                } else {
                    // along the wall on the left to the row of the other room
                    const trunk = rooms.x - 8 - offset;
                    points = [
                        [sx, sy],
                        [sx, laneS],
                        [trunk, laneS],
                        [trunk, laneT],
                        [tx, laneT],
                        [tx, ty],
                    ];
                }
            } else {
                return;
            }
            result.push({
                key: link.from,
                d: roundedPath(points),
                x: link.unreachable ? [sx, sy + 9] : undefined,
                link,
            });
        });
        setPaths(result);
        setSize({ width: box.scrollWidth, height: box.scrollHeight });
    }, [links, house]);

    useLayoutEffect(() => {
        layout();
    }, [layout, routers]);

    useEffect(() => {
        const box = container.current;
        if (!box || typeof ResizeObserver === 'undefined') {
            return;
        }
        const observer = new ResizeObserver(() => layout());
        observer.observe(box);
        return () => observer.disconnect();
    }, [layout]);

    const devicesByRoom = useMemo(() => {
        const map = new Map<string, HouseDevice[]>();
        for (const device of house?.devices || []) {
            const room = device.room || '';
            map.set(room, [...(map.get(room) || []), device]);
        }
        return map;
    }, [house]);

    const protocols = useMemo(
        () => PROTOCOLS.filter(item => house?.devices.some(device => device.protocol === item.protocol)),
        [house],
    );

    const counts = useMemo(() => linkCounts(house?.devices.length || 0, links), [house, links]);

    if (loading && !house) {
        return (
            <Paper sx={{ p: 3, borderRadius: 4 }}>
                <LinearProgress />
                <Typography
                    sx={{ mt: 2 }}
                    color="text.secondary"
                >
                    {t('Reading the house...')}
                </Typography>
            </Paper>
        );
    }
    if (error && !house) {
        return (
            <Alert
                severity="error"
                action={
                    <Button
                        color="inherit"
                        onClick={() => setReload(reload + 1)}
                    >
                        {t('Try again')}
                    </Button>
                }
            >
                {t('The house could not be read: %s', error)}
            </Alert>
        );
    }
    if (!house?.devices.length) {
        return <Alert severity="info">{t('No devices with a radio or a problem were found')}</Alert>;
    }

    const nameOfDevice = (id: string): string => {
        const device = house.devices.find(item => item.id === id);
        return device ? nameOf(device.name, lang, id.split('.').pop()) : id;
    };
    const hubTitle = (hub: HouseHub): string => (hub.protocol === 'wlan' ? t('WLAN') : hub.id);
    /** The names of the radios are names, only the general ones are translated */
    const protocolName = (protocol: Protocol): string =>
        protocol === 'wlan'
            ? t('WLAN')
            : protocol === 'radio'
              ? t('Radio')
              : protocol === 'other'
                ? t('Other')
                : PROTOCOLS.find(item => item.protocol === protocol)?.name || protocol;

    const renderDevice = (device: HouseDevice): React.JSX.Element => {
        const link = linkOf.get(device.id);
        const found = problems.get(device.id) || [];
        const unreachable = found.some(item => item.check === 'unreachable');
        const battery = found.some(item => item.check === 'lowBattery');
        const other = found.filter(item => item.check !== 'unreachable' && item.check !== 'lowBattery');
        const color = protocolColor(device.protocol);
        const isRouter = routers.has(device.id);
        const dimmed = !!highlighted && !highlighted.has(device.id);
        const uplink = uplinks.get(device.id);
        const via = uplink && !hubIds.has(uplink.to) ? nameOfDevice(uplink.to) : '';
        const title = (
            <Box sx={{ p: 0.5 }}>
                <Typography
                    variant="subtitle2"
                    component="div"
                >
                    {nameOf(device.name, lang, device.id)}
                </Typography>
                <Typography
                    variant="caption"
                    component="div"
                    sx={{ fontFamily: 'monospace', opacity: 0.8 }}
                >
                    {device.id}
                </Typography>
                <Typography
                    variant="caption"
                    component="div"
                >
                    {protocolName(device.protocol)}
                    {' · '}
                    {device.instance}
                    {isRouter ? ` · ${t('Router of the mesh')}` : ''}
                </Typography>
                {device.roomFrom ? (
                    <Typography
                        variant="caption"
                        component="div"
                        sx={{ fontStyle: 'italic' }}
                    >
                        {t('Room guessed from the alias %s', device.roomFrom)}
                    </Typography>
                ) : null}
                {link ? (
                    <Typography
                        variant="caption"
                        component="div"
                    >
                        {t('Signal: %s', `${t(LEVEL_TITLES[link.level])}${link.text ? ` (${link.text})` : ''}`)}
                    </Typography>
                ) : null}
                {via ? (
                    <Typography
                        variant="caption"
                        component="div"
                    >
                        {t('Through %s', via)}
                    </Typography>
                ) : null}
                {found.map(item => (
                    <Typography
                        key={item.id}
                        variant="caption"
                        component="div"
                        sx={{ color: 'warning.light', mt: 0.25 }}
                    >
                        {item.message}
                    </Typography>
                ))}
            </Box>
        );
        return (
            <Tooltip
                key={device.id}
                title={title}
                arrow
            >
                <ButtonBase
                    ref={register(`device:${device.id}`)}
                    aria-label={nameOf(device.name, lang, device.id)}
                    data-device={device.id}
                    onMouseEnter={() => setHover(device.id)}
                    onMouseLeave={() => setHover(old => (old === device.id ? null : old))}
                    onFocus={() => setHover(device.id)}
                    onBlur={() => setHover(old => (old === device.id ? null : old))}
                    onClick={() => openLink(`#tab-objects/select/${encodeURIComponent(device.id)}`)}
                    sx={{
                        position: 'relative',
                        width: 36,
                        height: 36,
                        borderRadius: '10px',
                        bgcolor: 'background.default',
                        border: `2px ${unreachable ? 'dashed' : 'solid'} ${unreachable ? BAD_COLOR : color}`,
                        boxShadow: isRouter ? `0 0 0 3px ${color}55, 0 0 10px ${color}88` : undefined,
                        opacity: dimmed ? 0.35 : hidden.includes(device.protocol) ? 0.5 : 1,
                        transition: 'opacity 0.15s',
                        color: 'text.primary',
                        zIndex: 1,
                    }}
                >
                    <DevicePicture device={device} />
                    {unreachable ? (
                        <Box
                            component="span"
                            sx={{
                                position: 'absolute',
                                right: -7,
                                top: -7,
                                width: 14,
                                height: 14,
                                borderRadius: '50%',
                                bgcolor: BAD_COLOR,
                                color: '#fff',
                                fontSize: 11,
                                lineHeight: '14px',
                                fontWeight: 700,
                            }}
                        >
                            ×
                        </Box>
                    ) : battery || other.length ? (
                        <Box
                            component="span"
                            sx={{
                                position: 'absolute',
                                right: -8,
                                top: -8,
                                lineHeight: 0,
                                borderRadius: '50%',
                                bgcolor: 'background.paper',
                                color: 'warning.main',
                            }}
                        >
                            {battery ? <BatteryAlert sx={{ fontSize: 16 }} /> : <WarningAmber sx={{ fontSize: 16 }} />}
                        </Box>
                    ) : null}
                </ButtonBase>
            </Tooltip>
        );
    };

    const renderHub = (hub: HouseHub): React.JSX.Element => {
        const mesh = meshes[hub.id];
        const devices = house.devices.filter(device => device.hub === hub.id);
        const color = protocolColor(hub.protocol);
        return (
            <Paper
                key={hub.id}
                variant="outlined"
                sx={{
                    p: 1.25,
                    borderRadius: 3,
                    borderColor: color,
                    borderWidth: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.75,
                    alignItems: 'stretch',
                }}
            >
                <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center' }}
                >
                    <Box
                        // a hub in a room is drawn there: the lines lead to it
                        ref={hub.room ? undefined : register(`hub:${hub.id}`)}
                        sx={{
                            width: 40,
                            height: 40,
                            borderRadius: '50%',
                            border: `3px double ${color}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            bgcolor: 'background.default',
                            flexShrink: 0,
                            zIndex: 1,
                        }}
                    >
                        <HubPicture
                            hub={hub}
                            size={24}
                        />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                        <Typography
                            variant="body2"
                            sx={{ fontWeight: 600 }}
                            noWrap
                        >
                            {hubTitle(hub)}
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            component="div"
                        >
                            {t('Devices: %s', String(devices.length))}
                        </Typography>
                    </Box>
                </Stack>
                {hub.adapter === 'zigbee' ? (
                    <Box>
                        {mesh?.answer?.lqis ? (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                component="div"
                            >
                                {mesh.answer.timestamp
                                    ? t(
                                          'Mesh of %s',
                                          new Date(mesh.answer.timestamp).toLocaleString(lang, {
                                              dateStyle: 'short',
                                              timeStyle: 'short',
                                          }),
                                      )
                                    : t('Mesh read')}
                            </Typography>
                        ) : null}
                        {mesh?.building ? (
                            <Stack
                                direction="row"
                                spacing={1}
                                sx={{ alignItems: 'center' }}
                            >
                                <CircularProgress size={12} />
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                >
                                    {t('The adapter asks the routers, this takes some minutes')}
                                </Typography>
                            </Stack>
                        ) : (
                            // the mesh comes into the house, not into a map of its own: the tooltip says so
                            <Tooltip
                                title={t(
                                    'Asks the Zigbee adapter for the ways through its routers. They are drawn as lines in the house and named in the tooltips of the devices, there is no map of its own.',
                                )}
                            >
                                <span>
                                    <Button
                                        size="small"
                                        variant="text"
                                        disabled={mesh?.loading}
                                        startIcon={mesh?.loading ? <CircularProgress size={12} /> : <Refresh />}
                                        onClick={() => void askMesh(hub, !!mesh?.answer?.lqis)}
                                        sx={{ px: 0.5 }}
                                    >
                                        {mesh?.answer?.lqis ? t('Ask the mesh again') : t('Load the mesh')}
                                    </Button>
                                </span>
                            </Tooltip>
                        )}
                        {mesh?.error ? (
                            <Typography
                                variant="caption"
                                color="error"
                                component="div"
                            >
                                {t('The mesh could not be read: %s', mesh.error)}
                            </Typography>
                        ) : null}
                    </Box>
                ) : null}
            </Paper>
        );
    };

    const renderRoom = (roomId: string, name: string, icon?: string): React.JSX.Element | null => {
        const devices = (devicesByRoom.get(roomId) || []).sort((a, b) =>
            nameOf(a.name, lang, a.id).localeCompare(nameOf(b.name, lang, b.id)),
        );
        const roomHubs = house.hubs.filter(hub => roomId && hub.room === roomId);
        if (!devices.length && !roomHubs.length) {
            return null;
        }
        return (
            <Paper
                key={roomId || '-'}
                ref={register(`room:${roomId}`)}
                variant="outlined"
                sx={{ p: 1.25, borderRadius: 3, bgcolor: 'background.paper' }}
            >
                <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center', mb: 1 }}
                >
                    {icon ? (
                        <Box
                            component="img"
                            src={icon}
                            alt=""
                            sx={{ width: 20, height: 20, objectFit: 'contain' }}
                        />
                    ) : null}
                    <Typography
                        variant="subtitle2"
                        sx={{ flex: 1, minWidth: 0 }}
                        noWrap
                    >
                        {name}
                    </Typography>
                    <Typography
                        variant="subtitle2"
                        color="text.secondary"
                    >
                        {devices.length || ''}
                    </Typography>
                </Stack>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
                    {roomHubs.map(hub => (
                        <Tooltip
                            key={hub.id}
                            title={hubTitle(hub)}
                        >
                            <Box
                                ref={register(`hub:${hub.id}`)}
                                sx={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: '50%',
                                    border: `3px double ${protocolColor(hub.protocol)}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    bgcolor: 'background.default',
                                    zIndex: 1,
                                }}
                            >
                                <HubPicture
                                    hub={hub}
                                    size={20}
                                />
                            </Box>
                        </Tooltip>
                    ))}
                    {devices.map(renderDevice)}
                </Box>
            </Paper>
        );
    };

    const showFloors = house.floors.some(floor => floor.id);
    const guessedCount = house.devices.filter(device => device.roomFrom).length;
    const floorRows: {
        id: string;
        label: string;
        icon?: string;
        count: number;
        rooms: (React.JSX.Element | null)[];
    }[] = house.floors.map(floor => {
        const rooms = house.rooms.filter(room => room.floor === floor.id);
        return {
            id: floor.id || '-',
            label: floor.id ? nameOf(floor.name, lang, floor.id) : t('Other rooms'),
            icon: floor.icon,
            count: house.devices.filter(device => rooms.some(room => room.id === device.room)).length,
            rooms: rooms.map(room => renderRoom(room.id, nameOf(room.name, lang, room.id), room.icon)),
        };
    });
    if (devicesByRoom.get('')?.length) {
        floorRows.push({
            id: '',
            label: t('Without a room'),
            count: devicesByRoom.get('')!.length,
            rooms: [renderRoom('', t('Without a room'))],
        });
    }

    return (
        <Paper sx={{ p: { xs: 1.5, sm: 2.5 }, borderRadius: 4 }}>
            <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 1 }}
            >
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ flex: 1 }}
                >
                    {t(
                        '%s devices with a radio or a problem, %s with a weak signal (%s too weak), %s not reached',
                        String(counts.all),
                        String(counts.weak),
                        String(counts.tooWeak),
                        String(counts.unreachable),
                    )}
                </Typography>
                <Tooltip title={t('Read the house again')}>
                    <span>
                        <IconButton
                            size="small"
                            disabled={loading}
                            onClick={() => setReload(reload + 1)}
                            aria-label={t('Read the house again')}
                        >
                            {loading ? <CircularProgress size={18} /> : <Refresh />}
                        </IconButton>
                    </span>
                </Tooltip>
            </Stack>
            <Box
                ref={container}
                sx={{ position: 'relative', overflowX: 'auto' }}
            >
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: {
                            xs: '1fr',
                            md: `${showFloors ? '110px ' : ''}minmax(0, 1fr) 210px`,
                        },
                        columnGap: `${LANE}px`,
                        minWidth: { md: 760 },
                    }}
                >
                    {/* the roof over the rooms, and who lives there on its top */}
                    {showFloors ? <Box sx={{ display: { xs: 'none', md: 'block' } }} /> : null}
                    <Box sx={{ position: 'relative', height: figure ? 96 : 56 }}>
                        <svg
                            viewBox="0 0 100 20"
                            preserveAspectRatio="none"
                            style={{
                                position: 'absolute',
                                left: -12,
                                bottom: 0,
                                width: 'calc(100% + 24px)',
                                height: 40,
                            }}
                            aria-hidden="true"
                        >
                            <path
                                d="M0,20 L50,2 L100,20"
                                fill="none"
                                stroke="currentColor"
                                strokeOpacity="0.35"
                                strokeWidth="1.5"
                                vectorEffect="non-scaling-stroke"
                            />
                        </svg>
                        {figure ? (
                            <Box
                                sx={{
                                    position: 'absolute',
                                    left: '50%',
                                    bottom: 26,
                                    width: 76,
                                    transform: 'translateX(-50%)',
                                }}
                            >
                                <Figure pose="sitting" />
                            </Box>
                        ) : null}
                    </Box>
                    <Box sx={{ display: { xs: 'none', md: 'block' } }} />

                    {floorRows.map((row, i) => [
                        showFloors ? (
                            <Box
                                key={`label-${row.id}`}
                                sx={{ display: { xs: 'none', md: 'block' }, textAlign: 'right', pt: 2 }}
                            >
                                <Typography
                                    variant="overline"
                                    sx={{ lineHeight: 1.2, display: 'block', letterSpacing: 1.5 }}
                                >
                                    {row.icon ? (
                                        <EntityIcon
                                            type="enum"
                                            src={row.icon}
                                            gap={6}
                                        />
                                    ) : null}
                                    {row.label}
                                </Typography>
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                >
                                    {t('Devices: %s', String(row.count))}
                                </Typography>
                            </Box>
                        ) : null,
                        <Box
                            key={`rooms-${row.id}`}
                            ref={i === 0 ? register('rooms') : undefined}
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                                gap: `${LANE}px`,
                                alignItems: 'start',
                                alignContent: 'start',
                                borderLeft: { md: '1.5px solid' },
                                borderRight: { md: '1.5px solid' },
                                borderColor: { md: 'divider' },
                                px: { md: `${LANE / 2}px` },
                                pt: i === 0 ? 0 : `${LANE / 2}px`,
                                pb: `${LANE / 2}px`,
                                // the floors are separated by a ceiling
                                borderTop: i ? { md: '1px dashed' } : undefined,
                                borderTopColor: { md: 'divider' },
                            }}
                        >
                            {row.rooms}
                        </Box>,
                        i === 0 ? (
                            <Stack
                                key="hubs"
                                ref={register('hubs')}
                                spacing={1.25}
                                sx={{
                                    gridColumn: { md: showFloors ? 3 : 2 },
                                    gridRow: { md: `2 / span ${floorRows.length}` },
                                    mt: { xs: 2, md: 0 },
                                    alignSelf: 'start',
                                }}
                            >
                                <Typography
                                    variant="overline"
                                    color="text.secondary"
                                    sx={{ lineHeight: 1.2 }}
                                >
                                    {t('Hubs')}
                                </Typography>
                                {house.hubs.map(hub => renderHub(hub))}
                            </Stack>
                        ) : null,
                    ])}
                </Box>

                <svg
                    width={size.width}
                    height={size.height}
                    style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
                    aria-hidden="true"
                >
                    {paths.map(path => {
                        const dim = !!highlighted && !highlighted.has(path.key);
                        return (
                            <g
                                key={path.key}
                                opacity={dim ? 0.12 : 1}
                            >
                                <path
                                    d={path.d}
                                    fill="none"
                                    {...strokeOf(path.link)}
                                />
                                {path.x ? (
                                    <path
                                        d={`M${path.x[0] - 4},${path.x[1] - 4} L${path.x[0] + 4},${path.x[1] + 4} M${path.x[0] + 4},${path.x[1] - 4} L${path.x[0] - 4},${path.x[1] + 4}`}
                                        stroke={BAD_COLOR}
                                        strokeWidth="2.2"
                                        strokeLinecap="round"
                                    />
                                ) : null}
                            </g>
                        );
                    })}
                </svg>
            </Box>

            {/* the legend: the lines, and the radios, which switch their lines off and on */}
            <Stack
                direction="row"
                spacing={2}
                useFlexGap
                sx={{ flexWrap: 'wrap', alignItems: 'center', mt: 2, pt: 1.5, borderTop: 1, borderColor: 'divider' }}
            >
                {(['strong', 'okay', 'weak', 'bad', 'unknown'] as Level[]).map(level => (
                    <Stack
                        key={level}
                        direction="row"
                        spacing={0.75}
                        sx={{ alignItems: 'center' }}
                    >
                        <LegendLine link={{ level, protocol: 'zigbee', unreachable: false }} />
                        <Typography variant="caption">{t(LEVEL_TITLES[level])}</Typography>
                    </Stack>
                ))}
                <Stack
                    direction="row"
                    spacing={0.75}
                    sx={{ alignItems: 'center' }}
                >
                    <LegendLine link={{ level: 'bad', protocol: 'zigbee', unreachable: true }} />
                    <Typography variant="caption">{t('Not reached')}</Typography>
                </Stack>
                {/* the house shows a level more than the list of findings: why the numbers differ */}
                <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ width: '100%', order: 1 }}
                >
                    {t(
                        '"Too weak" is what the list of findings reports, when it stays so for an hour. "Weak" is only shown here.',
                    )}
                </Typography>
                {zigbeeHubs.length ? (
                    <Stack
                        direction="row"
                        spacing={0.75}
                        sx={{ alignItems: 'center' }}
                    >
                        <Box
                            sx={{
                                width: 14,
                                height: 14,
                                borderRadius: '4px',
                                border: `2px solid ${protocolColor('zigbee')}`,
                                boxShadow: `0 0 0 2px ${protocolColor('zigbee')}55`,
                            }}
                        />
                        <Typography variant="caption">{t('Router of the mesh')}</Typography>
                    </Stack>
                ) : null}
                <Box sx={{ flex: 1 }} />
                {protocols.map(item => {
                    const off = hidden.includes(item.protocol);
                    return (
                        <ButtonBase
                            key={item.protocol}
                            aria-pressed={!off}
                            title={off ? t('Show the lines') : t('Hide the lines')}
                            onClick={() =>
                                setHidden(off ? hidden.filter(p => p !== item.protocol) : [...hidden, item.protocol])
                            }
                            sx={{ borderRadius: 2, px: 0.75, py: 0.25, gap: 0.75, opacity: off ? 0.45 : 1 }}
                        >
                            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: item.color }} />
                            <Typography variant="caption">{protocolName(item.protocol)}</Typography>
                        </ButtonBase>
                    );
                })}
            </Stack>
            {!house.rooms.length ? (
                <Alert
                    severity="info"
                    sx={{ mt: 2 }}
                >
                    {t(
                        'The devices are in no room yet. Assign them to rooms in the categories, then they are shown there.',
                    )}
                </Alert>
            ) : null}
            {guessedCount ? (
                <Alert
                    severity="info"
                    sx={{ mt: 2 }}
                >
                    {t(
                        '%s devices are in no room themselves: their rooms are guessed from the aliases that point to them. Assign the devices themselves to rooms in the categories to be sure.',
                        String(guessedCount),
                    )}
                </Alert>
            ) : null}
        </Paper>
    );
}

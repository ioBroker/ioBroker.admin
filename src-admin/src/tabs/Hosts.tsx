import React, { Component, type JSX } from 'react';

import { IconButton, Tooltip, InputAdornment, LinearProgress, TextField, Box } from '@mui/material';

import {
    Refresh as RefreshIcon,
    ViewList as ViewListIcon,
    ViewModule as ViewModuleIcon,
    Close as CloseIcon,
} from '@mui/icons-material';

import {
    Utils,
    TabHeader,
    TabContent,
    TabContainer,
    InfoBox,
    type AdminConnection,
    type IobTheme,
    type ThemeType,
    type Translate,
} from '@iobroker/gui-components';

import SlowConnectionWarningDialog, { SlowConnectionWarningDialogClass } from '@/dialogs/SlowConnectionWarningDialog';
import type { HostsWorker, NotificationAnswer, HostAliveEvent, HostEvent } from '@/Workers/HostsWorker';
import type { RepoAdapterObject } from '@/components/Adapters/Utils';
import { blinkClasses } from '@/components/Hosts/HostGeneric';
import { readRepository } from '@/helpers/repository';
import type { RepositoryWorker } from '@/Workers/RepositoryWorker';
import HostCard from '../components/Hosts/HostCard';
// import NewHosts from '../components/Hosts/NewHosts';
import HostRow from '../components/Hosts/HostRow';

const styles: Record<string, any> = {
    grow: {
        flexGrow: 1,
    },
    cards: {
        display: 'flex',
        flexFlow: 'wrap',
        justifyContent: 'center',
    },
    tabHeaderWrapper: {
        height: 30,
        display: 'flex',
        margin: 7,
    },
    tabHeaderFirstItem: {
        width: 306,
        paddingLeft: 30,
        fontSize: 14,
        fontWeight: 600,
        alignSelf: 'center',
    },
    tabHeaderItem: {
        flex: 1,
        fontSize: 14,
        fontWeight: 600,
        alignSelf: 'center',
    },
    tabHeaderItemButton: {
        fontSize: 14,
        fontWeight: 600,
        alignSelf: 'center',
    },
    widthButtons: {
        width: 240,
    },
    tabFlex: {
        display: 'flex',
        flex: 1,
        padding: '0 10px',
    },
    bold: {
        fontWeight: 'bold',
    },
    marginRight: {
        marginRight: 'auto',
    },
    hidden1100: {
        '@media screen and (max-width: 1100px)': {
            display: 'none !important',
        },
    },
    hidden800: {
        '@media screen and (max-width: 800px)': {
            display: 'none !important',
        },
    },
    hidden600: {
        '@media screen and (max-width: 600px)': {
            display: 'none !important',
        },
    },
    jsController: {
        fontSize: 12,
        opacity: 0.4,
        display: 'block',
        whiteSpace: 'nowrap',
    },
    tooltip: {
        pointerEvents: 'none',
    },
};

const wordCache: Record<string, string> = {};

/**
 * Preprocess host data to harmonize information
 *
 * @param hostData Host data from controller
 */
function preprocessHostData(hostData: Record<string, any>): void {
    if (hostData.dockerInformation?.isDocker) {
        let dockerString = hostData.dockerInformation.isOfficial ? 'official image' : 'unofficial image';

        if (hostData.dockerInformation.isOfficial) {
            dockerString += ` - ${hostData.dockerInformation.officialVersion}`;
        }

        hostData.Platform = `${hostData.Platform} (${dockerString})`;
    }

    delete hostData.dockerInformation;
}

interface HostsProps {
    t: Translate;
    expertMode: boolean;
    socket: AdminConnection;
    systemConfig: ioBroker.SystemConfigObject;
    executeCommand: (command: string) => void;
    hostsWorker: HostsWorker;
    /** Tells when the repository changes, e.g. with a new version of js-controller */
    repositoryWorker: RepositoryWorker;
    showAdaptersWarning: (notifications: Record<string, NotificationAnswer>, hostId: string) => void;
    theme: IobTheme;
    noTranslation: boolean;
    toggleTranslation: () => void;
    currentHost: string;
    adminInstance: string;
    onUpdating: (updating: boolean) => void;
    themeType: ThemeType;
    lang: ioBroker.Languages;
}

interface HostsState {
    repository: Record<string, RepoAdapterObject>;
    viewMode: boolean;
    alive: Record<`system.host.${string}`, boolean>;
    hosts: ioBroker.HostObject[];
    hostsData: Record<`system.host.${string}`, Record<string, any> | string>;
    filterText: string;
    showSlowConnectionWarning: boolean;
    readTimeoutMs: number;
}

// every tab should get their data itself from server
export default class Hosts extends Component<HostsProps, HostsState> {
    constructor(props: HostsProps) {
        super(props);

        this.state = {
            viewMode:
                (((window as any)._localStorage as Storage) || window.localStorage).getItem('Hosts.viewMode') ===
                'true',
            alive: {},
            hosts: [],
            repository: {},
            hostsData: {},
            filterText:
                (((window as any)._localStorage as Storage) || window.localStorage).getItem('Hosts.filterText') || '',
            showSlowConnectionWarning: false,
            readTimeoutMs: SlowConnectionWarningDialogClass.getReadTimeoutMs(),
        };
    }

    // cache translations
    t = (word: string, ...args: (string | boolean | number | undefined)[]): string => {
        const used = args.filter((arg): arg is string | boolean | number => arg !== undefined);
        const key = used.length ? `${word} ${used.join(' ')}` : word;
        wordCache[key] ||= this.props.t(word, ...used);

        return wordCache[key];
    };

    componentDidMount(): void {
        void this.readInfo().then(() => {
            this.props.hostsWorker.registerHandler(this.updateHosts);
            this.props.hostsWorker.registerAliveHandler(this.updateHostsAlive);
            this.props.repositoryWorker.registerHandler(this.onRepositoryChanged);
        });
    }

    componentWillUnmount(): void {
        this.props.hostsWorker.unregisterHandler(this.updateHosts);
        this.props.hostsWorker.unregisterAliveHandler(this.updateHostsAlive);
        this.props.repositoryWorker.unregisterHandler(this.onRepositoryChanged);
    }

    /** Only the controller is shown here, the other entries of the repository are not needed */
    readControllerRepository(): Promise<Record<string, RepoAdapterObject>> {
        return readRepository(
            this.props.socket,
            this.props.currentHost,
            { update: false, lang: this.props.lang, adapters: ['js-controller'] },
            false,
            this.state.readTimeoutMs,
        ) as unknown as Promise<Record<string, RepoAdapterObject>>;
    }

    /** E.g. after `iobroker update`: the hosts show whether a newer js-controller is there */
    onRepositoryChanged = (): void => {
        this.readControllerRepository()
            .then(repository => this.setState({ repository }))
            .catch((e: unknown) => console.warn(`Cannot read the repository: ${e as Error}`));
    };

    /**
     * The information of one running host, or the error text if it does not answer
     *
     * @param hostId the host, e.g. `system.host.MSI`
     * @param update read it anew instead of from the cache of the connection, e.g. after the host restarted
     */
    readHostData(hostId: `system.host.${string}`, update?: boolean): Promise<Record<string, any> | string> {
        return this.props.socket.getHostInfo(hostId, update, this.state.readTimeoutMs).then(
            (data: Record<string, any>) => {
                preprocessHostData(data);
                return data;
            },
            (error: unknown) => {
                console.error(`Cannot get getHostInfo: ${error as string}`);
                if (String(error).includes('timeout')) {
                    this.setState({ showSlowConnectionWarning: true });
                }
                return String(error);
            },
        );
    }

    /**
     * Read the information of the hosts that came online or were added and drop it of the ones that went
     * offline: it is read once when the tab opens, and without this a host that starts later stays "offline"
     *
     * @param hostIds the hosts whose alive state changed
     */
    refreshHostsData(hostIds: `system.host.${string}`[]): void {
        for (const hostId of hostIds) {
            if (!this.state.alive[hostId]) {
                if (this.state.hostsData[hostId] !== 'offline') {
                    this.setState(prev => ({ hostsData: { ...prev.hostsData, [hostId]: 'offline' } }));
                }
                continue;
            }
            // a restart may have brought e.g. a new version or Node.js
            void this.readHostData(hostId, true).then(data => {
                // it may have gone offline again in the meantime
                if (this.state.alive[hostId]) {
                    this.setState(prev => ({ hostsData: { ...prev.hostsData, [hostId]: data } }));
                }
            });
        }
    }

    getHostsData(
        hosts: ioBroker.HostObject[],
        _alive: Record<string, boolean>,
    ): Promise<Record<string, Record<string, any> | string>> {
        const promises: Promise<{ id: `system.host.${string}`; data: Record<string, any> | string }>[] = [];

        for (let h = 0; h < hosts.length; h++) {
            const id = hosts[h]._id;
            promises.push(
                _alive[id]
                    ? this.readHostData(id).then(data => ({ id, data }))
                    : Promise.resolve({ id, data: 'offline' }),
            );
        }

        return Promise.all(promises).then(results => {
            const _hostsData: Record<string, Record<string, any> | string> = {};
            results.forEach(res => (_hostsData[res.id] = res.data));
            return _hostsData;
        });
    }

    async readInfo(): Promise<void> {
        try {
            const hosts: ioBroker.HostObject[] = await this.props.socket.getHosts(true);
            const repository = await this.readControllerRepository();
            const alive = JSON.parse(JSON.stringify(this.state.alive));

            for (let h = 0; h < hosts.length; h++) {
                const aliveValue = await this.props.socket.getState(`${hosts[h]._id}.alive`);
                alive[hosts[h]._id] = !aliveValue ? false : !!aliveValue.val;
            }

            const hostsData = await this.getHostsData(hosts, alive);
            const newState: Partial<HostsState> = {
                alive,
                hosts,
                hostsData,
                repository,
            };
            if (this.state.filterText && hosts.length <= 2) {
                newState.filterText = '';
            }
            this.setState(newState as HostsState);
        } catch (e: unknown) {
            window.alert(`Cannot getRepository: ${e as Error}`);
            if ((e as Error).toString().includes('timeout')) {
                this.setState({ showSlowConnectionWarning: true });
            }
        }
    }

    updateHosts = (events: HostEvent[]): void => {
        const hosts: ioBroker.HostObject[] = JSON.parse(JSON.stringify(this.state.hosts));
        const alive: Record<`system.host.${string}`, boolean> = JSON.parse(JSON.stringify(this.state.alive));
        const added: `system.host.${string}`[] = [];

        void Promise.all(
            events.map(async event => {
                const elementIndex = hosts.findIndex(host => host._id === event.id);
                if (elementIndex !== -1) {
                    if (event.obj) {
                        // updated
                        hosts[elementIndex] = event.obj;
                    } else {
                        // deleted
                        hosts.splice(elementIndex, 1);
                    }
                } else {
                    const state = await this.props.socket.getState(`${event.id}.alive`);
                    alive[event.id] = !!state?.val;
                    // new
                    hosts.push(event.obj as ioBroker.HostObject);
                    added.push(event.id);
                }
            }),
        ).then(() => {
            const newState: Partial<HostsState> = { hosts, alive };

            if (this.state.filterText && hosts.length <= 2) {
                newState.filterText = '';
            }

            this.setState(newState as HostsState, () => this.refreshHostsData(added));
        });
    };

    updateHostsAlive = (events: HostAliveEvent[]): void => {
        const alive: Record<`system.host.${string}`, boolean> = JSON.parse(JSON.stringify(this.state.alive));
        let changed = false;
        // the hosts that came online or went offline
        const switched: `system.host.${string}`[] = [];

        events.forEach(event => {
            if (event.type === 'deleted') {
                if (alive[event.id] !== undefined) {
                    delete alive[event.id];
                    changed = true;
                }
            } else if (!!alive[event.id] !== !!event.alive) {
                alive[event.id] = event.alive;
                changed = true;
                switched.push(event.id);
            }
        });

        if (changed) {
            this.setState({ alive }, () => this.refreshHostsData(switched));
        }
    };

    getPanelsOrRows(): string | (JSX.Element | null)[] {
        const items = this.renderHosts().filter(host => host);

        return items.length ? items : this.t('All items are filtered out');
    }

    renderSlowConnectionWarning(): JSX.Element | null {
        if (!this.state.showSlowConnectionWarning) {
            return null;
        }
        return (
            <SlowConnectionWarningDialog
                readTimeoutMs={this.state.readTimeoutMs}
                t={this.t}
                onClose={async readTimeoutMs => {
                    this.setState({ showSlowConnectionWarning: false });
                    if (readTimeoutMs) {
                        this.setState({ readTimeoutMs });
                        await this.readInfo();
                    }
                }}
            />
        );
    }

    renderHosts(): (JSX.Element | null)[] {
        return this.state.hosts.map(host => {
            if (
                this.state.filterText &&
                !host.common.name.toLowerCase().includes(this.state.filterText.toLowerCase())
            ) {
                return null;
            }
            const HostElement = this.state.viewMode ? HostCard : HostRow;

            return (
                <HostElement
                    key={host._id}
                    adminInstance={this.props.adminInstance}
                    alive={this.state.alive[host._id]}
                    available={this.state.repository['js-controller']?.version || '-'}
                    executeCommandRemove={() => this.props.executeCommand(`host remove ${host.common.name}`)}
                    expertMode={this.props.expertMode}
                    host={host}
                    hostData={this.state.hostsData[host._id]}
                    hostId={host._id}
                    hostsWorker={this.props.hostsWorker}
                    isCurrentHost={this.props.currentHost === host._id}
                    jsControllerInfo={this.state.repository['js-controller']}
                    lang={this.props.lang}
                    noTranslation={this.props.noTranslation}
                    onUpdating={this.props.onUpdating}
                    showAdaptersWarning={this.props.showAdaptersWarning}
                    socket={this.props.socket}
                    systemConfig={this.props.systemConfig}
                    t={this.t}
                    theme={this.props.theme}
                    themeType={this.props.themeType}
                    toggleTranslation={this.props.toggleTranslation}
                />
            );
        });
    }

    renderTableHeader(): JSX.Element {
        const fontSize = window.innerWidth < 100 ? 10 : window.innerWidth < 1200 ? 12 : 14;
        return (
            <div style={styles.tabHeaderWrapper}>
                <div style={styles.tabHeaderFirstItem}>{this.t('Name:')}</div>
                <div style={styles.tabFlex}>
                    {/* <div className={UtilsCommon.clsx(classes.tabHeaderItem, classes.hidden600)}>{t('Title:')}</div> */}
                    <Box
                        component="div"
                        sx={Utils.getStyle(this.props.theme, styles.tabHeaderItem, styles.hidden800, { fontSize })}
                    >
                        CPU
                    </Box>
                    <Box
                        component="div"
                        sx={Utils.getStyle(this.props.theme, styles.tabHeaderItem, styles.hidden800, { fontSize })}
                    >
                        RAM
                    </Box>
                    <Box
                        component="div"
                        sx={Utils.getStyle(this.props.theme, styles.tabHeaderItem, styles.hidden800, { fontSize })}
                    >
                        {this.t('Uptime')}
                    </Box>
                    <Box
                        component="div"
                        sx={Utils.getStyle(this.props.theme, styles.tabHeaderItem, styles.hidden1100, { fontSize })}
                    >
                        {this.t('Installed')}
                        <div style={styles.jsController}>js-controller</div>
                    </Box>
                    <Box
                        component="div"
                        sx={Utils.getStyle(this.props.theme, styles.tabHeaderItem, styles.hidden1100, { fontSize })}
                    >
                        {this.t('Available')}
                        <div style={styles.jsController}>js-controller</div>
                    </Box>
                    <Box
                        component="div"
                        sx={Utils.getStyle(this.props.theme, styles.tabHeaderItem, styles.hidden600, { fontSize })}
                    >
                        {this.t('Events')}
                    </Box>
                    <div
                        style={{
                            ...styles.tabHeaderItemButton,
                            width: this.props.expertMode ? 292 : 244,
                        }}
                    />
                </div>
            </div>
        );
    }

    render(): JSX.Element {
        if (!this.state.hosts.length) {
            return <LinearProgress />;
        }

        return (
            <TabContainer>
                <style>{blinkClasses}</style>
                {this.renderSlowConnectionWarning()}
                <TabHeader>
                    <Tooltip
                        title={this.t('Show / hide List')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <IconButton
                            size="large"
                            onClick={() => {
                                (((window as any)._localStorage as Storage) || window.localStorage).setItem(
                                    'Hosts.viewMode',
                                    this.state.viewMode ? 'false' : 'true',
                                );
                                this.setState({ viewMode: !this.state.viewMode });
                            }}
                        >
                            {this.state.viewMode ? <ViewModuleIcon /> : <ViewListIcon />}
                        </IconButton>
                    </Tooltip>
                    <Tooltip
                        title={this.t('Reload')}
                        slotProps={{ popper: { sx: styles.tooltip } }}
                    >
                        <IconButton
                            size="large"
                            onClick={() => this.forceUpdate()}
                        >
                            <RefreshIcon />
                        </IconButton>
                    </Tooltip>
                    <div style={styles.grow} />
                    {this.state.hosts.length > 2 ? (
                        <TextField
                            variant="standard"
                            label={this.t('Filter')}
                            style={{ margin: '5px 0' }}
                            value={this.state.filterText}
                            onChange={event => {
                                (((window as any)._localStorage as Storage) || window.localStorage).setItem(
                                    'Hosts.viewMode',
                                    event.target.value,
                                );
                                this.setState({ filterText: event.target.value });
                            }}
                            slotProps={{
                                input: {
                                    endAdornment: this.state.filterText ? (
                                        <InputAdornment position="end">
                                            <IconButton
                                                tabIndex={-1}
                                                size="small"
                                                onClick={() => {
                                                    (
                                                        ((window as any)._localStorage as Storage) ||
                                                        window.localStorage
                                                    ).setItem('Hosts.viewMode', '');
                                                    this.setState({ filterText: '' });
                                                }}
                                            >
                                                <CloseIcon />
                                            </IconButton>
                                        </InputAdornment>
                                    ) : null,
                                },
                            }}
                        />
                    ) : null}
                    <div style={styles.grow} />
                </TabHeader>
                <TabContent overflow="auto">
                    {!Utils.isStableRepository(this.props.systemConfig.common.activeRepo) ? (
                        <Box sx={{ marginX: 2, width: 'calc(100% - 32px)', alignSelf: 'center' }}>
                            <InfoBox type={'warning'}>
                                {this.t(
                                    'Active repo is "%s"',
                                    ([] as string[]).concat(this.props.systemConfig.common.activeRepo).join(','),
                                )}
                            </InfoBox>
                        </Box>
                    ) : null}
                    {/* Hosts on the network that belong to no system yet - renders nothing when there are none */}
                    {/*<Box sx={{ marginX: 2, width: 'calc(100% - 32px)', alignSelf: 'center' }}>
                        <NewHosts
                            socket={this.props.socket}
                            currentHost={this.props.currentHost}
                            t={this.props.t}
                            theme={this.props.theme}
                        />
                    </Box>*/}
                    <div style={this.state.viewMode ? styles.cards : undefined}>
                        {!this.state.viewMode && this.renderTableHeader()}
                        {this.getPanelsOrRows()}
                    </div>
                </TabContent>
            </TabContainer>
        );
    }
}

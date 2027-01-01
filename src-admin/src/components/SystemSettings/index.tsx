import React, { Component, type JSX } from 'react';

import {
    Dialog,
    DialogActions,
    DialogContent,
    AppBar,
    Tab,
    Tabs,
    Typography,
    Button,
    LinearProgress,
    IconButton,
    Box,
    CircularProgress,
} from '@mui/material';

import {
    AutoAwesome as AiIcon,
    BarChart as StatisticsIcon,
    CardMembership as LicensesIcon,
    Check as CheckIcon,
    Close as CloseIcon,
    Https as LetsEncryptIcon,
    Inventory2 as RepositoriesIcon,
    Key as CredentialsIcon,
    LockPerson as AclIcon,
    Settings as SystemIcon,
    VerifiedUser as CertificatesIcon,
} from '@mui/icons-material';

import {
    DialogConfirm,
    withWidth,
    type IobTheme,
    type Translate,
    Router,
    type AdminConnection,
    type ThemeType,
    type ThemeName,
} from '@iobroker/gui-components';

import type { AdminGuiConfig, ioBrokerObject } from '@/types';
import AdminUtils from '@/helpers/AdminUtils';
import { objectLockedText, OBJECT_WRITE } from '@/helpers/permissions';
import { ReadOnlyChip } from '@/components/NoPermission';
import MainSettingsDialog from './MainSettingsDialog';
import RepositoriesDialog, { type Repository } from './RepositoriesDialog';
import LicensesDialog from './LicensesDialog';
import CertificatesDialog from './CertificatesDialog';
import CredentialsDialog from './CredentialsDialog';
import { CREDENTIALS_PREFIX } from './credentialTypes';
import AiSettingsDialog from './AiSettingsDialog';
import { AI_SETTINGS_TAB } from './aiProviders';
import { CHAT_SETTINGS_OBJECT_ID } from '../Chat/chatTypes';
import SSLDialog from './SSLDialog';
import ACLDialog from './ACLDialog';
import StatisticsDialog from './StatisticsDialog';
import type { BaseSystemSettingsDialogProps } from './BaseSystemSettingsDialog';
import { getRepoInfo } from '@/Workers/RepositoryWorker';
// icons

// style
import '../../assets/css/style.css';

const SOME_PASSWORD = '__SOME_PASSWORD__';

/**
 * What the host writes into an entry of `system.repositories` when it reads the repository: the content (`json`,
 * js-controller 7) or the name of its file and what it keeps of it (`file`, `repoInfo`, `adapterCount`,
 * `blockedVersions`, js-controller 8)
 */
const REPOSITORY_CONTENT_FIELDS = ['json', 'hash', 'time', 'file', 'repoInfo', 'adapterCount', 'blockedVersions'];

/** The tab opened last is opened again, if the URL does not name a tab */
const TAB_STORAGE_KEY = 'SystemSettings.tab';

const styles: Record<string, any> = {
    tabPanel: {
        flex: 1,
        minWidth: 0,
        height: '100%',
        overflow: 'hidden',
    },
    body: {
        flex: 1,
        minHeight: 0,
        display: 'flex',
    },
    verticalTabs: (theme: IobTheme) => ({
        flexShrink: 0,
        borderRight: `1px solid ${theme.palette.divider}`,
        '& .MuiTab-root': {
            justifyContent: 'flex-start',
            textAlign: 'left',
            minHeight: 44,
        },
    }),
    horizontalTabs: {
        flex: 1,
        minWidth: 0,
        '& .MuiTab-root': {
            minHeight: 48,
        },
    },
    dialogTitle: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '0 0 0 20px',
        minHeight: 56,
    },
    dialog: {
        width: '100%',
        height: '100%',
        maxWidth: '100%',
    },
    content: {
        padding: '0 !important',
        display: 'flex',
        flexDirection: 'column',
    },
    selected: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? '#FFF !important' : '#222 !important',
    }),
};

type SystemLicenseObject = ioBroker.Object & {
    name: string;
};

interface SystemSettingsDialogProps {
    t: Translate;
    socket: AdminConnection;
    themeName: ThemeName;
    themeType: ThemeType;
    onClose: (repoChanged?: boolean) => void;
    currentTab: { id: string };
    width: 'xs' | 'md' | 'lg' | 'xl' | 'sm';
    adminGuiConfig: AdminGuiConfig;
    expertModeFunc: (value: boolean) => void;
    currentHost: string;
}

interface SystemSettingsDialogState {
    loading: boolean;
    confirmExit: boolean;
    systemConfig: ioBroker.SystemConfigObject | null;
    systemCertificates: ioBroker.Object | null;
    systemCredentials: ioBroker.Object[] | null;
    systemRepositories: ioBroker.RepositoryObject | null;
    systemLicenses: ioBroker.Object | null;
    /** `system.ai`: the AI provider, credential and model of the system */
    systemAi: ioBroker.Object | null;
    multipleRepos: boolean;
    licenseManager: boolean;
    host: string;
    /** The admin instance that serves this page, e.g. `admin.0` */
    instance: string;
    repoInfo: Record<string, ioBroker.RepoInfo>;
    users?: ioBroker.UserObject[];
    groups?: ioBroker.GroupObject[];
    histories?: string[];
    /** Icons of the history instances by instance ID, e.g. `influxdb.0` */
    historyIcons?: Record<string, string>;
    diagData?: any;
    saving?: boolean;
}

interface SystemSettingsDialogTab {
    id: number;
    title: string;
    icon: JSX.Element;
    component: React.FC<BaseSystemSettingsDialogProps>;
    data: string;
    name: string;
    dataAux: string;
    handle?: (type: 'none' | 'extended' | 'no-city') => void;
    socket?: AdminConnection;
}

class SystemSettingsDialog extends Component<SystemSettingsDialogProps, SystemSettingsDialogState> {
    originalCertificates = '';

    originalConfig = '';

    originalRepositories = '';

    originalLicenses = '';

    originalCredentials = '';

    originalAi = '';

    /** The unchanged credential objects (with still encrypted values) by ID, as they were loaded */
    originalCredentialObjects: Record<string, ioBroker.Object> = {};

    constructor(props: SystemSettingsDialogProps) {
        super(props);
        this.state = {
            loading: true,
            confirmExit: false,
            systemConfig: null,
            systemCertificates: null,
            systemCredentials: null,
            systemRepositories: null,
            systemLicenses: null,
            systemAi: null,
            multipleRepos: false,
            licenseManager: false,
            host: '',
            instance: '',
            repoInfo: {},
        };
        this.getSettings(/* this.state.currentHost */).catch(e => window.alert(`Cannot read settings: ${e}`));
    }

    async componentDidMount(): Promise<void> {
        const multipleRepos = await this.props.socket.checkFeatureSupported('CONTROLLER_MULTI_REPO');
        const licenseManager = await this.props.socket.checkFeatureSupported('CONTROLLER_LICENSE_MANAGER');
        const namespace = await this.props.socket.getCurrentInstance();
        const obj = (await this.props.socket.getObject(
            `system.adapter.${namespace}`,
        )) as any as ioBroker.InstanceObject;
        this.setState({ host: obj.common.host, instance: namespace, multipleRepos, licenseManager });
    }

    async getSettings(): Promise<void> {
        const newState: Partial<SystemSettingsDialogState> = { loading: false };
        try {
            let systemRepositories = await this.props.socket.getObject('system.repositories');
            systemRepositories = AdminUtils.clone(systemRepositories);
            systemRepositories = (systemRepositories || {}) as ioBroker.RepositoryObject;
            systemRepositories.native = systemRepositories.native || {};
            systemRepositories.native.repositories = systemRepositories.native.repositories || {};
            const repoInfo: Record<string, any> = {};
            newState.repoInfo = repoInfo;

            Object.keys(systemRepositories.native.repositories).forEach(repo => {
                const entry = systemRepositories.native.repositories[repo] as Record<string, any> | undefined;
                if (entry) {
                    const info = getRepoInfo(entry as ioBroker.RepositoryInformation);
                    if (info) {
                        repoInfo[repo] = info;
                    }
                    // the dialog edits the links only, what the host read of a repository is not shown
                    for (const field of REPOSITORY_CONTENT_FIELDS) {
                        delete entry[field];
                    }
                }
            });

            this.originalRepositories = JSON.stringify(systemRepositories);
            newState.systemRepositories = systemRepositories;
            const systemConfig = await this.props.socket.getSystemConfig(true);
            this.originalConfig = JSON.stringify(systemConfig || {});
            newState.systemConfig = systemConfig || ({} as ioBroker.SystemConfigObject);
            systemConfig.common = systemConfig.common || ({} as ioBroker.SystemConfigCommon);
            systemConfig.native = systemConfig.native || ({} as ioBroker.SystemConfigObject['native']);

            systemConfig.common.defaultNewAcl = systemConfig.common.defaultNewAcl || {
                object: 1636,
                state: 1636,
                file: 1632,
                owner: 'system.user.admin',
                ownerGroup: 'system.group.administrator',
            };

            systemConfig.common.firstDayOfWeek = systemConfig.common.firstDayOfWeek || 'monday';

            newState.diagData = await this.props.socket.getDiagData(this.props.currentHost, systemConfig.common.diag);
            newState.users = await this.props.socket.getUsers();
            newState.groups = await this.props.socket.getGroups();
            const instances = await this.props.socket.getAdapterInstances(true);
            const histories: string[] = [];
            const historyIcons: Record<string, string> = {};
            for (const instance of Object.values(instances)) {
                if (!instance.common.getHistory) {
                    continue;
                }
                const parts = instance._id.split('.');
                const id = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
                histories.push(id);
                let icon = instance.common.icon;
                if (icon && !icon.startsWith('data:image') && !icon.includes('/')) {
                    icon = `adapter/${instance.common.name}/${icon}`;
                }
                if (icon) {
                    historyIcons[id] = icon;
                }
            }
            newState.histories = histories;
            newState.historyIcons = historyIcons;

            const systemCertificates = await this.props.socket.getObject('system.certificates');
            this.originalCertificates = JSON.stringify(systemCertificates);
            newState.systemCertificates = systemCertificates || null;

            // Load all credentials and mask the encrypted values, so they never stay decrypted in the frontend
            const credentialObjects = await this.props.socket.getObjectViewSystem(
                'config',
                CREDENTIALS_PREFIX,
                `${CREDENTIALS_PREFIX}香`,
            );
            this.originalCredentialObjects = {};
            const systemCredentials = Object.values(credentialObjects)
                .filter(obj => !!obj)
                .sort((a, b) => a._id.localeCompare(b._id))
                .map(obj => {
                    this.originalCredentialObjects[obj._id] = AdminUtils.clone(obj);
                    const masked = AdminUtils.clone(obj) as ioBroker.Object;
                    const encryptedFields: string[] = masked.native?.encryptedFields || [];
                    encryptedFields.forEach(field => {
                        if (masked.native[field]) {
                            masked.native[field] = SOME_PASSWORD;
                        }
                    });
                    return masked;
                });
            this.originalCredentials = JSON.stringify(systemCredentials);
            newState.systemCredentials = systemCredentials;

            // Only the reference to the credential is stored here, never a key
            let systemAi: ioBroker.Object | null | undefined = null;
            try {
                systemAi = await this.props.socket.getObject(CHAT_SETTINGS_OBJECT_ID);
            } catch {
                // not created yet
            }
            systemAi = systemAi
                ? AdminUtils.clone(systemAi)
                : ({
                      _id: CHAT_SETTINGS_OBJECT_ID,
                      type: 'config',
                      common: { name: 'AI settings', expert: true },
                      native: {},
                  } as unknown as ioBroker.Object);
            systemAi.native = systemAi.native || {};
            this.originalAi = JSON.stringify(systemAi);
            newState.systemAi = systemAi;
            let systemLicenses: ioBroker.Object | null | undefined =
                await this.props.socket.getObject('system.licenses');
            systemLicenses =
                systemLicenses ||
                ({
                    common: {
                        name: 'Licenses from iobroker.net',
                    },
                    native: {
                        login: '',
                        password: '',
                        licenses: [],
                    },
                    type: 'config',
                } as unknown as ioBroker.Object);
            if (systemLicenses.native.password) {
                systemLicenses.native.password = SOME_PASSWORD;
            }

            this.originalLicenses = JSON.stringify({
                login: systemLicenses.native.login,
                password: systemLicenses.native.password,
            });
            newState.systemLicenses = systemLicenses;
            this.setState(newState as SystemSettingsDialogState);
        } catch (e) {
            window.alert(`Cannot read settings: ${e}`);
        }
    }

    renderDialogConfirm(): JSX.Element | null {
        if (this.state.confirmExit) {
            return (
                <DialogConfirm
                    text={this.props.t('Discard unsaved changes?')}
                    onClose={result => this.setState({ confirmExit: false }, () => result && this.props.onClose())}
                />
            );
        }
        return null;
    }

    onSave(): void {
        let repoChanged = false;
        // everything below is only reachable once the settings were loaded
        const stateSystemConfig = this.state.systemConfig;
        const stateSystemCertificates = this.state.systemCertificates;
        const stateSystemCredentials = this.state.systemCredentials;
        const stateSystemRepositories = this.state.systemRepositories;
        const stateSystemLicenses = this.state.systemLicenses;
        if (
            !stateSystemConfig ||
            !stateSystemCertificates ||
            !stateSystemCredentials ||
            !stateSystemRepositories ||
            !stateSystemLicenses
        ) {
            return;
        }
        this.setState({ saving: true }, async () => {
            try {
                let systemConfig = await this.props.socket.getSystemConfig(true);
                systemConfig = systemConfig || ({} as ioBroker.SystemConfigObject);
                if (JSON.stringify(systemConfig.common) !== JSON.stringify(stateSystemConfig.common)) {
                    await this.props.socket.setSystemConfig(stateSystemConfig);
                }
                await this.props.socket.setObject('system.certificates', stateSystemCertificates);

                // save credentials
                if (JSON.stringify(stateSystemCredentials) !== this.originalCredentials) {
                    // delete removed credentials
                    for (const id of Object.keys(this.originalCredentialObjects)) {
                        if (!stateSystemCredentials.find(credential => credential._id === id)) {
                            await this.props.socket.delObject(id);
                        }
                    }
                    for (const credential of stateSystemCredentials) {
                        const newObj = AdminUtils.clone(credential);
                        const original = this.originalCredentialObjects[newObj._id];
                        const encryptedFields: string[] = newObj.native?.encryptedFields || [];
                        for (const field of encryptedFields) {
                            const value = newObj.native[field];
                            if (value === SOME_PASSWORD) {
                                // unchanged: restore the still encrypted value
                                newObj.native[field] = original?.native?.[field] || '';
                            } else if (value) {
                                // changed: encrypt the new value on the backend (the secret never leaves it)
                                newObj.native[field] = await this.props.socket.encrypt(value);
                            }
                        }
                        if (!original || JSON.stringify(newObj) !== JSON.stringify(original)) {
                            await this.props.socket.setObject(newObj._id, newObj);
                        }
                    }
                }

                // after the credentials: a key that was created in the AI tab exists now
                const stateSystemAi = this.state.systemAi;
                if (stateSystemAi && JSON.stringify(stateSystemAi) !== this.originalAi) {
                    let storedAi: ioBroker.Object | null | undefined = null;
                    try {
                        storedAi = await this.props.socket.getObject(CHAT_SETTINGS_OBJECT_ID);
                    } catch {
                        // not created yet
                    }
                    // merged, so what the assistant keeps there besides (e.g. `hideFab`) is not lost
                    await this.props.socket.setObject(CHAT_SETTINGS_OBJECT_ID, {
                        ...(storedAi || stateSystemAi),
                        native: { ...(storedAi?.native || {}), ...stateSystemAi.native },
                    } as ioBroker.Object);
                }

                let systemRepositories = await this.props.socket.getObject('system.repositories');
                systemRepositories = systemRepositories || ({} as ioBroker.RepositoryObject);
                systemRepositories.native = systemRepositories.native || ({} as ioBroker.RepositoryObject['native']);
                systemRepositories.native.repositories = systemRepositories.native.repositories || {};
                const newRepo = JSON.parse(JSON.stringify(stateSystemRepositories.native.repositories));

                // merge new and existing info: what the host read of a repository is kept, as long as its link is
                // the same. js-controller 8 names the file of the content there, which it deletes once no entry
                // names it any more
                Object.keys(newRepo).forEach(repo => {
                    const existing = systemRepositories.native.repositories[repo] as Record<string, any> | undefined;
                    if (existing && typeof existing === 'object' && existing.link === newRepo[repo].link) {
                        for (const field of REPOSITORY_CONTENT_FIELDS) {
                            if (existing[field] !== undefined && existing[field] !== null && existing[field] !== '') {
                                newRepo[repo][field] = existing[field];
                            }
                        }
                    }
                });
                if (JSON.stringify(stateSystemRepositories.native.repositories) !== JSON.stringify(newRepo)) {
                    systemRepositories.native.repositories = newRepo;
                    repoChanged = true;
                    await this.props.socket.setObject('system.repositories', systemRepositories);
                }

                let systemLicenses = (await this.props.socket.getObject('system.licenses')) as SystemLicenseObject;
                systemLicenses = systemLicenses || ({} as SystemLicenseObject);
                systemLicenses.type = systemLicenses.type || 'config';
                systemLicenses.name = systemLicenses.name || 'Licenses from iobroker.net';
                systemLicenses.common = systemLicenses.common || ({} as SystemLicenseObject['common']);
                systemLicenses.native = systemLicenses.native || ({} as SystemLicenseObject['native']);
                systemLicenses.native.licenses = systemLicenses.native.licenses || [];
                systemLicenses.native.password = systemLicenses.native.password || '';
                systemLicenses.native.login = systemLicenses.native.login || '';

                const currentPassword = systemLicenses.native.password ? SOME_PASSWORD : '';

                if (
                    stateSystemLicenses.native.password !== currentPassword ||
                    systemLicenses.native.login !== stateSystemLicenses.native.login
                ) {
                    systemLicenses.native.login = stateSystemLicenses.native.login;

                    if (stateSystemLicenses.native.password !== SOME_PASSWORD && stateSystemLicenses.native.password) {
                        // encode it
                        try {
                            systemLicenses.native.password = await this.props.socket.encrypt(
                                stateSystemLicenses.native.password,
                            );
                        } catch (error) {
                            window.alert(this.props.t('Cannot update licenses: %s', (error as Error).toString()));
                        }
                    } else if (!stateSystemLicenses.native.password) {
                        systemLicenses.native.password = '';
                    }
                    try {
                        await this.props.socket.setObject('system.licenses', systemLicenses);
                        await this.props.socket.updateLicenses('', '');
                    } catch (error) {
                        window.alert(this.props.t('Cannot update licenses: %s', (error as Error).toString()));
                    }
                }

                // this.getSettings();
                alert(this.props.t('Settings saved'));
                this.props.onClose(repoChanged);
                if (stateSystemConfig.common.expertMode !== JSON.parse(this.originalConfig).common.expertMode) {
                    this.props.expertModeFunc(!!stateSystemConfig.common.expertMode);
                }
                if (
                    stateSystemConfig.common.language !== JSON.parse(this.originalConfig).common.language ||
                    JSON.stringify(stateSystemConfig.common.activeRepo) !==
                        JSON.stringify(JSON.parse(this.originalConfig).common.activeRepo)
                ) {
                    window.location.reload();
                }
                this.setState({ saving: false });
            } catch (e) {
                window.alert(this.props.t('Cannot save system configuration: %s', (e as Error).toString()));
            }
        });
    }

    getTabs(): SystemSettingsDialogTab[] {
        return [
            {
                id: 0,
                title: 'System settings',
                icon: <SystemIcon />,
                component: MainSettingsDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemConfig',
                name: 'tabConfig',
                dataAux: 'systemRepositories',
                handle: undefined,
            },
            {
                id: 1,
                title: 'Repositories',
                icon: <RepositoriesIcon />,
                component: RepositoriesDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemRepositories',
                name: 'tabRepositories',
                dataAux: 'systemConfig',
                handle: undefined,
                socket: this.props.socket,
            },
            {
                id: 2,
                title: 'Licenses',
                icon: <LicensesIcon />,
                component: LicensesDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemLicenses',
                name: 'tabLicenses',
                dataAux: '',
                handle: undefined,
                socket: this.props.socket,
            },
            {
                id: 3,
                title: 'Certificates',
                icon: <CertificatesIcon />,
                component: CertificatesDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemCertificates',
                name: 'tabCertificates',
                dataAux: '',
                handle: undefined,
            },
            {
                id: 4,
                title: 'Credentials',
                icon: <CredentialsIcon />,
                component: CredentialsDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemCredentials',
                name: 'tabCredentials',
                dataAux: '',
                handle: undefined,
                socket: this.props.socket,
            },
            {
                id: 5,
                title: 'AI',
                icon: <AiIcon />,
                component: AiSettingsDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemAi',
                name: AI_SETTINGS_TAB,
                // the API key comes from the credentials, and a new one is added to them
                dataAux: 'systemCredentials',
                handle: undefined,
            },
            {
                id: 6,
                title: "Let's encrypt SSL",
                icon: <LetsEncryptIcon />,
                component: SSLDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemCertificates',
                name: 'tabLetsEncrypt',
                dataAux: '',
                handle: undefined,
            },
            {
                id: 7,
                title: 'Default ACL',
                icon: <AclIcon />,
                component: ACLDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemConfig',
                name: 'tabDefaultACL',
                dataAux: '',
                handle: undefined,
            },
            {
                id: 8,
                title: 'Statistics',
                icon: <StatisticsIcon />,
                component: StatisticsDialog as unknown as React.FC<BaseSystemSettingsDialogProps>,
                data: 'systemConfig',
                dataAux: 'diagData',
                name: 'tabStatistics',
                handle: type => this.onChangeDiagType(type),
            },
        ];
    }

    onChangeDiagType = (type: 'none' | 'extended' | 'no-city'): void => {
        const systemConfig = this.state.systemConfig;
        if (!systemConfig) {
            return;
        }
        void this.props.socket.getDiagData(this.props.currentHost, type).then(diagData =>
            this.setState({
                diagData,
                systemConfig: {
                    ...systemConfig,
                    common: {
                        ...systemConfig.common,
                        diag: type,
                    },
                },
            }),
        );
    };

    /** The tab named in the URL, else the tab opened last */
    getCurrentTabId(tabsList: SystemSettingsDialogTab[]): string {
        const id =
            this.props.currentTab.id || (window._localStorage || window.localStorage).getItem(TAB_STORAGE_KEY) || '';
        return tabsList.find(tab => tab.name === id) ? id : tabsList[0]?.name || 'tabConfig';
    }

    getDialogContent(tabsList: SystemSettingsDialogTab[], currentTabId: string): JSX.Element {
        if (this.state.loading) {
            return (
                <Box sx={styles.tabPanel}>
                    <LinearProgress />
                </Box>
            );
        }

        const tab = tabsList.find(t => t.name === currentTabId) || tabsList[0];

        const MyComponent: React.FC<BaseSystemSettingsDialogProps> = tab.component;
        const { groups, users, histories, historyIcons } = this.state;
        return (
            <Box
                component="div"
                sx={styles.tabPanel}
            >
                <MyComponent
                    adminGuiConfig={this.props.adminGuiConfig}
                    onChange={(data: any, dataAux: any, cb: () => void) =>
                        this.onChangedTab(tab.data, data, tab.dataAux, dataAux, cb)
                    }
                    data={this.state[tab.data as keyof SystemSettingsDialogState]}
                    dataAux={this.state[tab.dataAux as keyof SystemSettingsDialogState]}
                    handle={tab.handle}
                    users={users}
                    groups={groups}
                    multipleRepos={this.state.multipleRepos}
                    activeRepo={this.state.systemConfig?.common.activeRepo}
                    repoInfo={this.state.repoInfo}
                    histories={histories}
                    historyIcons={historyIcons}
                    themeName={this.props.themeName}
                    themeType={this.props.themeType}
                    host={this.state.host}
                    t={this.props.t}
                    socket={this.props.socket}
                    instance={this.state.instance}
                    saving={!!this.state.saving}
                />
            </Box>
        );
    }

    static onTabChanged = (newTab: string): void => {
        (window._localStorage || window.localStorage).setItem(TAB_STORAGE_KEY, newTab);
        Router.doNavigate(null, 'system', newTab);
    };

    onChangedTab(id: any, data: any, idAux: any, dataAux: any, cb: () => void): void {
        if (data || dataAux) {
            const state: SystemSettingsDialogState = { ...this.state };
            if (data) {
                (state as any)[id] = data;
            }
            if (dataAux) {
                (state as any)[idAux] = dataAux;
            }
            this.setState(state, () => cb?.());
        }
    }

    static ifRepoError(data: ioBrokerObject<{ repositories: Repository }>): boolean {
        if (!data?.native?.repositories) {
            return false;
        }
        const invalidKey = Object.keys(data.native.repositories).find((key: string) => {
            return !key || key.trimStart() !== key || (key.length < 3 && !!key.match(/^\d+$/));
        });
        return invalidKey !== undefined;
    }

    render(): JSX.Element {
        // every setting is an object: without the right to write objects - and `system.config` as the main
        // one of them - they are only shown
        const locked = objectLockedText(this.props.socket, this.state.systemConfig, [OBJECT_WRITE], this.props.t);
        // nothing can be changed before everything is loaded - the originals are still empty until then.
        // Changes of a user who may not save them are not worth a question when closing.
        const changed =
            !locked &&
            !this.state.loading &&
            !(
                JSON.stringify(this.state.systemRepositories) === this.originalRepositories &&
                JSON.stringify(this.state.systemConfig) === this.originalConfig &&
                JSON.stringify(this.state.systemCertificates) === this.originalCertificates &&
                JSON.stringify(this.state.systemCredentials) === this.originalCredentials &&
                JSON.stringify(this.state.systemAi) === this.originalAi &&
                JSON.stringify({
                    login: this.state.systemLicenses?.native.login,
                    password: this.state.systemLicenses?.native.password,
                }) === this.originalLicenses
            );

        const tabsList = this.getTabs().filter(tab => {
            if (!this.state.licenseManager && tab.name === 'tabLicenses') {
                return false;
            }
            const settings = this.props.adminGuiConfig.admin?.settings;
            return settings?.[tab.name as keyof typeof settings] !== false;
        });
        const currentTabId = this.getCurrentTabId(tabsList);

        let tabError = false;
        if (currentTabId === 'tabRepositories') {
            tabError =
                !!this.state.systemRepositories && SystemSettingsDialog.ifRepoError(this.state.systemRepositories);
        }

        const tabs = tabsList.map(tab => (
            <Tab
                key={tab.title}
                label={this.props.t(tab.title)}
                icon={tab.icon}
                iconPosition="start"
                value={tab.name}
                disabled={tabError && tab.name !== currentTabId}
                sx={{ '&.Mui-selected': styles.selected }}
            />
        ));

        // There are too many tabs for one row: they stand on the left, only a phone keeps them on top,
        // where there is no width to spare for a column
        const narrow = this.props.width === 'xs' || this.props.width === 'sm';
        const fullScreen = this.props.width === 'xs';
        const tabsElement = (
            <Tabs
                orientation={narrow ? 'horizontal' : 'vertical'}
                indicatorColor="secondary"
                value={currentTabId}
                onChange={(_event, newTab: string) => SystemSettingsDialog.onTabChanged(newTab)}
                variant="scrollable"
                scrollButtons="auto"
                allowScrollButtonsMobile
                sx={narrow ? styles.horizontalTabs : styles.verticalTabs}
            >
                {tabs}
            </Tabs>
        );

        return (
            <Dialog
                sx={{
                    '&.MuiDialog-root': styles.dialog,
                    ...(fullScreen
                        ? {}
                        : {
                              '& .MuiDialog-paper': {
                                  height: 'calc(100% - 64px)',
                                  width: 'calc(100% - 64px)',
                                  maxWidth: 'calc(100% - 64px)',
                              },
                          }),
                }}
                open={!0}
                onClose={(_e, reason) => {
                    if (reason !== 'backdropClick' && reason !== 'escapeKeyDown') {
                        if (changed) {
                            this.setState({ confirmExit: true });
                        } else {
                            this.props.onClose();
                        }
                    }
                }}
                fullWidth
                fullScreen={fullScreen}
                aria-labelledby="system-settings-dialog-title"
            >
                <DialogContent style={styles.content}>
                    <AppBar
                        position="static"
                        color="default"
                    >
                        <div style={styles.dialogTitle}>
                            {narrow ? (
                                tabsElement
                            ) : (
                                <Typography className="dialogName">{this.props.t('Base settings')}</Typography>
                            )}
                            <IconButton
                                size="large"
                                disabled={this.state.saving}
                                edge="start"
                                color="inherit"
                                onClick={() => (changed ? this.setState({ confirmExit: true }) : this.props.onClose())}
                                aria-label="close"
                            >
                                <CloseIcon />
                            </IconButton>
                        </div>
                    </AppBar>
                    <Box style={styles.body}>
                        {narrow ? null : tabsElement}
                        {this.getDialogContent(tabsList, currentTabId)}
                    </Box>
                    {this.renderDialogConfirm()}
                </DialogContent>
                <DialogActions>
                    {locked ? (
                        <Box sx={{ mr: 'auto', ml: 1 }}>
                            <ReadOnlyChip
                                t={this.props.t}
                                reason={locked}
                            />
                        </Box>
                    ) : (
                        <Button
                            variant="contained"
                            disabled={!changed || this.state.saving || tabError}
                            onClick={() => this.onSave()}
                            color="primary"
                            startIcon={this.state.saving ? <CircularProgress size={20} /> : <CheckIcon />}
                        >
                            {this.props.t('Save & Close')}
                        </Button>
                    )}
                    <Button
                        variant="contained"
                        disabled={this.state.saving}
                        onClick={() => (changed ? this.setState({ confirmExit: true }) : this.props.onClose())}
                        startIcon={<CloseIcon />}
                        color="grey"
                    >
                        {changed ? this.props.t('Cancel') : this.props.t('Close')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }
}

export default withWidth()(SystemSettingsDialog);

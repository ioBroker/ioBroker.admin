import React, { type JSX } from 'react';
import semver from 'semver';

import { amber, green, red } from '@mui/material/colors';

import {
    CardMedia,
    IconButton,
    Tooltip,
    Typography,
    Rating,
    Grid,
    Link,
    TextField,
    InputAdornment,
    Button,
    Card,
    CardContent,
    Box,
} from '@mui/material';

import {
    Refresh as RefreshIcon,
    Add as AddIcon,
    Help as HelpIcon,
    KeyboardArrowUp,
    Cloud as CloudIcon,
    CloudOff as CloudOffIcon,
    ArrowUpward as ArrowUpwardIcon,
    ArrowDownward as ArrowDownwardIcon,
    Remove as RemoveIcon,
    GitHub as GitHubIcon,
    MonetizationOn,
    Close as CloseIcon,
    Link as LinkIcon,
    Publish as PublishIcon,
    DeleteForever as DeleteForeverIcon,
    AddToPhotos as AddToPhotosIcon,
    Build as BuildIcon,
    SettingsBackupRestore as SettingsBackupRestoreIcon,
} from '@mui/icons-material';

import { type IobTheme, Utils } from '@iobroker/gui-components';

import AdapterUpdateDialog from '@/components/Adapters/AdapterUpdateDialog';
import VersionNews from '@/components/Adapters/VersionNews';
import CustomModal from '@/components/CustomModal';
import RatingDialog, { type RatingDialogRepository } from '@/dialogs/RatingDialog';
import AdapterDeletionDialog from '@/components/Adapters/AdapterDeletionDialog';
import AdminUtils from '@/helpers/AdminUtils';
import { deleteAdapterWhereNotNeeded } from '@/helpers/adapterCleanup';
import { formatHostVersions, getOldestVersion, getOtherHostsToUpdate, isOlder } from '@/helpers/adapterUpgradeHosts';
import AdapterInstallDialog, {
    type AdapterInstallDialogState,
    type AdapterRating,
    type AdapterRatingInfo,
    type AdapterInstallDialogProps,
    type AdaptersContext,
} from '@/components/Adapters/AdapterInstallDialog';
import AutoUpgradeConfigDialog, { ICONS } from '@/dialogs/AutoUpgradeConfigDialog';

import IsVisible from '../IsVisible';
import { extractLicenseTextUrl, extractUrlLink, getOfficialGitHubRepo, type RepoInfo } from './Utils';
import { issuesUrl } from '@/helpers/ratingQuestion';
import sentryIcon from '../../assets/sentry.svg';
import { HostList } from '@/components/EntityIcon';

export const genericStyles: Record<string, any> = {
    hidden: {
        display: 'none',
    },
    buttonUpdate: {
        border: '1px solid',
        padding: '0px 7px',
        borderRadius: 5,
        display: 'flex',
        alignItems: 'center',
        cursor: 'pointer',
        transition: 'background 0.5s',
        '&:hover': {
            background: '#00800026',
        },
    },

    buttonUpdateIcon: {
        height: 20,
        width: 20,
        marginRight: 10,
    },

    classPoll: {
        color: 'orange',
    },
    classPush: {
        color: 'green',
    },
    classAssumption: {
        color: 'red',
        transform: 'rotate(90deg)',
    },
    marginLeft5: {
        marginLeft: 5,
    },
    ratingSet: {
        cursor: 'pointer',
    },
    sentry: {
        width: 21,
        height: 21,
        objectFit: 'fill',
        marginTop: 3,
        filter: 'invert(0%) sepia(90%) saturate(1267%) hue-rotate(-260deg) brightness(99%) contrast(97%)',
    },
    tooltip: {
        pointerEvents: 'none',
    },
    wrongDependencies: {
        color: red[700],
    },
    updateAvailable: {
        color: green[700],
    },
    repositoryVersionAvailable: {
        color: amber[800],
    },
    currentVersion: (theme: IobTheme) => ({
        cursor: 'pointer',
        mb: '6px',
        mr: '8px',
        mt: '4px',
        '&:hover': {
            background: theme.palette.primary.dark,
        },
    }),
    header: (theme: IobTheme) => ({
        fontWeight: 'bold',
        background: theme.palette.secondary.main,
        p: '10px',
    }),
    modalDialog: {
        height: 'calc(100% - 64px)',
        overflowY: 'hidden',
    },
    currentVersionText: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? '#a3ffa3' : '#009800',
        fontWeight: 'bold',
        marginLeft: '4px',
    }),
    repoStableVersionText: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? '#8dff7a' : '#2b9800',
        fontWeight: 'bold',
        marginLeft: '4px',
    }),
    repoLatestVersionText: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? '#a3fcff' : '#005498',
        fontWeight: 'bold',
        marginLeft: '4px',
    }),
    previousVersionText: (theme: IobTheme) => ({
        color: theme.palette.mode === 'dark' ? '#ffd28a' : '#a35c00',
        fontWeight: 'bold',
        marginLeft: '4px',
    }),
    rating: {},
    containerVersion: {},
    containerSpecificVersion: {},
    versionWarn: {
        color: amber[500],
    },
    cardContentFlexBetween: {},
    cardContentFlex: {},
};

export type Ratings = { [adapterName: string]: AdapterRating } & { uuid: string };

export type AdapterCacheEntry = {
    title: string;
    desc: string;
    image: string;
    connectionType: string;
    updateAvailable: boolean;
    rightDependencies: boolean;
    rightOs: boolean;
    sentry: boolean;
    daysAgo: number;
    createdDaysAgo: number;
    stat: number;
    daysAgoText: string;
    createdDaysAgoText: string;
};

export interface AdapterGenericProps extends AdapterInstallDialogProps {
    /** adapter name id without 'system.adapter.' */
    adapterName: string;
    /** Same information for every adapter */
    context: AdaptersContext;
    cached: AdapterCacheEntry;
    commandRunning: boolean;
    noTranslation: boolean;
}

export interface AdapterGenericState extends AdapterInstallDialogState {
    autoUpgradeDialogOpen: boolean;
    showUpdateDialog: boolean;
    /** The update dialog installs the repository version instead of a newer one (downgrade or reinstall) */
    installRepositoryVersion: boolean;
    adapterDeletionDialog: boolean;
    adapterInstallSpecificVersion: string;
    showInstallVersion: boolean;
    /**
     * Version that this host had installed before the current one (`common.previousVersion`, written by
     * js-controller 8 on an upgrade or downgrade). Empty while unknown, or with an older js-controller
     */
    previousVersion: string;
    /** Where the previous version came from, e.g. `iobroker.example@1.3.2` or a GitHub URL */
    previousInstalledFrom: string;
    showSetRating: {
        version: string;
        rating?: AdapterRatingInfo;
    } | null;
}

export interface ImageProps {
    alt: string;
    style: React.CSSProperties;
    [other: string]: any;
}

export default abstract class AdapterGeneric<
    TProps extends AdapterGenericProps,
    TState extends AdapterGenericState,
> extends AdapterInstallDialog<TProps, TState> {
    protected installedVersion: string = '';

    protected abstract styles: Record<string, any>;

    public constructor(props: TProps) {
        super(props);

        Object.assign(this.state, {
            autoUpgradeDialogOpen: false,
            showUpdateDialog: false,
            installRepositoryVersion: false,
            adapterDeletionDialog: false,
            adapterInstallSpecificVersion: '',
            showInstallVersion: false,
            previousVersion: '',
            previousInstalledFrom: '',
            showSetRating: null,
        } as TState);
    }

    static renderImage(imageProps: ImageProps): JSX.Element {
        const { style, alt, ...other } = imageProps;

        const img = style.backgroundImage?.substring(5, style.backgroundImage.length - 2);

        return (
            <img
                {...other}
                alt={alt}
                src={img}
                onError={e => {
                    if (e.target) {
                        (e.target as HTMLImageElement).onerror = null;
                        (e.target as HTMLImageElement).src = 'img/no-image.svg';
                    }
                }}
            />
        );
    }

    renderAddInstanceButton(): JSX.Element {
        const allowAdapterInstall = this.props.context.repository[this.props.adapterName]
            ? this.props.context.repository[this.props.adapterName].allowAdapterInstall
            : true;
        // only a new installation needs the Node.js of the repository version
        const nodeRefusal = this.props.context.installed[this.props.adapterName]
            ? null
            : AdapterInstallDialog.getNodeJsRefusal(this.props.adapterName, this.props.context);

        return (
            <IsVisible
                value={
                    allowAdapterInstall !== false &&
                    !AdapterInstallDialog.isSingletonInstalled(this.props.adapterName, this.props.context)
                }
            >
                <Tooltip
                    title={nodeRefusal || this.props.context.t('Add instance')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <span>
                        <IconButton
                            size="small"
                            disabled={this.props.commandRunning || !!nodeRefusal}
                            style={!this.props.cached.rightOs ? this.styles.hidden : undefined}
                            onClick={
                                this.props.cached.rightOs
                                    ? () => this.onAddInstance(this.props.adapterName, this.props.context)
                                    : undefined
                            }
                        >
                            <AddIcon />
                        </IconButton>
                    </span>
                </Tooltip>
            </IsVisible>
        );
    }

    renderAutoUpgradeButton(): JSX.Element | null {
        const adapterObj = this.props.context.hostAdapterWorker.getObject(this.props.adapterName);
        if (!adapterObj) {
            return <div style={{ width: 34, height: 34, display: 'inline-block' }} />;
        }

        // 'none' | 'patch' | 'minor' | 'major'
        const autoUpgrade: ioBroker.AutoUpgradePolicy | undefined = adapterObj.common?.automaticUpgrade;

        return (
            <Tooltip
                title={this.props.context.t('Automatic Upgrade Policy') + (autoUpgrade ? `: ${autoUpgrade}` : '')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    onClick={() => this.setState({ autoUpgradeDialogOpen: true, showDialog: true })}
                >
                    {!autoUpgrade || autoUpgrade === 'none' ? <KeyboardArrowUp /> : ICONS[autoUpgrade]}
                </IconButton>
            </Tooltip>
        );
    }

    renderReadmeButton(): JSX.Element {
        const allowAdapterReadme = this.props.context.repository[this.props.adapterName]
            ? this.props.context.repository[this.props.adapterName].allowAdapterReadme
            : true;

        return (
            <IsVisible value={allowAdapterReadme}>
                <Tooltip
                    title={this.props.context.t('Readme')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        onClick={() => this.openInfoDialog()}
                    >
                        <HelpIcon />
                    </IconButton>
                </Tooltip>
            </IsVisible>
        );
    }

    renderRating(): JSX.Element | null {
        const allowAdapterRating = this.props.context.repository[this.props.adapterName]
            ? this.props.context.repository[this.props.adapterName].allowAdapterRating
            : true;

        if (
            this.props.context.isTileView &&
            (this.props.context.sortPopularFirst ||
                this.props.context.sortRecentlyUpdated ||
                this.props.context.sortRecentlyCreated)
        ) {
            return null;
        }

        const stat = this.props.context.repository[this.props.adapterName].stat;
        if (!stat || allowAdapterRating === false) {
            return null;
        }

        return (
            <div
                onClick={() =>
                    this.setState({
                        showSetRating: {
                            version: this.installedVersion,
                            rating: this.props.context.repository[this.props.adapterName].rating,
                        },
                        showDialog: true,
                    })
                }
                style={{ ...this.styles.rating, ...this.styles.ratingSet }}
                title={this.props.context.repository[this.props.adapterName].rating?.title}
            >
                <Rating
                    name={this.props.adapterName}
                    precision={0.5}
                    size="small"
                    readOnly
                    value={this.props.context.repository[this.props.adapterName].rating?.rating?.r || 0}
                />
            </div>
        );
    }

    renderConnectionType(): JSX.Element | null {
        const connectionType = this.props.context.repository[this.props.adapterName]?.connectionType;
        return connectionType === 'cloud' ? (
            <Tooltip
                title={this.props.context.t('Adapter requires the specific cloud access for these devices/service')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <CloudIcon />
            </Tooltip>
        ) : connectionType === 'local' ? (
            <Tooltip
                title={this.props.context.t('Adapter does not use the cloud for these devices/service')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <CloudOffIcon />
            </Tooltip>
        ) : null;
    }

    renderDataSource(): JSX.Element | null {
        const dataSource = this.props.context.repository[this.props.adapterName]?.dataSource;
        return dataSource ? (
            <div
                style={this.styles.marginLeft5}
                title={dataSource}
            >
                {dataSource === 'poll' ? (
                    <Tooltip
                        title={this.props.context.t('The device or service will be periodically asked')}
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                    >
                        <ArrowUpwardIcon style={this.styles.classPoll} />
                    </Tooltip>
                ) : dataSource === 'push' ? (
                    <Tooltip
                        title={this.props.context.t('The device or service delivers the new state actively')}
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                    >
                        <ArrowDownwardIcon style={this.styles.classPush} />
                    </Tooltip>
                ) : dataSource === 'assumption' ? (
                    <Tooltip
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                        title={this.props.context.t(
                            'Adapter cannot request the exactly device status and the status will be guessed on the last sent command',
                        )}
                    >
                        <RemoveIcon style={this.styles.classAssumption} />
                    </Tooltip>
                ) : (
                    <div style={{ width: 24, height: 24 }} />
                )}
            </div>
        ) : null;
    }

    renderLicenseInfo(maintainSpacing: boolean = false): JSX.Element | null {
        const adapter = this.props.context.repository[this.props.adapterName];
        const link = extractUrlLink(adapter);

        const licenseIcon = adapter.licenseInformation?.type ? (
            <Link
                href={link}
                target="_blank"
                rel="noopener"
                sx={theme => ({
                    color: theme.palette.mode === 'dark' ? 'white' : 'black',
                    '&:hover': { color: theme.palette.mode === 'dark' ? 'white' : 'black' },
                })}
            >
                {adapter.licenseInformation?.type === 'paid' ? (
                    <Tooltip
                        title={this.props.context.t('The adapter requires a paid license.')}
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                    >
                        <MonetizationOn />
                    </Tooltip>
                ) : adapter.licenseInformation?.type === 'commercial' ? (
                    <Tooltip
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                        title={this.props.context.t('The adapter requires a paid license for commercial use.')}
                    >
                        <MonetizationOn opacity={0.5} />
                    </Tooltip>
                ) : adapter.licenseInformation?.type === 'limited' ? (
                    <Tooltip
                        slotProps={{ popper: { sx: this.styles.tooltip } }}
                        title={this.props.context.t('The adapter has a limited functionality without a paid license.')}
                    >
                        <MonetizationOn opacity={0.5} />
                    </Tooltip>
                ) : null}
            </Link>
        ) : null;

        // If maintainSpacing is true and no license icon, return a spacer div
        if (!licenseIcon && maintainSpacing) {
            return <div style={{ width: 24, height: 24 }} />;
        }

        return licenseIcon;
    }

    renderSentryInfo(): JSX.Element | null {
        const sentry = this.props.context.repository[this.props.adapterName]?.plugins?.sentry;

        return sentry ? (
            <div style={this.styles.marginLeft5}>
                <Tooltip
                    title="sentry"
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <CardMedia
                        style={this.styles.sentry}
                        component="img"
                        image={sentryIcon}
                    />
                </Tooltip>
            </div>
        ) : null;
    }

    getDependencies(): null | JSX.Element[] {
        const dependencies = AdapterInstallDialog.getDependencies(this.props.adapterName, this.props.context);
        if (!dependencies) {
            return null;
        }
        const array: React.ReactNode[] = [];
        for (const adapter of dependencies) {
            if (!adapter.installedVersion) {
                array.push(this.props.context.t('No version of %s', adapter.name, adapter.name));
            } else if (adapter.wrongHosts?.length) {
                // Global dependency of a multihost system: name the hosts that still run a too old version,
                // because the version shown for the adapter itself may well fulfill the requirement.
                array.push(
                    <>
                        {this.props.context.t(
                            'The following hosts do not fulfill the required version %s of %s:',
                            adapter.version || 'unknown',
                            adapter.name,
                        )}{' '}
                        <HostList
                            socket={this.props.context.socket}
                            hosts={adapter.wrongHosts.map(h => ({ host: h.host, note: h.installedVersion }))}
                        />
                    </>,
                );
            } else if (!adapter.rightVersion) {
                array.push(
                    `${this.props.context.t('Invalid version of %s. Required %s. Current', adapter.name, adapter.version || 'unknown')} ${adapter.installedVersion}`,
                );
            }
        }

        if (array.length) {
            array.unshift(this.props.context.t('Wrong dependencies'));
            return array.map((el, i) => (
                <div
                    key={i}
                    style={!i ? { fontWeight: 'bold', fontSize: 'larger' } : undefined}
                >
                    {el}
                </div>
            ));
        }
        return null;
    }

    renderVersion(): JSX.Element {
        const allowAdapterUpdate = this.props.context.repository[this.props.adapterName]
            ? this.props.context.repository[this.props.adapterName].allowAdapterUpdate
            : true;

        // Check if adapter exists in the repository and has a version
        const repositoryAdapter = this.props.context.repository[this.props.adapterName];
        const adapterVersion = repositoryAdapter?.version;

        // If no version is available, show "not maintained" message
        if (!adapterVersion) {
            return <span style={this.styles.wrongDependencies}>{this.props.context.t('not maintained')}</span>;
        }

        if (!this.props.commandRunning && allowAdapterUpdate !== false && this.isRepositoryVersionInstallable()) {
            return (
                <Tooltip
                    title={this.props.context.t('Install version %s from repository', adapterVersion)}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <div
                        onClick={() =>
                            this.setState({ showUpdateDialog: true, showDialog: true, installRepositoryVersion: true })
                        }
                        style={{
                            ...this.styles.buttonUpdate,
                            ...(this.props.cached.rightDependencies
                                ? this.styles.repositoryVersionAvailable
                                : undefined),
                        }}
                    >
                        <IconButton
                            style={this.styles.buttonUpdateIcon}
                            size="small"
                        >
                            <SettingsBackupRestoreIcon />
                        </IconButton>
                        {adapterVersion}
                    </div>
                </Tooltip>
            );
        }

        return !this.props.commandRunning && this.props.cached.updateAvailable && allowAdapterUpdate !== false ? (
            <Tooltip
                title={this.getUpdateTooltip(adapterVersion)}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <div
                    onClick={() =>
                        this.setState({ showUpdateDialog: true, showDialog: true, installRepositoryVersion: false })
                    }
                    style={{
                        ...this.styles.buttonUpdate,
                        ...(this.props.cached.rightDependencies ? this.styles.updateAvailable : undefined),
                    }}
                >
                    <IconButton
                        style={this.styles.buttonUpdateIcon}
                        size="small"
                    >
                        <RefreshIcon />
                    </IconButton>
                    {adapterVersion}
                </div>
            </Tooltip>
        ) : (
            <Tooltip
                title={this.getDependencies()}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <span style={this.props.cached.rightDependencies ? undefined : this.styles.wrongDependencies}>
                    {adapterVersion}
                </span>
            </Tooltip>
        );
    }

    /**
     * The tooltip of the update button: names the hosts if the update is only for other hosts
     *
     * @param version the version of the repository
     */
    getUpdateTooltip(version: string): string {
        const installedVersion = this.props.context.installed[this.props.adapterName]?.version;
        if (isOlder(installedVersion, version)) {
            return this.props.context.t('Update');
        }
        const hosts = getOtherHostsToUpdate(
            this.props.context.installedGlobalHosts,
            this.props.adapterName,
            version,
            this.props.context.currentHost,
        );
        return hosts.length
            ? this.props.context.t('Update on %s', formatHostVersions(hosts))
            : this.props.context.t('Update');
    }

    /**
     * Whether the installed version was not installed from the current repository and the repository version
     * can be installed instead, e.g., after switching from the "latest" to the "stable" repository (downgrade)
     * or after installing a version from GitHub, npm or a file.
     */
    isRepositoryVersionInstallable(): boolean {
        const repositoryVersion = this.props.context.repository[this.props.adapterName]?.version;
        const installedVersion = this.props.context.installed[this.props.adapterName]?.version;
        // a newer version in the repository is offered as a normal update
        if (!repositoryVersion || !installedVersion || this.props.cached.updateAvailable) {
            return false;
        }
        if (repositoryVersion !== installedVersion) {
            // only a downgrade: an older installed version without an update means the update was ignored
            return AdminUtils.updateAvailable(
                repositoryVersion,
                installedVersion,
                `adapter "${this.props.adapterName}"`,
            );
        }
        // the same version, but installed not from npm (e.g., from GitHub)
        const installedFrom =
            this.props.context.adapters[`system.adapter.${this.props.adapterName}`]?.common?.installedFrom;
        return !!installedFrom && !installedFrom.startsWith(`iobroker.${this.props.adapterName}@`);
    }

    /**
     * Extract commit hash from GitHub installedFrom string
     *
     * @param installedFrom - String like "user/repo#commitHash" or "https://github.com/user/repo#commitHash"
     * @returns Short commit hash (first 7 characters) or null if not a GitHub installation
     */
    static extractGitHubCommitHash(installedFrom: string): string | null {
        if (!installedFrom) {
            return null;
        }

        // Extract commit hash from formats like:
        // "user/repo#commitHash"
        // "https://github.com/user/repo#commitHash"
        // "github:user/repo#commitHash"
        const hashIndex = installedFrom.indexOf('#');
        if (hashIndex === -1) {
            return null;
        }

        const fullHash = installedFrom.substring(hashIndex + 1);
        // Return first 7 characters for short hash
        return fullHash.length >= 7 ? fullHash.substring(0, 7) : fullHash;
    }

    renderInstalledVersion(isRow?: boolean): JSX.Element | null {
        const installed = this.props.context.installed[this.props.adapterName];
        const installedFrom =
            this.props.context.adapters[`system.adapter.${this.props.adapterName}`]?.common?.installedFrom;
        const { adapterName } = this.props;

        // Check if this is a GitHub installation
        const isGitHubInstall = installedFrom && !installedFrom.startsWith(`iobroker.${adapterName}@`);
        const commitHash = isGitHubInstall ? AdapterGeneric.extractGitHubCommitHash(installedFrom) : null;

        // For GitHub installations, show version + commit hash
        const displayVersion =
            isGitHubInstall && commitHash ? `${this.installedVersion}+${commitHash}` : this.installedVersion;

        if (isRow) {
            const enabledCount = installed?.enabled;
            const installedCount = installed?.count;

            return (
                <Grid
                    container
                    wrap="nowrap"
                    spacing={1}
                    sx={{ alignItems: 'center' }}
                >
                    {this.installedVersion ? (
                        <Grid>
                            {this.renderVersionNews(
                                displayVersion +
                                    (installedCount
                                        ? ` (${installedCount}${installedCount !== enabledCount ? '~' : ''})`
                                        : ''),
                            )}
                        </Grid>
                    ) : null}
                    {isGitHubInstall && (
                        <Grid container>
                            <Tooltip
                                title={`${this.props.context.t('Non-NPM-Version')}: ${installedFrom}`}
                                slotProps={{ popper: { sx: this.styles.tooltip } }}
                            >
                                <GitHubIcon
                                    fontSize="small"
                                    style={this.styles.versionWarn}
                                />
                            </Tooltip>
                        </Grid>
                    )}
                </Grid>
            );
        }

        return this.installedVersion ? (
            <Typography
                component="span"
                style={this.styles.cardContentFlexBetween}
            >
                <div>{this.props.context.t('Installed version')}:</div>
                <div style={this.styles.cardContentFlex}>
                    {isGitHubInstall && (
                        <Tooltip
                            title={`${this.props.context.t('Non-NPM-Version')}: ${installedFrom}`}
                            slotProps={{ popper: { sx: this.styles.tooltip } }}
                        >
                            <GitHubIcon
                                fontSize="small"
                                style={this.styles.versionWarn}
                            />
                        </Tooltip>
                    )}
                    {this.renderVersionNews(displayVersion)}
                </div>
            </Typography>
        ) : null;
    }

    /**
     * The installed version with its changes as tooltip and the whole change log on click.
     *
     * @param text how the version is shown, e.g. with the commit of a GitHub installation
     */
    renderVersionNews(text: string): JSX.Element {
        return (
            <VersionNews
                adapter={this.props.adapterName}
                version={this.installedVersion}
                news={this.props.context.repository[this.props.adapterName]?.news || null}
                lang={this.props.context.lang}
                noTranslation={this.props.noTranslation}
                t={this.props.context.t}
                label={this.props.context.t('Installed')}
            >
                {text}
            </VersionNews>
        );
    }

    renderUploadButton(): JSX.Element | null {
        return this.props.context.expertMode && this.installedVersion ? (
            <Tooltip
                title={this.props.context.t('Upload')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    size="small"
                    disabled={this.props.commandRunning}
                    onClick={() => this.onUpload()}
                >
                    <PublishIcon />
                </IconButton>
            </Tooltip>
        ) : null;
    }

    renderDeleteButton(): JSX.Element {
        const allowAdapterDelete = this.props.context.repository[this.props.adapterName]
            ? this.props.context.repository[this.props.adapterName].allowAdapterDelete
            : true;

        return (
            <IsVisible value={!!this.installedVersion && allowAdapterDelete}>
                <Tooltip
                    title={this.props.context.t('Delete adapter')}
                    slotProps={{ popper: { sx: this.styles.tooltip } }}
                >
                    <IconButton
                        size="small"
                        disabled={this.props.commandRunning}
                        onClick={() => this.setState({ adapterDeletionDialog: true, showDialog: true })}
                    >
                        <DeleteForeverIcon />
                    </IconButton>
                </Tooltip>
            </IsVisible>
        );
    }

    renderInstallSpecificVersionButton(): JSX.Element | null {
        const allowAdapterUpdate = this.props.context.repository[this.props.adapterName]
            ? this.props.context.repository[this.props.adapterName].allowAdapterUpdate
            : true;

        return this.props.context.expertMode && allowAdapterUpdate !== false && this.installedVersion ? (
            <Tooltip
                title={this.props.context.t('Install a specific version')}
                slotProps={{ popper: { sx: this.styles.tooltip } }}
            >
                <IconButton
                    disabled={this.props.commandRunning}
                    size="small"
                    onClick={() => {
                        this.setState({ showInstallVersion: true, showDialog: true });
                        void this.readPreviousVersion();
                    }}
                >
                    <AddToPhotosIcon />
                </IconButton>
            </Tooltip>
        ) : null;
    }

    renderRebuildButton(): JSX.Element | null {
        if (!this.props.context.expertMode || !this.installedVersion) {
            return null;
        }
        return (
            <Tooltip title={this.props.context.t('Rebuild')}>
                <IconButton
                    size="small"
                    disabled={this.props.commandRunning}
                    onClick={() => this.rebuild()}
                >
                    <BuildIcon />
                </IconButton>
            </Tooltip>
        );
    }

    renderAutoUpdateDialog(): JSX.Element | null {
        if (!this.state.autoUpgradeDialogOpen) {
            return null;
        }
        return (
            <AutoUpgradeConfigDialog
                onClose={() => this.setState({ autoUpgradeDialogOpen: false, showDialog: false })}
                adapter={this.props.adapterName}
                hostId={this.props.context.adminHost}
                socket={this.props.context.socket}
            />
        );
    }

    async ignoreVersion(ignoreVersion: string): Promise<void> {
        const obj = await this.props.context.socket.getObject(`system.adapter.${this.props.adapterName}`);
        if (obj?.common) {
            (obj.common as ioBroker.AdapterCommon).ignoreVersion = ignoreVersion;
            this.props.context.socket
                .setObject(obj._id, obj)
                .catch((error: unknown): void => window.alert(`Cannot write object: ${error as Error}`));
        } else {
            window.alert(`Adapter "${this.props.adapterName}" does not exist!`);
        }
        this.props.context.removeUpdateAvailable(this.props.adapterName);
    }

    renderUpdateAdapterDialog(): JSX.Element | null {
        if (!this.state.showUpdateDialog) {
            return null;
        }

        this.installedVersion = this.props.context.installed[this.props.adapterName]?.version;
        const repositoryVersion = this.props.context.repository[this.props.adapterName]?.version;
        // a multihost system: the hosts that hold an older version are updated as well
        const otherHosts = repositoryVersion
            ? getOtherHostsToUpdate(
                  this.props.context.installedGlobalHosts,
                  this.props.adapterName,
                  repositoryVersion,
                  this.props.context.currentHost,
              )
            : [];
        // up to date here, the update is only for the other hosts
        const otherHostsOnly =
            !this.state.installRepositoryVersion &&
            !!otherHosts.length &&
            !isOlder(this.installedVersion, repositoryVersion);

        return (
            <AdapterUpdateDialog
                textTitle={
                    this.state.installRepositoryVersion
                        ? this.props.context.t(
                              'Install "%s" v%s from repository instead of v%s',
                              this.props.adapterName,
                              repositoryVersion,
                              this.installedVersion,
                          )
                        : undefined
                }
                textUpdate={this.state.installRepositoryVersion ? this.props.context.t('Install') : undefined}
                adapter={this.props.adapterName}
                adapterObject={this.props.context.repository[this.props.adapterName]}
                t={this.props.context.t}
                dependencies={AdapterInstallDialog.getDependencies(this.props.adapterName, this.props.context)}
                rightDependencies={this.props.context.rightDependenciesFunc(this.props.adapterName)}
                news={this.getNews(false, otherHostsOnly ? getOldestVersion(otherHosts) : undefined)}
                toggleTranslation={this.props.context.toggleTranslation}
                noTranslation={this.props.noTranslation}
                installedVersion={otherHostsOnly ? getOldestVersion(otherHosts) : this.installedVersion}
                otherHosts={otherHosts}
                otherHostsOnly={otherHostsOnly}
                onUpdate={(version, updateOtherHosts) =>
                    this.setState(
                        { showUpdateDialog: false, showDialog: false },
                        () =>
                            void this.update(
                                version,
                                updateOtherHosts ? otherHosts.map(item => item.host) : [],
                                otherHostsOnly,
                            ),
                    )
                }
                isStable={(this.props.context.repository._repoInfo as unknown as RepoInfo).stable}
                socket={this.props.context.socket}
                host={this.props.context.currentHost}
                onIgnore={
                    this.state.installRepositoryVersion
                        ? undefined
                        : ignoreVersion =>
                              this.setState(
                                  { showUpdateDialog: false, showDialog: false },
                                  () => void this.ignoreVersion(ignoreVersion),
                              )
                }
                onClose={() => this.setState({ showUpdateDialog: false, showDialog: false })}
                instances={this.props.context.compactInstances}
                theme={this.props.context.theme}
            />
        );
    }

    static formatNews(news: string): JSX.Element[] {
        const lines = (news || '')
            .toString()
            .split('\n')
            .map(line =>
                line.trim().replace(/^\*+/, '').replace(/^-/, '').replace(/\*+$/, '').replace(/\r/g, '').trim(),
            )
            .filter(line => line);

        return lines.map((line, index) => (
            <div
                style={{}}
                key={index}
            >
                <span>- </span>
                {line}
            </div>
        ));
    }

    /**
     * Read the version this host had installed before the current one (ioBroker.admin#3751).
     *
     * js-controller 8 keeps it in `common.previousVersion` of `system.host.<host>.adapter.<name>`. That object is
     * read, not `system.adapter.<name>`, because on a multihost system the latter may have been written by another host.
     */
    async readPreviousVersion(): Promise<void> {
        const host = this.props.context.currentHost.replace(/^system\.host\./, '');
        try {
            const obj = await this.props.context.socket.getObject(
                `system.host.${host}.adapter.${this.props.adapterName}`,
            );
            // not in the types yet
            const common = obj?.common as { previousVersion?: string; previousInstalledFrom?: string } | undefined;
            this.setState({
                previousVersion: common?.previousVersion || '',
                previousInstalledFrom: common?.previousInstalledFrom || '',
            });
        } catch (e) {
            console.warn(`Cannot read the previous version of ${this.props.adapterName}: ${(e as Error).message}`);
        }
    }

    renderAdapterInstallVersion(): JSX.Element | null {
        if (!this.state.showInstallVersion) {
            return null;
        }
        const { previousVersion, previousInstalledFrom } = this.state;
        const versions = this.getNews(true);
        // the same version from another source (e.g. GitHub instead of npm) is not offered as "previous"
        const showPrevious = !!previousVersion && previousVersion !== this.installedVersion;
        // older than the change log of the repository, or not from npm at all
        const previousNotListed = showPrevious && !versions.some(item => item.version === previousVersion);
        let stableVersion: string | undefined;
        let latestVersion: string | undefined;
        const repoInfo: RepoInfo = this.props.context.repository._repoInfo as unknown as RepoInfo;
        if (repoInfo?.stable) {
            stableVersion = this.props.context.repository[this.props.adapterName]?.version;
            latestVersion = this.props.context.repository[this.props.adapterName]?.latestVersion;
        } else {
            stableVersion = this.props.context.repository[this.props.adapterName]?.stable;
            latestVersion = this.props.context.repository[this.props.adapterName]?.version;
        }

        return (
            <CustomModal
                title={this.props.context.t('Please select specific version of %s', this.props.adapterName)}
                applyButton={false}
                onClose={() =>
                    this.setState({
                        showInstallVersion: false,
                        adapterInstallSpecificVersion: '',
                        showDialog: false,
                    })
                }
                theme={this.props.context.theme}
                toggleTranslation={this.props.context.toggleTranslation}
                noTranslation={this.props.noTranslation}
            >
                <div style={{ height: '100%', overflowY: 'hidden' }}>
                    <div style={this.styles.containerSpecificVersion}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <TextField
                                variant="standard"
                                style={{ flexGrow: 1 }}
                                label={this.props.context.t('Enter version manually')}
                                value={this.state.adapterInstallSpecificVersion}
                                onChange={event => this.setState({ adapterInstallSpecificVersion: event.target.value })}
                                slotProps={{
                                    input: {
                                        endAdornment: this.state.adapterInstallSpecificVersion ? (
                                            <InputAdornment position="end">
                                                <IconButton
                                                    tabIndex={-1}
                                                    size="small"
                                                    onClick={() => this.setState({ adapterInstallSpecificVersion: '' })}
                                                >
                                                    <CloseIcon />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : null,
                                    },
                                }}
                            />
                            <Button
                                color="primary"
                                variant="contained"
                                size="small"
                                disabled={!this.state.adapterInstallSpecificVersion}
                                onClick={() => {
                                    if (this.state.adapterInstallSpecificVersion) {
                                        void this.update(this.state.adapterInstallSpecificVersion);
                                        this.setState({
                                            showInstallVersion: false,
                                            adapterInstallSpecificVersion: '',
                                            showDialog: false,
                                        });
                                    }
                                }}
                            >
                                {this.props.context.t('Install')}
                            </Button>
                        </div>
                        <Tooltip
                            title={this.props.context.t('npmjs.com')}
                            slotProps={{ popper: { sx: this.styles.tooltip } }}
                        >
                            <IconButton
                                size="small"
                                onClick={() => {
                                    window
                                        .open(
                                            `https://www.npmjs.com/package/iobroker.${this.props.adapterName}?activeTab=versions`,
                                            this.props.adapterName,
                                        )
                                        ?.focus();
                                }}
                            >
                                <LinkIcon />
                            </IconButton>
                        </Tooltip>
                    </div>
                    <Box
                        component="div"
                        sx={this.styles.header}
                    >
                        {this.props.context.t('Or select from the list')}
                    </Box>
                    <Typography
                        variant="body2"
                        style={this.styles.versionWarn}
                    >
                        {this.props.context.t(
                            'Installing another version only replaces the adapter code. Objects, states and configuration are not reverted. To go back completely, restore a backup.',
                        )}
                    </Typography>
                    {previousNotListed ? (
                        <Typography
                            variant="body2"
                            // one line, so that the list below keeps its height
                            sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 40, whiteSpace: 'nowrap' }}
                        >
                            {this.props.context.t('Version installed before')}:
                            <Box
                                component="span"
                                sx={this.styles.previousVersionText}
                            >
                                {previousVersion}
                            </Box>
                            {previousInstalledFrom &&
                            previousInstalledFrom !== `iobroker.${this.props.adapterName}@${previousVersion}` ? (
                                <span
                                    style={{ opacity: 0.7, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
                                    title={previousInstalledFrom}
                                >
                                    {previousInstalledFrom}
                                </span>
                            ) : null}
                            <Button
                                size="small"
                                variant="outlined"
                                color="grey"
                                sx={{ flexShrink: 0, ml: 'auto' }}
                                // npm only has the version, so it is put into the field to be checked first
                                onClick={() => this.setState({ adapterInstallSpecificVersion: previousVersion })}
                            >
                                {this.props.context.t('Use this version')}
                            </Button>
                        </Typography>
                    ) : null}
                    <div
                        style={{
                            ...this.styles.containerVersion,
                            height: previousNotListed ? 'calc(100% - 202px)' : 'calc(100% - 162px)',
                            overflowY: 'auto',
                        }}
                    >
                        {versions.map(({ version, news }) => (
                            <Card
                                variant="outlined"
                                key={version}
                                sx={this.styles.currentVersion}
                                onClick={() => {
                                    void this.update(version);
                                    this.setState({ showInstallVersion: false, showDialog: false });
                                }}
                            >
                                <CardContent>
                                    <Typography
                                        sx={Utils.getStyle(
                                            this.props.context.theme,
                                            this.installedVersion === version && this.styles.currentVersionText,
                                            { fontSize: 16, fontWeight: 'bold' },
                                        )}
                                        color="text.secondary"
                                        gutterBottom
                                    >
                                        {version}
                                        {this.installedVersion === version ? (
                                            <Box
                                                component="span"
                                                sx={this.styles.currentVersionText}
                                            >{`(${this.props.context.t('current')})`}</Box>
                                        ) : null}
                                        {showPrevious && previousVersion === version ? (
                                            <Box
                                                component="span"
                                                sx={this.styles.previousVersionText}
                                                title={previousInstalledFrom || undefined}
                                            >{`(${this.props.context.t('previous')})`}</Box>
                                        ) : null}
                                        {latestVersion === version ? (
                                            <Box
                                                component="span"
                                                sx={this.styles.repoLatestVersionText}
                                            >
                                                (latest)
                                            </Box>
                                        ) : null}
                                        {stableVersion === version ? (
                                            <Box
                                                component="span"
                                                sx={this.styles.repoStableVersionText}
                                            >{`(${this.props.context.t('stable')})`}</Box>
                                        ) : null}
                                    </Typography>
                                    <Typography
                                        variant="body2"
                                        style={{ opacity: 0.7 }}
                                    >
                                        {AdapterGeneric.formatNews(news)}
                                    </Typography>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </div>
            </CustomModal>
        );
    }

    renderSetRatingDialog(): JSX.Element | null {
        if (!this.state.showSetRating) {
            return null;
        }
        return (
            <RatingDialog
                t={this.props.context.t}
                lang={this.props.context.lang}
                version={this.state.showSetRating.version}
                adapter={this.props.adapterName}
                issuesUrl={issuesUrl(getOfficialGitHubRepo(this.props.context.repository[this.props.adapterName]))}
                currentRating={this.state.showSetRating.rating}
                onClose={(update?: RatingDialogRepository | null) => {
                    if (update) {
                        this.props.context.updateRating(this.props.adapterName, update);
                    }
                    this.setState({ showSetRating: null, showDialog: false });
                }}
                uuid={this.props.context.uuid}
            />
        );
    }

    renderAdapterDeletionDialog(): JSX.Element | null {
        if (!this.state.adapterDeletionDialog) {
            return null;
        }
        return (
            <AdapterDeletionDialog
                adapter={this.props.adapterName}
                socket={this.props.context.socket}
                t={this.props.context.t}
                onClick={deleteCustom => this.delete(deleteCustom)}
                onClose={() => this.setState({ adapterDeletionDialog: false, showDialog: false })}
            />
        );
    }

    /**
     * Open adapter readme or docs
     */
    openInfoDialog(): void {
        const adapter = this.props.context.repository[this.props.adapterName];
        const lang = adapter.docs?.[this.props.context.lang] ? this.props.context.lang : 'en';

        window.open(AdminUtils.getDocsLinkForAdapter({ lang, adapterName: this.props.adapterName }), 'help');
    }

    /**
     * The news of the versions after the installed one
     *
     * @param all the news of all versions
     * @param sinceVersion instead of the version installed on this host, e.g. the oldest one on the other hosts
     */
    getNews(all = false, sinceVersion?: string): { version: string; news: string }[] {
        const adapter = this.props.context.repository[this.props.adapterName];
        const fromVersion = sinceVersion || this.props.context.installed[this.props.adapterName]?.version;
        const news: { version: string; news: string }[] = [];

        if (fromVersion && adapter?.news) {
            Object.keys(adapter.news).forEach(version => {
                try {
                    if (semver.gt(version, fromVersion) || all) {
                        let text: string;
                        if (typeof adapter.news![version] === 'object') {
                            text = this.props.noTranslation
                                ? adapter.news![version].en
                                : adapter.news![version][this.props.context.lang] || adapter.news![version].en;
                        } else {
                            text = adapter.news![version];
                        }

                        news.push({
                            version,
                            news: text,
                        });
                    }
                } catch {
                    // ignore it
                    console.warn(
                        `[ADAPTERS] Cannot compare "${version}" and "${fromVersion}" (${this.props.adapterName})`,
                    );
                }
            });
        }

        return news;
    }

    onUpload(): void {
        const adapter = this.props.context.repository[this.props.adapterName];
        const url = extractLicenseTextUrl(adapter);
        const licenseType = adapter.licenseInformation?.license || adapter.license;

        if (
            licenseType !== 'MIT' &&
            licenseType !== 'Apache-2.0' &&
            licenseType !== 'ISC' &&
            licenseType !== 'BSD-3-Clause' &&
            licenseType !== 'BSD-2-Clause' &&
            licenseType
        ) {
            this.setState({
                showLicenseDialog: {
                    url,
                    upload: true,
                    adapterName: this.props.adapterName,
                    licenseType,
                },
                showDialog: true,
            });
        } else {
            AdapterInstallDialog.upload(this.props.adapterName, this.props.context);
        }
    }

    delete(deleteCustom?: boolean): void {
        const { context, adapterName } = this.props;
        const host = context.currentHost;

        context.executeCommand(
            `del ${adapterName}${deleteCustom ? ' --custom' : ''}${context.expertMode ? ' --debug' : ''}`,
            host,
            exitCode => {
                if (exitCode) {
                    return;
                }
                // then on the other hosts which hold the package but no longer need it
                deleteAdapterWhereNotNeeded({
                    socket: context.socket,
                    adapter: adapterName,
                    exceptHost: host,
                    executeCommand: context.executeCommand,
                    debug: context.expertMode,
                }).catch(e => console.warn(`Cannot delete "${adapterName}" on the other hosts: ${e as Error}`));
            },
        );
    }

    /**
     * Update the adapter on the selected host and, if given, on other hosts with an older version, one after another
     *
     * @param version the version to update to
     * @param otherHosts names of the other hosts to update as well
     * @param otherHostsOnly the selected host has this version already: only the other hosts are updated
     */
    async update(version: string, otherHosts?: string[], otherHostsOnly?: boolean): Promise<void> {
        const { context, adapterName } = this.props;
        const currentHost = context.currentHost.replace(/^system\.host\./, '');
        const adminHost = context.adminHost.replace(/^system\.host\./, '');
        // admin updates itself on the host this page comes from through its web server: that restarts admin, so last
        const selfUpdate =
            adapterName === 'admin' &&
            (currentHost === adminHost || !!otherHosts?.includes(adminHost)) &&
            (await context.socket.checkFeatureSupported('ADAPTER_WEBSERVER_UPGRADE'));

        const run = (host: string): Promise<number | undefined> =>
            new Promise(resolve =>
                context.executeCommand(
                    `upgrade ${adapterName}@${version}${context.expertMode ? ' --debug' : ''}`,
                    `system.host.${host}`,
                    exitCode => resolve(exitCode),
                ),
            );

        if (!otherHostsOnly && (!selfUpdate || currentHost !== adminHost)) {
            if (otherHosts?.length) {
                // the other hosts only follow if the update on the selected host worked
                if (await run(currentHost)) {
                    return;
                }
            } else {
                // as before: without waiting for the end
                void run(currentHost);
                return;
            }
        }

        for (const host of otherHosts || []) {
            if (selfUpdate && host === adminHost) {
                continue;
            }
            // the command dialog shows one command at a time: the next host starts once the previous one ended
            await new Promise(resolve => setTimeout(resolve, 200));
            // an error on one of them does not stop the others, it stays in the log of the command dialog
            await run(host);
        }

        if (selfUpdate && (!otherHostsOnly || currentHost !== adminHost)) {
            context.setAdminUpgradeTo(version);
        }
    }

    rebuild(): void {
        this.props.context.executeCommand(
            `rebuild ${this.props.adapterName}${this.props.context.expertMode ? ' --debug' : ''}`,
        );
    }

    renderDialogs(): JSX.Element | null {
        if (!this.state.showDialog) {
            return null;
        }

        return (
            <>
                {this.renderAddInstanceDialog(this.props.context)}
                {this.renderLicenseDialog(this.props.context)}
                {this.renderUpdateAdapterDialog()}
                {this.renderAdapterInstallVersion()}
                {this.renderSetRatingDialog()}
                {this.renderAdapterDeletionDialog()}
                {this.renderAutoUpdateDialog()}
            </>
        );
    }
}

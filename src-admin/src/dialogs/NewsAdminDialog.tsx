import React, { useEffect, useState, type JSX } from 'react';
import semver from 'semver';

import { Button, Dialog, DialogActions, DialogContent, DialogTitle, CardMedia, Typography, Box } from '@mui/material';

import {
    Info as InfoIcon,
    Warning as WarningIcon,
    Cancel as CancelIcon,
    Check as CheckIcon,
    Public as WorldIcon,
} from '@mui/icons-material';

import { I18n, type IobTheme, Utils } from '@iobroker/gui-components';
import type { CompactAdapterInfo } from '@/types';
import { compareNumber } from '@/helpers/compareNumber';
import type { CompactInstanceInfo } from '@/components/Adapters/AdapterUpdateDialog';

const styles: Record<string, any> = {
    root: (theme: IobTheme) => ({
        backgroundColor: theme.palette.background.paper,
        width: '100%',
        height: 'auto',
        display: 'flex',
        borderRadius: '4px',
    }),
    paper: {
        maxWidth: 1000,
        width: '100%',
    },
    overflowHidden: {
        display: 'flex',
    },
    pre: {
        overflow: 'auto',
        m: '20px',
        '& p': {
            fontSize: 18,
        },
    },
    blockInfo: {
        right: 20,
        top: 10,
        position: 'absolute',
        display: 'flex',
        alignItems: 'center',
        color: 'silver',
    },
    img: {
        '& .news-admin-dialog-img': {
            marginLeft: 10,
            width: 45,
            height: 45,
            margin: 'auto 0',
            position: 'relative',
            '&:after': {
                content: '""',
                position: 'absolute',
                zIndex: 2,
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                background: 'url("img/no-image.svg") 100% 100% no-repeat',
                backgroundSize: 'cover',
                backgroundColor: '#fff',
            },
        },
    },
    img2: {
        width: 70,
        height: 70,
        m: '10px 0',
        borderRadius: '4px',
        position: 'relative',
        '&:after': {
            content: '""',
            position: 'absolute',
            zIndex: 2,
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'url("img/no-image.svg") 100% 100% no-repeat',
            backgroundSize: 'cover',
            backgroundColor: '#fff',
        },
    },
    link: {
        margin: '10px 0',
    },
};

const Status = ({ name }: { name: string }): JSX.Element => {
    switch (name) {
        case 'warning':
            return (
                <WarningIcon
                    className="news-admin-dialog-img"
                    style={{ color: '#ffca00' }}
                />
            );
        case 'info':
            return (
                <InfoIcon
                    className="news-admin-dialog-img"
                    style={{ color: '#007cff' }}
                />
            );
        case 'danger':
            return (
                <CancelIcon
                    className="news-admin-dialog-img"
                    style={{ color: '#ff2f2f' }}
                />
            );
        default:
            return (
                <InfoIcon
                    className="news-admin-dialog-img"
                    style={{ color: '#007cff' }}
                />
            );
    }
};

function checkActive(adapterName: string, instances: Record<string, CompactInstanceInfo>): boolean {
    return !!Object.keys(instances)
        .filter(id => id.startsWith(`adapter.system.${adapterName}.`))
        .find(id => instances[id].enabled);
}

function checkConditions(condition: string, installedVersion: string): boolean {
    if (condition.startsWith('equals')) {
        const vers = condition.substring(7, condition.length - 1).trim();
        return installedVersion === vers;
    }
    if (condition.startsWith('bigger') || condition.startsWith('greater')) {
        const vers = condition.substring(7, condition.length - 1).trim();
        try {
            return semver.gt(vers, installedVersion);
        } catch {
            return false;
        }
    }
    if (condition.startsWith('smaller')) {
        const vers = condition.substring(8, condition.length - 1).trim();
        try {
            return semver.lt(installedVersion, vers);
        } catch {
            return false;
        }
    }
    if (condition.startsWith('between')) {
        const vers1 = condition.substring(8, condition.indexOf(',')).trim();
        const vers2 = condition.substring(condition.indexOf(',') + 1, condition.length - 1).trim();
        try {
            return semver.gte(installedVersion, vers1) && semver.lte(installedVersion, vers2);
        } catch {
            return false;
        }
    }
    return true;
}

export type DbType = 'file' | 'jsonl' | 'redis';

interface Context {
    adapters: Record<string, CompactAdapterInfo>;
    instances: Record<string, CompactInstanceInfo>;
    nodeVersion: string;
    npmVersion: string;
    /** Installed js-controller version (core infrastructure, not a regular adapter) */
    jsControllerVersion: string;
    os: string;
    activeRepo: string[] | string;
    uuid?: string;
    lang: ioBroker.Languages;
    /** Current configured database for objects */
    objectsDbType: DbType;
    /** Number of objects in the database */
    noObjects: number;
}

interface Message {
    id: string;
    uuid: string;
    'date-start'?: number | string;
    'date-end'?: number | string;
    'node-version'?: string;
    'npm-version'?: string;
    os?: string;
    repo: string;
    conditions: {
        // bigger(x.x.x), smaller(x.x.x), equals(x.x.x), between(x.x.x, x.x.x)
        // eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents
        [adapter: string]: '!installed' | 'active' | '!active' | string;
    };
    title: Record<ioBroker.Languages, string>;
    content: Record<ioBroker.Languages, string>;
    class: 'info' | 'warning' | 'danger';
    created: string;
    /** Link destination */
    link?: string;
    /** Title of the link */
    linkTitle?: ioBroker.StringOrTranslated;
    /** E.g., a base64 encoded image like, data:image/png;base64,iVBORw0KG... */
    img?: 'string';
    /** e.g. >= 15000 to address installations with more than 15k objects */
    'number-of-objects'?: string;
    /** All object db types which this message is valid for */
    'objects-db-type'?: DbType[];
}

export interface ShowMessage {
    id: string;
    title: string;
    content: string;
    class: 'info' | 'warning' | 'danger';
    created: string;
    link?: string;
    linkTitle: string;
    img?: string;
}

export const checkMessages = (messages: Message[], lastMessageId: string, context: Context): ShowMessage[] => {
    const messagesToShow: ShowMessage[] = [];

    try {
        const today = Date.now();
        for (const message of messages) {
            if (!message) {
                continue;
            }

            if (message.id === lastMessageId) {
                break;
            }
            let showIt = true;

            if (showIt && message['date-start'] && new Date(message['date-start']).getTime() > today) {
                showIt = false;
            } else if (showIt && message['date-end'] && new Date(message['date-end']).getTime() < today) {
                showIt = false;
            } else if (showIt && message.conditions && Object.keys(message.conditions).length > 0) {
                let andConditions = true;
                if (message.conditions.or === 'true') {
                    andConditions = false;
                }
                const adapters = Object.keys(message.conditions).filter(key => key !== 'or');
                let conditionResult = true;
                for (let a = 0; a < adapters.length; a++) {
                    const adapter = context.adapters[adapters[a]];
                    const condition = message.conditions[adapters[a]];
                    if (condition) {
                        if (adapters[a] === 'js-controller') {
                            // js-controller is core infrastructure (always installed and active) and
                            // not a regular adapter, so its version comes from the installed controller.
                            if (condition === '!installed' || condition === '!active') {
                                conditionResult = false;
                            } else if (condition === 'installed' || condition === 'active') {
                                conditionResult = true;
                            } else if (context.jsControllerVersion) {
                                conditionResult = checkConditions(condition, context.jsControllerVersion);
                            }
                        } else if (!adapter && condition !== '!installed') {
                            conditionResult = false;
                        } else if (adapter && condition === '!installed') {
                            conditionResult = false;
                        } else if (adapter && condition === 'active') {
                            conditionResult = checkActive(adapters[a], context.instances);
                        } else if (adapter && condition === '!active') {
                            conditionResult = !checkActive(adapters[a], context.instances);
                        } else if (adapter) {
                            conditionResult = checkConditions(condition, adapter.v);
                        }
                    }
                    if (andConditions && !conditionResult) {
                        break;
                    } else if (!andConditions && conditionResult) {
                        break;
                    }
                }
                showIt = conditionResult;
            }

            if (showIt && message['node-version'] && context.nodeVersion) {
                showIt = checkConditions(message['node-version'], context.nodeVersion);
            }
            if (showIt && message['npm-version'] && context.npmVersion) {
                showIt = checkConditions(message['npm-version'], context.npmVersion);
            }
            if (showIt && message.os && context.os) {
                showIt = context.os === message.os;
            }
            if (showIt && message.repo) {
                // If multi-repo
                if (Array.isArray(context.activeRepo)) {
                    showIt = context.activeRepo.includes(message.repo);
                } else {
                    showIt = context.activeRepo === message.repo;
                }
            }
            if (showIt && message.uuid) {
                if (Array.isArray(message.uuid)) {
                    showIt = context.uuid && message.uuid.find(uuid => context.uuid === uuid);
                } else {
                    showIt = !!(context.uuid && context.uuid === message.uuid);
                }
            }

            if (showIt && message['number-of-objects']) {
                showIt = compareNumber(context.noObjects, message['number-of-objects']);
            }

            if (showIt && message['objects-db-type']) {
                if (!message['objects-db-type'].includes(context.objectsDbType)) {
                    showIt = false;
                }
            }

            if (showIt) {
                messagesToShow.push({
                    id: message.id,
                    title: message.title[context.lang] || message.title.en,
                    content: message.content[context.lang] || message.content.en,
                    class: message.class,
                    created: message.created,
                    link: message.link,
                    linkTitle:
                        (typeof message.linkTitle === 'object'
                            ? message.linkTitle[context.lang] || message.linkTitle.en
                            : message.linkTitle) || '',
                    img: message.img,
                });
            }
        }
    } catch {
        //  ignore
    }

    return messagesToShow;
};

function NewsAdminDialog({
    newsArr,
    current,
    onSetLastNewsId,
}: {
    newsArr: ShowMessage[];
    current: string | undefined;
    onSetLastNewsId: (id?: string) => void;
}): JSX.Element {
    // Start at the first entry the user has not seen yet. `-1` means everything was already read.
    const [startIndex] = useState(() => {
        const item = newsArr.find(el => el.id === current);
        if (!item) {
            return 0;
        }
        const index = newsArr.indexOf(item);
        return index + 1 < newsArr.length ? index + 1 : -1;
    });
    const [indexArr, setIndexArr] = useState(startIndex < 0 ? 0 : startIndex);

    useEffect(() => {
        if (startIndex < 0) {
            onSetLastNewsId();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Advancing is triggered by closing the current entry, so it belongs into the handler and not
    // into an effect that synchronizes state with itself.
    const onClose = (): void => {
        onSetLastNewsId(newsArr[indexArr].id);
        if (indexArr + 1 < newsArr.length) {
            setIndexArr(indexArr + 1);
        } else {
            onSetLastNewsId();
        }
    };

    const lang = I18n.getLanguage();
    const content = newsArr[indexArr].content.replace(/='([^']*)'/g, '="$1"');
    const title = newsArr[indexArr].title;

    const link = newsArr[indexArr].link;
    const linkTitle = newsArr[indexArr].linkTitle;
    return (
        <Dialog
            onClose={onClose}
            open={!0}
            sx={{ '& .MuiDialog-paper': styles.paper }}
        >
            <Box
                component="div"
                sx={{ ...styles.blockInfo, ...styles.img }}
            >
                {new Date(newsArr[indexArr].created).toLocaleDateString(lang)}
                <Status name={newsArr[indexArr].class} />
            </Box>
            <DialogTitle>{I18n.t('You have unread news!')}</DialogTitle>
            <DialogTitle>{title}</DialogTitle>
            <DialogContent
                style={styles.overflowHidden}
                dividers
            >
                <Box
                    component="div"
                    sx={styles.root}
                >
                    <Box
                        component="div"
                        sx={styles.pre}
                    >
                        {newsArr[indexArr]?.img && (
                            <CardMedia
                                sx={styles.img2}
                                component="img"
                                image={newsArr[indexArr].img}
                            />
                        )}
                        <Typography
                            variant="body2"
                            component="p"
                        >
                            {Utils.renderTextWithA(content.replace(/\n/g, '<br />'))}
                        </Typography>
                        {newsArr[indexArr]?.link && (
                            <Button
                                variant="contained"
                                style={styles.link}
                                onClick={() => window.open(newsArr[indexArr].link, '_blank')}
                                color="primary"
                            >
                                {linkTitle || I18n.t('Link')}
                            </Button>
                        )}
                    </Box>
                </Box>
            </DialogContent>
            <DialogActions>
                {link ? (
                    <Button
                        id="news-admin-dialog-more-info"
                        variant="contained"
                        onClick={() => {
                            const frame = window.open(link, '_blank');
                            frame?.focus();
                        }}
                        color="secondary"
                        startIcon={<WorldIcon />}
                    >
                        {linkTitle || I18n.t('Show more info')}
                    </Button>
                ) : null}
                <Button
                    id="news-admin-dialog-acknowledge"
                    variant="contained"
                    autoFocus
                    onClick={onClose}
                    color="primary"
                    startIcon={<CheckIcon />}
                >
                    {I18n.t('Acknowledge')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

export default NewsAdminDialog;

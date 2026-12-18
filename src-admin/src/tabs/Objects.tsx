import React, { Component, type JSX } from 'react';

import {
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    DialogContentText,
    Button,
    IconButton,
    Snackbar,
} from '@mui/material';

// icons
import { Cancel as IconCancel, Delete as IconDeleteOne } from '@mui/icons-material';

import {
    type AdminConnection,
    type IobTheme,
    type ThemeName,
    type ThemeType,
    type Translate,
    Router,
    ObjectBrowser,
    type ObjectBrowserClass,
    type ObjectBrowserFilter,
    type ObjectBrowserUsage,
    type TreeItemData,
    IconTrash,
} from '@iobroker/gui-components';

import type { ObjectEvent, ObjectsWorker } from '@/Workers/ObjectsWorker';

import ObjectCustomDialog from '../components/Object/ObjectCustomDialog';
import ObjectBrowserValue from '../components/Object/ObjectBrowserValue';
import ObjectBrowserEditObject from '../components/Object/ObjectBrowserEditObject';
import ObjectBrowserEditRole from '../components/Object/ObjectBrowserEditRole';
import ObjectAddNewObject from '../components/Object/ObjectAddNewObject';
import ObjectEditOfAccessControl from '../components/Object/ObjectEditOfAccessControl';
import ObjectViewFileDialog from '../components/Object/ObjectViewFileDialog';
import ObjectAliasEditor from '../components/Object/ObjectAliasEditor';
import ObjectMoveRenameDialog from '../components/Object/ObjectMoveRenameDialog';
import StateUsages from '../components/Object/StateUsages';
import { buildUsageMarkers, loadStateUsages } from '@/helpers/stateUsages';
import { ObjectImportFromTextDialog } from '@/components/Object/ObjectImportFromText';
import { hasPermission, OBJECT_DELETE, OBJECT_WRITE, STATE_WRITE } from '@/helpers/permissions';

const IconDeleteAll = IconDeleteOne;
const styles: Record<string, React.CSSProperties> = {
    buttonIcon: {
        marginRight: 4,
    },
    buttonAll: {
        color: '#FF0000',
    },
    id: {
        fontStyle: 'italic',
    },
    buttonText: {
        whiteSpace: 'nowrap',
    },
};

/** Modes of the object browser in the URL (`#tab-objects/<mode>/<id>`). Other names there, e.g. "system", are dialogs of the App */
const OBJECT_BROWSER_MODES = ['select', 'edit', 'settings', 'view'];

type ObjectsNavigation = { mode: 'select' | 'edit' | 'settings' | 'viewFile'; id: string };

interface ObjectsProps {
    t: Translate;
    lang: ioBroker.Languages;
    socket: AdminConnection;
    themeName: ThemeName;
    themeType: ThemeType;
    theme: IobTheme;
    expertMode: boolean;
    isFloatComma: boolean;
    dateFormat: string;
    objectsWorker: ObjectsWorker;
    statesOnly?: boolean;
    prefix?: string;
}

interface ObjectsState {
    selected: string;
    name: string;
    toast: string;
    deleteObjectShow: any;
    /** Where the IDs are used: `null` - not known yet, `undefined` - not offered (only administrators may read it) */
    usages: Record<string, ObjectBrowserUsage> | null | undefined;
    usagesLoading: boolean;
}

/**
 * The usages of the last time the tab was open: shown at once when it opens again, until the new ones are read.
 * Reading them asks every instance and can take seconds, so the tab does not wait for them.
 */
let lastUsages: Record<string, ObjectBrowserUsage> | null = null;

/** How long changes of objects are collected before the usages are read again: a save often changes several */
const USAGES_RELOAD_DELAY_MS = 1000;

/**
 * What of an object tells where states are used: the target of an alias, the members and the name of an enum (it
 * is the place shown in a marker), the custom settings and the source of a script. These are changed in this tab
 * too, and the markers must follow. `''` if the object tells nothing.
 *
 * @param id ID of the object
 * @param obj the object, `undefined` if deleted
 */
function getUsageSignature(id: string, obj: ioBroker.Object | null | undefined): string {
    const common = obj?.common as Record<string, any> | undefined;
    if (!common) {
        return '';
    }
    let own: unknown = null;
    if (id.startsWith('alias.')) {
        own = common.alias?.id ?? null;
    } else if (id.startsWith('enum.')) {
        own = [common.members ?? null, common.name ?? null];
    } else if (id.startsWith('script.js.')) {
        own = [common.source ?? null, common.enabled ?? null];
    }
    return own === null && !common.custom ? '' : JSON.stringify([common.custom ?? null, own]);
}

export default class Objects extends Component<ObjectsProps, ObjectsState> {
    private readonly dialogName: string;
    private filters: Record<string, any>;
    private readonly t: Translate;
    private readonly wordCache: Record<string, string>;
    /** The last navigation target from the URL, it is kept while a dialog of the App is open */
    private navigateTo: ObjectsNavigation | null = null;
    /** Counts the readings of the usages: only the answer of the last one is taken */
    private usagesRequest = 0;
    /** Reads the usages again after an object changed, see {@link onObjectsChanged} */
    private usagesReloadTimer: ReturnType<typeof setTimeout> | null = null;
    /**
     * {@link getUsageSignature} of every object that tells usages, as they were when the usages were read last.
     * Own copy: the objects of the worker are those of the connection, which stores a change before it tells it,
     * so the old object of a change is not known there.
     */
    private usageSignatures: Map<string, string> | null = null;
    private unmounted = false;

    constructor(props: ObjectsProps) {
        super(props);

        this.dialogName = 'AdminObjects';

        const filtersStr: string =
            (((window as any)._localStorage as Storage) || window.localStorage).getItem(
                `${this.dialogName || 'App'}.filters`,
            ) || '{}';

        try {
            this.filters = JSON.parse(filtersStr);
        } catch {
            this.filters = {};
        }

        const selected =
            (((window as any)._localStorage as Storage) || window.localStorage).getItem(
                `${this.dialogName || 'App'}.selected`,
            ) || '';

        this.state = {
            selected,
            name: '',
            toast: '',
            deleteObjectShow: null,
            usages: props.socket.isAdministrator() ? lastUsages : undefined,
            usagesLoading: false,
            // suppressDeleteConfirm: false,
        };
        this.t = this.translate;
        this.wordCache = {};
    }

    componentDidMount(): void {
        if (this.state.usages !== undefined) {
            this.props.objectsWorker.registerHandler(this.onObjectsChanged);
        }
    }

    componentWillUnmount(): void {
        this.unmounted = true;
        // the object browser keeps the subscription of the worker too, so it is not ended here
        this.props.objectsWorker.unregisterHandler(this.onObjectsChanged, true);
        if (this.usagesReloadTimer) {
            clearTimeout(this.usagesReloadTimer);
            this.usagesReloadTimer = null;
        }
    }

    /**
     * An alias got another target, a state was added to a room, ...: the markers must not show the old usages.
     * The objects tell only a part of the usages, but the instances may depend on them too, so all is read again.
     */
    private onObjectsChanged = (events: ObjectEvent[]): void => {
        // before the first reading, the tree is still loading and the usages are read after it anyway
        const signatures = this.usageSignatures;
        if (!signatures) {
            return;
        }
        let changed = false;
        for (const { id, obj } of events) {
            const signature = getUsageSignature(id, obj);
            if (signature !== (signatures.get(id) || '')) {
                changed = true;
                if (signature) {
                    signatures.set(id, signature);
                } else {
                    signatures.delete(id);
                }
            }
        }
        if (!changed) {
            return;
        }
        if (this.usagesReloadTimer) {
            clearTimeout(this.usagesReloadTimer);
        }
        this.usagesReloadTimer = setTimeout(() => {
            this.usagesReloadTimer = null;
            this.loadUsages();
        }, USAGES_RELOAD_DELAY_MS);
    };

    /**
     * Read where the IDs are used, in the background: it is started only when the tree is there, and the
     * patterns are matched in slices, so the table is neither delayed nor blocked by it
     */
    private loadUsages(): void {
        if (this.state.usages === undefined) {
            return;
        }
        const request = ++this.usagesRequest;
        this.setState({ usagesLoading: true });
        this.props.objectsWorker
            .getObjects()
            .then(async objects => {
                // taken before the usages are asked for: a change after it reads them again
                if (objects) {
                    const signatures = new Map<string, string>();
                    for (const [id, obj] of Object.entries(objects)) {
                        const signature = getUsageSignature(id, obj);
                        if (signature) {
                            signatures.set(id, signature);
                        }
                    }
                    this.usageSignatures = signatures;
                }
                return [await loadStateUsages(this.props.socket, undefined, this.props.lang), objects] as const;
            })
            .then(async ([collected, objects]) => {
                const stateIds = objects ? Object.keys(objects).filter(id => objects[id]?.type === 'state') : [];
                const usages = await buildUsageMarkers(collected, stateIds, this.props.t);
                if (!this.unmounted && request === this.usagesRequest) {
                    lastUsages = usages;
                    this.setState({ usages, usagesLoading: false });
                }
            })
            .catch((e: unknown) => {
                // e.g. no administrator: the tab works as before, only without the markers
                console.warn(`Cannot read where the objects are used: ${e instanceof Error ? e.message : String(e)}`);
                if (!this.unmounted && request === this.usagesRequest) {
                    this.setState({ usagesLoading: false });
                }
            });
    }

    /** The URL shows a dialog of the App (e.g., the system settings) and not a route of the object browser */
    private static isAppDialogOpen(): boolean {
        const dialog = Router.getLocation().dialog;
        return !!dialog && !OBJECT_BROWSER_MODES.includes(dialog);
    }

    translate = (word: string, arg1: any, arg2: any): string => {
        if (arg1 !== undefined) {
            return this.props.t(word, arg1, arg2);
        }

        if (!this.wordCache[word]) {
            this.wordCache[word] = this.props.t(word);
        }

        return this.wordCache[word];
    };

    onDelete(withChildren?: boolean): void {
        const id = this.state.deleteObjectShow.id;
        if (withChildren) {
            this.props.socket
                .delObjects(id, true)
                .then(() => this.setState({ toast: this.t('All deleted') }))
                .catch(e => window.alert(`Cannot delete object: ${e}`));

            this.setState({ deleteObjectShow: null });
        } else {
            this.props.socket.delObject(id, false).catch(e => window.alert(`Cannot delete object: ${e}`));
            this.setState({ deleteObjectShow: null });
        }
    }

    renderToast(): JSX.Element {
        return (
            <Snackbar
                key="toast"
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                open={!!this.state.toast}
                autoHideDuration={3000}
                onClose={() => this.setState({ toast: '' })}
                message={this.state.toast}
                action={
                    <IconButton
                        size="small"
                        aria-label="close"
                        color="inherit"
                        onClick={() => this.setState({ toast: '' })}
                    >
                        <IconCancel fontSize="small" />
                    </IconButton>
                }
            />
        );
    }

    renderDeleteDialog(): JSX.Element | null {
        if (!this.state.deleteObjectShow) {
            return null;
        }
        return (
            <Dialog
                key="delete"
                maxWidth="md"
                open={!0}
                onClose={() => this.setState({ deleteObjectShow: null })}
                aria-labelledby="delete-object-dialog-title"
                aria-describedby="delete-object-dialog-description"
            >
                <DialogTitle id="delete-object-dialog-title">
                    {this.state.deleteObjectShow.hasChildren ? this.t('Delete object(s)') : this.t('Delete object')}:{' '}
                    <span style={styles.id}>{this.state.deleteObjectShow.id}</span>
                </DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {this.t('Are you sure?')}
                        {/* <FormControlLabel
                            control={<Checkbox
                                checked={this.state.suppressDeleteConfirm}
                                onChange={() => {
                                    this.setState({suppressDeleteConfirm: true});

                                }}
                                name="checkedA" />
                            }
                            label="Secondary"
                        /> */}
                    </DialogContentText>
                    {this.state.deleteObjectShow.exists || this.state.deleteObjectShow.hasChildren ? (
                        <StateUsages
                            socket={this.props.socket}
                            id={this.state.deleteObjectShow.id}
                            withChildren={this.state.deleteObjectShow.hasChildren}
                            t={this.t}
                            lang={this.props.lang}
                            compact
                            onNavigate={() => this.setState({ deleteObjectShow: null })}
                        />
                    ) : null}
                </DialogContent>
                <DialogActions>
                    {this.state.deleteObjectShow.hasChildren ? (
                        <Button
                            variant="contained"
                            color="grey"
                            sx={{ '& .MuiButton-text': styles.buttonText }}
                            onClick={() => this.onDelete(true)}
                            startIcon={<IconDeleteAll style={styles.buttonAll} />}
                        >
                            {this.t('Delete with children', this.state.deleteObjectShow.childrenCount)}
                        </Button>
                    ) : null}
                    {this.state.deleteObjectShow.exists ? (
                        <Button
                            variant="contained"
                            sx={{ '& .MuiButton-text': styles.buttonText }}
                            onClick={() => this.onDelete(false)}
                            color="primary"
                            startIcon={<IconTrash />}
                            autoFocus
                        >
                            {this.t('Delete one item')}
                        </Button>
                    ) : null}
                    <Button
                        variant="contained"
                        color="grey"
                        onClick={() => this.setState({ deleteObjectShow: null })}
                        startIcon={<IconCancel />}
                    >
                        {this.t('ra_Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    render(): (JSX.Element | null)[] {
        // Derive the browser's navigation target from the URL hash `#tab-objects/<mode>/<id>`.
        // The ObjectBrowser stays URL-agnostic; we translate the route here and back (onNavigateTo).
        // A dialog of the App (e.g., the system settings) replaces the route of the browser in the URL.
        // Meanwhile, the last target is kept and nothing is reported, otherwise the browser would write
        // its selection back into the URL and close the dialog immediately.
        if (!Objects.isAppDialogOpen()) {
            const location = Router.getLocation();
            this.navigateTo =
                location.tab === 'tab-objects' && location.id
                    ? {
                          mode: (location.dialog === 'view'
                              ? 'viewFile'
                              : location.dialog || 'select') as ObjectsNavigation['mode'],
                          id: location.id,
                      }
                    : null;
        }
        const navigateTo = this.navigateTo;
        // what the user may not do is not offered: the server would refuse it anyway
        const mayWriteObjects = hasPermission(this.props.socket, OBJECT_WRITE);
        const mayWriteStates = hasPermission(this.props.socket, STATE_WRITE);
        const mayDeleteObjects = hasPermission(this.props.socket, OBJECT_DELETE);

        return [
            this.renderToast(),
            <ObjectBrowser
                key="browser"
                navigateTo={navigateTo}
                onNavigateTo={(nav: ObjectsNavigation | null) => {
                    if (Objects.isAppDialogOpen()) {
                        return;
                    }
                    if (!nav?.id) {
                        Router.doNavigate('tab-objects');
                    } else {
                        Router.doNavigate('tab-objects', nav.mode === 'viewFile' ? 'view' : nav.mode, nav.id);
                    }
                }}
                dialogName="admin"
                objectsWorker={this.props.objectsWorker}
                defaultFilters={this.filters}
                style={{ width: '100%', height: '100%' }}
                socket={this.props.socket}
                selected={navigateTo?.id || this.state.selected}
                expertMode={this.props.expertMode}
                isFloatComma={this.props.isFloatComma}
                dateFormat={this.props.dateFormat}
                t={this.t}
                lang={this.props.lang}
                themeName={this.props.themeName}
                themeType={this.props.themeType}
                theme={this.props.theme}
                objectCustomDialog={ObjectCustomDialog as unknown as React.ComponentType<any>}
                objectBrowserValue={ObjectBrowserValue as unknown as React.ComponentType<any>}
                objectBrowserEditObject={ObjectBrowserEditObject as unknown as React.ComponentType<any>}
                objectBrowserEditRole={
                    mayWriteObjects ? (ObjectBrowserEditRole as unknown as React.ComponentType<any>) : undefined
                }
                objectBrowserViewFile={ObjectViewFileDialog as unknown as React.ComponentType<any>}
                objectBrowserAliasEditor={ObjectAliasEditor as unknown as React.ComponentType<any>}
                objectMoveRenameDialog={ObjectMoveRenameDialog}
                objectBrowserInsertJsonObjects={ObjectImportFromTextDialog}
                router={Router}
                onObjectDelete={
                    mayDeleteObjects
                        ? (id: string, hasChildren: boolean, objectExists: boolean, childrenCount: number) =>
                              this.setState({
                                  deleteObjectShow: {
                                      id,
                                      hasChildren,
                                      exists: objectExists,
                                      childrenCount,
                                  },
                              })
                        : undefined
                }
                onFilterChanged={(filterConfig: ObjectBrowserFilter) => {
                    this.filters = filterConfig;
                    (((window as any)._localStorage as Storage) || window.localStorage).setItem(
                        `${this.dialogName || 'App'}.filters`,
                        JSON.stringify(filterConfig),
                    );
                }}
                onSelect={(selected: string | string[]) => {
                    if (Array.isArray(selected)) {
                        (((window as any)._localStorage as Storage) || window.localStorage).setItem(
                            `${this.dialogName || 'App'}.selected`,
                            selected[0] || '',
                        );
                    } else {
                        (((window as any)._localStorage as Storage) || window.localStorage).setItem(
                            `${this.dialogName || 'App'}.selected`,
                            selected || '',
                        );
                    }
                }}
                onAllLoaded={() => this.loadUsages()}
                usages={this.state.usages}
                usagesLoading={this.state.usagesLoading}
                onUsageClick={(id: string) => Router.doNavigate('tab-objects', 'edit', id, 'usages')}
                onUsagesReload={() => this.loadUsages()}
                objectEditBoolean={mayWriteObjects}
                objectAddBoolean={mayWriteObjects}
                objectStatesView
                objectImportExport
                objectEditOfAccessControl={mayWriteObjects}
                notEditable={!mayWriteObjects && !mayWriteStates}
                objectsNotEditable={!mayWriteObjects}
                modalNewObject={(context: ObjectBrowserClass) => (
                    <ObjectAddNewObject
                        objects={context.objects}
                        expertMode={this.props.expertMode}
                        setObject={(id, data) =>
                            this.props.socket.setObject(id, data).catch(error => window.alert(error))
                        }
                        selected={context.state.modalNewObj?.id || ''}
                        initialType={context.state.modalNewObj?.initialType}
                        initialStateType={context.state.modalNewObj?.initialStateType}
                        onClose={() => context.setState({ modalNewObj: null })}
                        onApply={() => context.setState({ modalNewObj: null })}
                    />
                )}
                modalEditOfAccessControl={(context: ObjectBrowserClass, objData: TreeItemData) => (
                    <ObjectEditOfAccessControl
                        theme={this.props.theme}
                        themeType={this.props.themeType}
                        extendObject={(id: string, data: Partial<ioBroker.Object>): void => {
                            this.props.socket.extendObject(id, data).catch(error => window.alert(error));

                            objData.aclTooltip = undefined;
                        }}
                        // The clicked object, not the selected one: the dialog can also be opened from the context menu
                        selected={objData.obj ? objData.id : ''}
                        // If an object is virtual, it has no obj attribute
                        modalEmptyId={objData.obj ? '' : objData.id}
                        objects={context.objects}
                        t={this.t}
                        onClose={() =>
                            context.setState({ modalEditOfAccess: false, modalEditOfAccessObjData: undefined })
                        }
                        onApply={() =>
                            context.setState({ modalEditOfAccess: false, modalEditOfAccessObjData: undefined })
                        }
                    />
                )}
            />,
            this.renderDeleteDialog(),
        ];
    }
}

import React, { useEffect, useRef } from 'react';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { TouchBackend } from 'react-dnd-touch-backend';

import {
    Checkbox,
    Fab,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField,
    Tooltip,
    InputAdornment,
    IconButton,
    Select,
    MenuItem,
    Typography,
} from '@mui/material';

import {
    Add as AddIcon,
    Menu as DragHandleIcon,
    SettingsBackupRestore as RestoreIcon,
    Close as CloseIcon,
} from '@mui/icons-material';

import { I18n, DialogConfirm, type Translate, type ThemeType, InfoBox, IconTrash } from '@iobroker/gui-components';

import type { AdminGuiConfig, ioBrokerObject } from '@/types';
import IsVisible from '@/components/IsVisible';
import { AUTO_UPGRADE_OPTIONS_MAPPING, AUTO_UPGRADE_SETTINGS } from '@/helpers/utils';
import AdminUtils from '../../helpers/AdminUtils';
import BaseSystemSettingsDialog from './BaseSystemSettingsDialog';

const styles: Record<string, any> = {
    tabPanel: {
        width: '100%',
        height: '100% ',
        overflow: 'auto',
        overflowX: 'hidden',
        padding: 15,
        // backgroundColor: blueGrey[ 50 ]
    },
    table: {
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
    },
    buttonPanel: {
        paddingBottom: 20,
        display: 'flex',
    },
    descriptionPanel: {
        width: '100%',
        backgroundColor: 'transparent',
        marginLeft: 40,
        border: 'none',
        display: 'flex',
        alignItems: 'center',
    },
    dragColumn: {
        width: 32,
    },
    enableColumn: {
        width: 110,
    },
    stableColumn: {
        width: 80,
    },
    upgradePolicyColumn: {
        width: 190,
        textAlign: 'center',
    },
    buttonColumn: {
        width: 80,
    },
    nameRow: {
        width: 220,
    },
    input: {
        width: '100%',
    },
    checkboxError: {
        // the icon: the first child of the checkbox is its hidden input, not the box
        '& .MuiSvgIcon-root': {
            color: '#FF0000',
        },
    },
    fabButton: {
        marginRight: 8,
        width: 44,
        height: 44,
    },
    tooltip: {
        pointerEvents: 'none',
    },
};

export type Repository = Record<string, ioBroker.RepositoryInformation>;

type RepositoryArray = Array<{ title: string; link: string }>;

function repoToArray(repos: Repository): RepositoryArray {
    return AdminUtils.objectMap(repos, (repo, name) => ({
        title: name,
        link: repo.link,
    }));
}

function arrayToRepo(array: RepositoryArray): Repository {
    const result: Repository = {};
    for (const item of array) {
        // @ts-expect-error will be fixed in js-controller
        result[item.title] = { link: item.link };
    }

    return result;
}

/** react-dnd item type for a draggable repository row. */
const REPO_ROW_TYPE = 'repo-row';

interface DragItem {
    index: number;
}

interface DraggableRepoRowProps {
    index: number;
    disabled: boolean;
    /** Tooltip shown on the drag handle. */
    dragTitle: string;
    /** Reorder callback: move the row from `dragIndex` to `hoverIndex`. */
    onMove: (dragIndex: number, hoverIndex: number) => void;
    children: React.ReactNode;
}

/**
 * One reorderable table row. Dragging starts only from the handle in the first cell (mirroring the
 * former `react-sortable-hoc` `useDragHandle`); the whole row is the drop target and the drag
 * preview. The list is reordered live while hovering, like the previous implementation.
 */
function DraggableRepoRow({ index, disabled, dragTitle, onMove, children }: DraggableRepoRowProps): React.JSX.Element {
    const ref = useRef<HTMLTableRowElement>(null);
    const handleRef = useRef<HTMLSpanElement>(null);

    const [, drop] = useDrop<DragItem>({
        accept: REPO_ROW_TYPE,
        hover(item, monitor) {
            if (!ref.current || item.index === index) {
                return;
            }
            const dragIndex = item.index;
            const hoverIndex = index;
            const hoverRect = ref.current.getBoundingClientRect();
            const hoverMiddleY = (hoverRect.bottom - hoverRect.top) / 2;
            const clientOffset = monitor.getClientOffset();
            if (!clientOffset) {
                return;
            }
            const hoverClientY = clientOffset.y - hoverRect.top;
            // Only reorder once the cursor passes the middle of the hovered row (prevents flicker).
            if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) {
                return;
            }
            if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) {
                return;
            }
            onMove(dragIndex, hoverIndex);
            // Mutate the monitor item so the next hover compares against the new position.
            item.index = hoverIndex;
        },
    });

    const [{ isDragging }, drag, preview] = useDrag({
        type: REPO_ROW_TYPE,
        item: (): DragItem => ({ index }),
        canDrag: () => !disabled,
        collect: monitor => ({ isDragging: monitor.isDragging() }),
    });

    // Drag only from the handle; the whole row is the drop target and the drag preview.
    // Wired in an effect because refs must not be touched while rendering.
    useEffect(() => {
        drag(handleRef);
        preview(drop(ref));
    }, [drag, drop, preview]);

    return (
        <TableRow
            ref={ref}
            className="float_row"
            style={{ opacity: isDragging ? 0 : 1 }}
        >
            <TableCell
                style={styles.dragColumn}
                className="float_cell"
                title={dragTitle}
            >
                <span
                    ref={handleRef}
                    style={{ display: 'inline-flex', cursor: disabled ? 'default' : 'grab' }}
                >
                    <DragHandleIcon style={{ marginTop: 8 }} />
                </span>
            </TableCell>
            {children}
        </TableRow>
    );
}

interface RepositoriesDialogProps {
    t: Translate;
    data: ioBrokerObject<{ repositories: Repository }>;
    dataAux: ioBrokerObject<object, { activeRepo: string | string[] }>;
    multipleRepos: boolean;
    repoInfo: Repository;
    saving: boolean;
    onChange: (
        data: ioBrokerObject<{ repositories: Repository }> | undefined,
        dataAux?: ioBrokerObject<object, { activeRepo: string | string[] }>,
    ) => void;
    adminGuiConfig: AdminGuiConfig;
    themeType: ThemeType;
}

interface RepositoriesDialogState {
    error: boolean;
    confirm: boolean;
    confirmValue: {
        newData: ioBrokerObject<object, { activeRepo: string | string[] }>;
        error: boolean;
    } | null;
}

export default class RepositoriesDialog extends BaseSystemSettingsDialog<
    RepositoriesDialogProps,
    RepositoriesDialogState
> {
    constructor(props: RepositoriesDialogProps) {
        super(props);
        // an active repository that is not in the list (any more) does not count: nothing can be read from it
        const repos = (
            typeof this.props.dataAux.common.activeRepo === 'string'
                ? [this.props.dataAux.common.activeRepo]
                : this.props.dataAux.common.activeRepo
        ).filter(r => r && this.props.data?.native?.repositories?.[r]);

        this.state = {
            error: !repos.length,
            confirm: false,
            confirmValue: null,
        };
    }

    onValueChanged(value: any, id: string, name: 'title' | 'link'): void {
        const newData = AdminUtils.clone(this.props.data);
        const array = repoToArray(newData.native.repositories);
        const item = array.find(element => element.title === id);
        const oldTitle = item?.title;
        if (item) {
            item[name] = value;
        }
        newData.native.repositories = arrayToRepo(array);

        let newConfig;
        if (
            ((typeof this.props.dataAux.common.activeRepo === 'string' &&
                this.props.dataAux.common.activeRepo === id) ||
                (typeof this.props.dataAux.common.activeRepo !== 'string' &&
                    this.props.dataAux.common.activeRepo.includes(id))) &&
            name === 'title'
        ) {
            newConfig = this.getUpdateDefaultRepo(value, newData, oldTitle, value);
        }

        this.props.onChange(newData, newConfig);
    }

    onDelete(id: string): void {
        const newData = AdminUtils.clone(this.props.data);
        const array = repoToArray(newData.native.repositories);
        const index = array.findIndex(element => element.title === id);
        array.splice(index, 1);
        newData.native.repositories = arrayToRepo(array);
        if (this.props.dataAux.common.activeRepo === id) {
            if (Object.keys(newData.native.repositories).length) {
                // set first repo as active
                this.props.onChange(newData, this.getUpdateDefaultRepo(Object.keys(newData.native.repositories)[0]));
            } else {
                this.props.onChange(newData, this.getUpdateDefaultRepo(''));
            }
        } else {
            this.props.onChange(newData);
        }
    }

    onAdd = (): void => {
        const newData = AdminUtils.clone(this.props.data);
        const array = repoToArray(newData.native.repositories);
        array.push({
            title: '__',
            link: '',
        });
        newData.native.repositories = arrayToRepo(array);
        this.props.onChange(newData);
    };

    onRestore = (): void => {
        const newData = AdminUtils.clone(this.props.data);
        newData.native.repositories = {
            // @ts-expect-error will be fixed in js-controller
            stable: {
                link: 'http://download.iobroker.net/sources-dist.json',
            },
            // @ts-expect-error will be fixed in js-controller
            beta: {
                link: 'http://download.iobroker.net/sources-dist-latest.json',
            },
        };
        // Store old information if already read
        const oldStable = Object.keys(this.props.data.native.repositories).find(
            name => this.props.data.native.repositories[name].link === newData.native.repositories.stable.link,
        );
        if (oldStable) {
            if (newData.native.repositories.stable.json) {
                newData.native.repositories.stable.json = this.props.data.native.repositories[oldStable].json;
            }
            if (newData.native.repositories.stable.hash) {
                newData.native.repositories.stable.hash = this.props.data.native.repositories[oldStable].hash;
            }
            if (newData.native.repositories.stable.time) {
                newData.native.repositories.stable.time = this.props.data.native.repositories[oldStable].time;
            }
        }
        const oldBeta = Object.keys(this.props.data.native.repositories).find(
            name => this.props.data.native.repositories[name].link === newData.native.repositories.beta.link,
        );
        if (oldBeta) {
            if (newData.native.repositories.beta.json) {
                newData.native.repositories.beta.json = this.props.data.native.repositories[oldBeta].json;
            }
            if (newData.native.repositories.beta.hash) {
                newData.native.repositories.beta.hash = this.props.data.native.repositories[oldBeta].hash;
            }
            if (newData.native.repositories.beta.time) {
                newData.native.repositories.beta.time = this.props.data.native.repositories[oldBeta].time;
            }
        }

        const newConfig: ioBrokerObject<Record<string, unknown>, { activeRepo: string | string[] }> = AdminUtils.clone(
            this.props.dataAux,
        );
        if (!this.props.multipleRepos) {
            newConfig.common.activeRepo = 'stable';
            this.props.onChange(newData, newConfig);
            return;
        }
        newConfig.common.activeRepo = ['stable'];
        newConfig.common.adapterAutoUpgrade = { repositories: {}, defaultPolicy: 'none' };

        this.props.onChange(newData, newConfig);
    };

    getUpdateDefaultRepo = (
        newRepo: string,
        newData?: ioBrokerObject<{ repositories: Repository }>,
        oldTitle?: string,
        newTitle?: string,
    ): ioBrokerObject<object, { activeRepo: string | string[] }> => {
        const newConfig = AdminUtils.clone(this.props.dataAux);
        if (!this.props.multipleRepos) {
            newConfig.common.activeRepo = newRepo;
            return newConfig;
        }
        newData = newData || AdminUtils.clone(this.props.data);
        if (oldTitle !== undefined && newTitle !== undefined && typeof newConfig.common.activeRepo !== 'string') {
            const pos = newConfig.common.activeRepo.indexOf(oldTitle);
            if (pos !== -1) {
                newConfig.common.activeRepo[pos] = newTitle;
            }
        }

        if (typeof newConfig.common.activeRepo === 'string' && newConfig.common.activeRepo) {
            newConfig.common.activeRepo = [newConfig.common.activeRepo];
        }
        newConfig.common.activeRepo = newConfig.common.activeRepo || [];
        if (typeof newConfig.common.activeRepo !== 'string') {
            if (!newConfig.common.activeRepo.includes(newRepo)) {
                // sort activeRepo anew
                const items = repoToArray(newData.native.repositories);
                newConfig.common.activeRepo.sort((a, b) => {
                    const indexA = items.findIndex(item => item.title === a);
                    const indexB = items.findIndex(item => item.title === b);
                    return indexA - indexB;
                });
            }
        }

        return newConfig;
    };

    onMove = (dragIndex: number, hoverIndex: number): void => {
        const newData = AdminUtils.clone(this.props.data);
        const items = repoToArray(newData.native.repositories);
        const [item] = items.splice(dragIndex, 1);
        items.splice(hoverIndex, 0, item);
        newData.native.repositories = arrayToRepo(items);

        const newConfig = AdminUtils.clone(this.props.dataAux);

        if (typeof newConfig.common.activeRepo === 'string') {
            newConfig.common.activeRepo = [newConfig.common.activeRepo];
        }

        // sort activeRepo anew
        newConfig.common.activeRepo.sort((a, b) => {
            const indexA = items.findIndex(it => it.title === a);
            const indexB = items.findIndex(it => it.title === b);
            return indexA - indexB;
        });

        this.props.onChange(newData, newConfig);
    };

    onChangeActiveRepo(
        newData: ioBrokerObject<object, { activeRepo: string | string[] }>,
        error: boolean,
        showWarning: boolean,
    ): void {
        if (showWarning) {
            this.setState({ confirm: true, confirmValue: { newData, error } });
        } else {
            this.setState({ error }, () => this.props.onChange(undefined, newData));
        }
    }

    renderDialogConfirm(): React.JSX.Element | null {
        if (this.state.confirm) {
            return (
                <DialogConfirm
                    text={this.props.t('confirm_change_repo')}
                    onClose={result => {
                        const value = this.state.confirmValue;
                        this.setState({ confirm: false, confirmValue: null }, () => {
                            if (result) {
                                this.setState({ error: !!value?.error }, () =>
                                    this.props.onChange(undefined, value?.newData),
                                );
                            }
                        });
                    }}
                />
            );
        }
        return null;
    }

    renderSortableItem(item: RepositoryArray[number], index: number): React.JSX.Element {
        const errorName =
            !item.title ||
            item.title.trimStart() !== item.title ||
            (item.title.length < 3 && !!item.title.match(/^\d+$/));

        return (
            <DraggableRepoRow
                key={index}
                index={index}
                disabled={this.props.saving}
                dragTitle={this.props.t('Drag and drop to reorder')}
                onMove={this.onMove}
            >
                <TableCell
                    style={styles.enableColumn}
                    className="float_cell"
                >
                    {index + 1}
                    {this.props.multipleRepos ? (
                        <Checkbox
                            disabled={
                                this.props.adminGuiConfig.admin?.settings?.activeRepo === false || this.props.saving
                            }
                            sx={this.state.error ? styles.checkboxError : undefined}
                            title={this.state.error ? I18n.t('At least one repo must be selected') : ''}
                            checked={
                                typeof this.props.dataAux.common.activeRepo === 'string'
                                    ? this.props.dataAux.common.activeRepo === item.title
                                    : this.props.dataAux.common.activeRepo.includes(item.title)
                            }
                            onChange={() => {
                                let showWarning = false;
                                const newData = AdminUtils.clone(this.props.dataAux);
                                if (typeof newData.common.activeRepo === 'string') {
                                    newData.common.activeRepo = [newData.common.activeRepo];
                                }
                                // An active repository that is not in the list cannot be unchecked here: it goes
                                // with any change, e.g. "Beta (latest)" after the list was set back to its defaults
                                newData.common.activeRepo = newData.common.activeRepo.filter(
                                    r => this.props.data.native.repositories[r],
                                );
                                let pos = newData.common.activeRepo.indexOf(item.title);
                                if (pos === -1) {
                                    newData.common.activeRepo.push(item.title);
                                    // newData.common.activeRepo.sort();
                                    // sort repos according to order of repos
                                    const arr = repoToArray(this.props.data.native.repositories);
                                    newData.common.activeRepo.sort((a, b) => {
                                        const indexA = arr.findIndex(it => it.title === a);
                                        const indexB = arr.findIndex(it => it.title === b);
                                        return indexA - indexB;
                                    });

                                    showWarning = item.title.toLowerCase().startsWith('beta');
                                } else {
                                    newData.common.activeRepo.splice(pos, 1);
                                }

                                if (
                                    item.title.toLowerCase().startsWith('beta') &&
                                    newData.common.activeRepo.find(r => r.toLowerCase().startsWith('stable'))
                                ) {
                                    pos = newData.common.activeRepo.findIndex(r =>
                                        r.toLowerCase().startsWith('stable'),
                                    );
                                    newData.common.activeRepo.splice(pos, 1);
                                } else if (
                                    item.title.toLowerCase().startsWith('stable') &&
                                    newData.common.activeRepo.find(r => r.toLowerCase().startsWith('beta'))
                                ) {
                                    pos = newData.common.activeRepo.findIndex(r => r.toLowerCase().startsWith('beta'));
                                    newData.common.activeRepo.splice(pos, 1);
                                }

                                const _error = !newData.common.activeRepo.length;
                                this.onChangeActiveRepo(newData, _error, showWarning);
                            }}
                        />
                    ) : null}
                </TableCell>
                <TableCell
                    style={styles.stableColumn}
                    className="float_cell"
                >
                    <Tooltip
                        title={I18n.t(
                            'Flag will be automatically detected as repository will be read for the first time',
                        )}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <span>
                            <Checkbox
                                disabled
                                checked={this.props.repoInfo[item.title]?.stable}
                                indeterminate={!this.props.repoInfo[item.title]}
                            />
                        </span>
                    </Tooltip>
                </TableCell>
                <TableCell
                    style={styles.upgradePolicyColumn}
                    className="float_cell"
                >
                    <Tooltip
                        title={I18n.t('Allow automatic adapter upgrades for this repository')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <span>
                            <Checkbox
                                disabled={this.props.saving}
                                checked={this.props.dataAux.common?.adapterAutoUpgrade?.repositories[item.title]}
                                onChange={e => {
                                    const sysConfig = AdminUtils.clone(this.props.dataAux);

                                    if (!sysConfig.common.adapterAutoUpgrade) {
                                        sysConfig.common.adapterAutoUpgrade = {
                                            repositories: {},
                                            defaultPolicy: 'none',
                                        };
                                    }

                                    sysConfig.common.adapterAutoUpgrade.repositories[item.title] = e.target.checked;

                                    this.props.onChange(this.props.data, sysConfig);
                                }}
                            />
                        </span>
                    </Tooltip>
                </TableCell>
                <TableCell
                    style={styles.nameRow}
                    className="float_cell"
                >
                    <TextField
                        variant="standard"
                        disabled={this.props.saving}
                        value={item.title}
                        style={styles.input}
                        className="xs-centered"
                        onChange={evt => this.onValueChanged(evt.target.value, item.title, 'title')}
                        slotProps={{
                            inputLabel: {
                                shrink: true,
                            },
                            input: {
                                endAdornment: item.title ? (
                                    <InputAdornment position="end">
                                        <IconButton
                                            disabled={this.props.saving}
                                            tabIndex={-1}
                                            size="small"
                                            onClick={() => this.onValueChanged('', item.title, 'title')}
                                        >
                                            <CloseIcon />
                                        </IconButton>
                                    </InputAdornment>
                                ) : null,
                            },
                        }}
                        error={errorName}
                        helperText={errorName ? I18n.t('Invalid name') : undefined}
                    />
                </TableCell>
                <TableCell className="grow_cell float_cell">
                    <TextField
                        disabled={this.props.saving}
                        variant="standard"
                        id={`default_${index}`}
                        value={item.link}
                        style={styles.input}
                        className="xs-centered"
                        onChange={evt => this.onValueChanged(evt.target.value, item.title, 'link')}
                        slotProps={{
                            inputLabel: {
                                shrink: true,
                            },
                            input: {
                                readOnly: false,
                                endAdornment: item.link ? (
                                    <InputAdornment position="end">
                                        <IconButton
                                            disabled={this.props.saving}
                                            tabIndex={-1}
                                            size="small"
                                            onClick={() => this.onValueChanged('', item.title, 'link')}
                                        >
                                            <CloseIcon />
                                        </IconButton>
                                    </InputAdornment>
                                ) : null,
                            },
                        }}
                    />
                </TableCell>
                <TableCell
                    style={styles.buttonColumn}
                    className="float_cell"
                >
                    <Fab
                        disabled={this.props.saving}
                        size="small"
                        color="secondary"
                        aria-label="add"
                        onClick={() => this.onDelete(item.title)}
                    >
                        <IconTrash />
                    </Fab>
                </TableCell>
            </DraggableRepoRow>
        );
    }

    renderSortableList(items: RepositoryArray): React.JSX.Element {
        return (
            <Table style={styles.table}>
                <TableHead>
                    <TableRow className="float_row">
                        <TableCell
                            style={styles.dragColumn}
                            className="float_cell"
                        />
                        <TableCell
                            style={styles.enableColumn}
                            className="float_cell"
                        >
                            {this.props.multipleRepos ? I18n.t('Active') : ''}
                        </TableCell>
                        <TableCell
                            style={styles.stableColumn}
                            className="float_cell"
                        >
                            {I18n.t('Stable')}
                        </TableCell>
                        <TableCell
                            style={styles.upgradePolicyColumn}
                            className="float_cell"
                        >
                            {I18n.t('Auto-Upgrade')}
                        </TableCell>
                        <TableCell
                            style={styles.nameRow}
                            className="float_cell"
                        >
                            {this.props.t('name')}
                        </TableCell>
                        <TableCell className="grow_cell float_cell">{this.props.t('link')}</TableCell>
                        <TableCell
                            style={styles.buttonColumn}
                            className="float_cell"
                        >
                            {' '}
                        </TableCell>
                    </TableRow>
                </TableHead>
                <TableBody>{items.map((item, index) => this.renderSortableItem(item, index))}</TableBody>
            </Table>
        );
    }

    /**
     * Render the auto upgrade policy
     */
    renderAutoUpgradePolicy(): React.JSX.Element {
        const policy: ioBroker.AutoUpgradePolicy =
            this.props.dataAux.common.adapterAutoUpgrade?.defaultPolicy || 'none';
        const activatedRepos = this.props.dataAux.common.adapterAutoUpgrade?.repositories || {};

        return (
            <div style={{ display: 'flex', marginLeft: 20, flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'baseline' }}>
                    <Typography>
                        {I18n.t('Allow only the following upgrades to be performed automatically:')}
                    </Typography>
                    <Select
                        variant="standard"
                        sx={{ marginLeft: 1, marginBottom: 1 }}
                        value={policy}
                        disabled={this.props.saving}
                        onChange={e => {
                            const sysConfig = AdminUtils.clone(this.props.dataAux);

                            if (!sysConfig.common.adapterAutoUpgrade) {
                                sysConfig.common.adapterAutoUpgrade = { repositories: {}, defaultPolicy: 'none' };
                            }

                            sysConfig.common.adapterAutoUpgrade.defaultPolicy = e.target.value;

                            this.props.onChange(this.props.data, sysConfig);
                        }}
                    >
                        {AUTO_UPGRADE_SETTINGS.map(option => (
                            <MenuItem
                                value={option}
                                key={option}
                            >
                                {option === 'none' ? I18n.t('none') : AUTO_UPGRADE_OPTIONS_MAPPING[option]}
                            </MenuItem>
                        ))}
                    </Select>
                </div>
                <IsVisible value={!!(activatedRepos.beta || activatedRepos['Beta (latest)']) && policy !== 'none'}>
                    <InfoBox type="warning">{I18n.t('repo_update_hint')}</InfoBox>
                </IsVisible>
                <IsVisible value={policy === 'major'}>
                    <InfoBox type="warning">
                        {I18n.t(
                            'The current selected configuration will allow to automatically pull in incompatible changes of this adapter!',
                        )}
                    </InfoBox>
                </IsVisible>
            </div>
        );
    }

    render(): React.JSX.Element {
        const items = repoToArray(this.props.data.native.repositories);

        return (
            <div style={styles.tabPanel}>
                {this.renderDialogConfirm()}
                <div style={styles.buttonPanel}>
                    <Fab
                        size="small"
                        color="primary"
                        disabled={this.props.saving}
                        aria-label="add"
                        onClick={this.onAdd}
                        style={styles.fabButton}
                        title={this.props.t('Add new line to the repository list')}
                    >
                        <AddIcon />
                    </Fab>
                    <Fab
                        size="small"
                        disabled={this.props.saving}
                        onClick={this.onRestore}
                        style={styles.fabButton}
                        title={this.props.t('Restore repository list to default')}
                    >
                        <RestoreIcon />
                    </Fab>
                    {this.renderAutoUpgradePolicy()}
                </div>
                {/* The shared App-level DndProvider only wraps the drawer, so this dialog (rendered in
                    the main content area) needs its own context — mirroring Users/Enums. */}
                <DndProvider backend={AdminUtils.isTouchDevice() ? TouchBackend : HTML5Backend}>
                    <TableContainer>{this.renderSortableList(items)}</TableContainer>
                </DndProvider>
            </div>
        );
    }
}

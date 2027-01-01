import React, { useState } from 'react';

import {
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Grid,
    Button,
    FormControlLabel,
    Switch,
    TextField,
    Box,
} from '@mui/material';

import {
    TextFields as TextFieldsIcon,
    Description as DescriptionIcon,
    LocalOffer as LocalOfferIcon,
    Pageview as PageviewIcon,
    ColorLens as ColorLensIcon,
    Image as ImageIcon,
    Close as CloseIcon,
    Check as CheckIcon,
} from '@mui/icons-material';

import { Utils, IconPicker, type Translate } from '@iobroker/gui-components';
import { IOTextField, IOColorPicker } from '../IOFields/Fields';

const styles: Record<string, React.CSSProperties> = {
    contentRoot: {
        // it is sx
        padding: '16px 24px',
    },
    dialogTitle: {
        borderBottom: '1px solid #00000020',
        padding: 0,
        width: '100%',
    },
    dialogActions: {
        borderTop: '1px solid #00000020',
        width: '100%',
    },
    dialog: {},
    iconPreview: {
        height: 32,
        width: 32,
    },
    colorPicker: {},
    formIcon: {
        margin: 10,
        opacity: 0.6,
    },
    formContainer: {
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
    },
    formControl: {
        display: 'flex',
        padding: '0 0 24px 0',
        flexGrow: 1000,
    },
};

interface EnumEditDialogProps {
    enum: ioBroker.EnumObject;
    enums: ioBroker.EnumObject[];
    isNew: boolean;
    onChange: (newItem: ioBroker.EnumObject) => void;
    saveData: () => Promise<void>;
    onClose: () => void;
    changed: boolean;
    t: Translate;
    lang: ioBroker.Languages;
    getName: (text: ioBroker.StringOrTranslated) => string;
    innerWidth: number;
    /**
     * Edits a member of the categories (a device, channel or state) instead of a category:
     * the ID stays, the name may be empty, the icons are the ones of devices
     */
    objectMode?: boolean;
}
const name2Id = (name: string): string =>
    name
        .replace(Utils.FORBIDDEN_CHARS, '_')
        .replace(/\s/g, '_')
        .replace(/\./g, '_')
        .replace(/,/g, '_')
        .replace(/__/g, '_')
        .replace(/__/g, '_')
        .toLowerCase();

const getShortId = (_id: string): string => _id.split('.').pop() || '';

const changeShortId = (_id: string, short: string): string => {
    const idArray = _id.split('.');
    idArray[idArray.length - 1] = short;
    return idArray.join('.');
};

/** The languages of ioBroker, with their own names (as in the system settings) */
const LANGUAGES: { id: ioBroker.Languages; title: string }[] = [
    { id: 'en', title: 'English' },
    { id: 'de', title: 'Deutsch' },
    { id: 'ru', title: 'Русский' },
    { id: 'pt', title: 'Português' },
    { id: 'nl', title: 'Nederlands' },
    { id: 'fr', title: 'Français' },
    { id: 'it', title: 'Italiano' },
    { id: 'es', title: 'Español' },
    { id: 'pl', title: 'Polski' },
    { id: 'uk', title: 'Українська' },
    { id: 'zh-cn', title: '简体中文' },
];

const STORAGE_KEY = 'Enums.allLanguages';

function getStorage(): Storage {
    return ((window as any)._localStorage as Storage) || window.localStorage;
}

/** The text exactly as stored for this language: a plain text is the same in all languages */
function getExactText(text: ioBroker.StringOrTranslated | undefined, lang: ioBroker.Languages): string {
    if (text && typeof text === 'object') {
        return text[lang] || '';
    }
    return text ? String(text) : '';
}

/** What the GUI shows for a language without its own text */
function getFallbackText(text: ioBroker.StringOrTranslated | undefined, lang: ioBroker.Languages): string {
    if (text && typeof text === 'object') {
        return text[lang] || text.en || Object.values(text).find(value => value) || '';
    }
    return text ? String(text) : '';
}

/**
 * Sets the text of one language and keeps the others.
 * A plain text stays plain while it is edited in one language only (`translate` false);
 * as soon as a language is edited explicitly, it becomes an object: the plain text stays in English and in the language of the GUI.
 */
function setText(
    text: ioBroker.StringOrTranslated | undefined,
    lang: ioBroker.Languages,
    value: string,
    guiLang: ioBroker.Languages,
    translate: boolean,
): ioBroker.StringOrTranslated {
    if (!text || typeof text !== 'object') {
        if (!translate) {
            return value;
        }
        const plain = text ? String(text) : '';
        text = plain ? { en: plain, [guiLang]: plain } : ({} as ioBroker.Translated);
    }
    const result: Partial<Record<ioBroker.Languages, string>> = { ...text };
    if (value) {
        result[lang] = value;
    } else {
        delete result[lang];
    }
    const languages = Object.keys(result) as ioBroker.Languages[];
    if (!languages.length) {
        return '';
    }
    return result as ioBroker.Translated;
}

export default function EnumEditDialog(props: EnumEditDialogProps): React.JSX.Element {
    const [allLanguages, setAllLanguages] = useState<boolean>(() => getStorage().getItem(STORAGE_KEY) === 'true');
    const idExists = props.enums.find(enumItem => enumItem._id === props.enum._id);

    let canSave = props.objectMode || (!!getShortId(props.enum._id) && !!props.getName(props.enum.common.name));

    if (!props.objectMode && props.isNew && idExists && canSave) {
        canSave = false;
    }

    const changeName = (lang: ioBroker.Languages, value: string): void => {
        const newData: ioBroker.EnumObject = JSON.parse(JSON.stringify(props.enum));
        // The ID of a new category follows the name in the language of the GUI as long as it was made from it.
        // An existing one keeps its ID: adding a translation must not rename it.
        if (
            props.isNew &&
            lang === props.lang &&
            !props.enum.common.dontDelete &&
            name2Id(props.getName(newData.common.name)) === getShortId(newData._id)
        ) {
            newData._id = changeShortId(newData._id, name2Id(value));
        }
        newData.common.name = setText(newData.common.name, lang, value, props.lang, allLanguages);
        props.onChange(newData);
    };

    const changeDesc = (lang: ioBroker.Languages, value: string): void => {
        const newData: ioBroker.EnumObject = JSON.parse(JSON.stringify(props.enum));
        newData.common.desc = setText(newData.common.desc, lang, value, props.lang, allLanguages);
        props.onChange(newData);
    };

    const narrow = props.innerWidth < 600;

    const renderLanguages = (): React.JSX.Element => {
        // the language of the GUI first, then English, then the others
        const languages = [
            ...LANGUAGES.filter(l => l.id === props.lang),
            ...LANGUAGES.filter(l => l.id !== props.lang),
        ];
        const name = props.enum.common.name;
        const desc = props.enum.common.desc;

        return (
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: narrow ? '1fr' : '120px 1fr 1fr',
                    columnGap: 2,
                    rowGap: narrow ? 0.5 : 0.75,
                    alignItems: 'end',
                }}
            >
                {narrow ? null : (
                    <>
                        <Box sx={{ fontSize: 12, opacity: 0.7 }}>{props.t('Language')}</Box>
                        <Box sx={{ fontSize: 12, opacity: 0.7 }}>{props.t('Name')}</Box>
                        <Box sx={{ fontSize: 12, opacity: 0.7 }}>{props.t('Description')}</Box>
                    </>
                )}
                {languages.map(l => {
                    const current = l.id === props.lang;
                    return (
                        <React.Fragment key={l.id}>
                            <Box
                                sx={{
                                    fontSize: 14,
                                    fontWeight: current ? 'bold' : undefined,
                                    pb: narrow ? 0 : 0.75,
                                    pt: narrow ? 1.5 : 0,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                }}
                                title={l.id}
                            >
                                {l.title}
                            </Box>
                            <TextField
                                variant="standard"
                                size="small"
                                autoComplete="off"
                                value={getExactText(name, l.id)}
                                placeholder={narrow ? props.t('Name') : getFallbackText(name, l.id)}
                                onChange={e => changeName(l.id, e.target.value)}
                                slotProps={{
                                    htmlInput: { lang: l.id, 'aria-label': `${props.t('Name')} (${l.title})` },
                                }}
                            />
                            <TextField
                                variant="standard"
                                size="small"
                                autoComplete="off"
                                value={getExactText(desc, l.id)}
                                placeholder={narrow ? props.t('Description') : getFallbackText(desc, l.id)}
                                onChange={e => changeDesc(l.id, e.target.value)}
                                slotProps={{
                                    htmlInput: { lang: l.id, 'aria-label': `${props.t('Description')} (${l.title})` },
                                }}
                            />
                        </React.Fragment>
                    );
                })}
            </Box>
        );
    };

    return (
        <Dialog
            fullWidth={props.innerWidth < 500 || allLanguages}
            maxWidth={allLanguages ? 'md' : 'sm'}
            open={!0}
            onClose={(_event, reason) => {
                if (reason !== 'backdropClick' && reason !== 'escapeKeyDown') {
                    props.onClose();
                }
            }}
        >
            <DialogTitle
                style={{
                    ...styles.dialogTitle,
                    padding: '6px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                }}
            >
                <span style={{ flexGrow: 1 }}>{props.t(props.objectMode ? 'Edit object' : 'Enum parameters')}</span>
                <FormControlLabel
                    style={{ marginRight: 0 }}
                    control={
                        <Switch
                            checked={allLanguages}
                            onChange={e => {
                                setAllLanguages(e.target.checked);
                                getStorage().setItem(STORAGE_KEY, e.target.checked ? 'true' : 'false');
                            }}
                        />
                    }
                    label={<span style={{ fontSize: 14 }}>{props.t('All languages')}</span>}
                />
            </DialogTitle>
            <DialogContent sx={{ '&.MuiDialogContent-root': styles.contentRoot }}>
                <Grid
                    container
                    spacing={2}
                    style={styles.dialog}
                >
                    {allLanguages ? null : (
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="Name"
                                t={props.t}
                                value={getExactText(props.enum.common.name, props.lang)}
                                placeholder={getFallbackText(props.enum.common.name, props.lang)}
                                onChange={(value: string) => changeName(props.lang, value)}
                                autoComplete="off"
                                icon={TextFieldsIcon}
                                styles={styles}
                            />
                        </Grid>
                    )}
                    {props.objectMode ? null : (
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="ID edit"
                                t={props.t}
                                disabled={props.enum.common.dontDelete}
                                value={props.enum._id.split('.')[props.enum._id.split('.').length - 1]}
                                onChange={(value: string) => {
                                    const newData: ioBroker.EnumObject = JSON.parse(JSON.stringify(props.enum));
                                    newData._id = changeShortId(newData._id, name2Id(value));
                                    props.onChange(newData);
                                }}
                                icon={LocalOfferIcon}
                                styles={styles}
                            />
                        </Grid>
                    )}
                    <Grid size={{ xs: 12, md: props.objectMode && allLanguages ? 12 : 6 }}>
                        <IOTextField
                            label={props.objectMode ? 'ID' : 'ID preview'}
                            t={props.t}
                            disabled
                            value={props.enum._id}
                            icon={PageviewIcon}
                            styles={styles}
                        />
                    </Grid>
                    {allLanguages ? (
                        <Grid size={12}>{renderLanguages()}</Grid>
                    ) : (
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="Description"
                                t={props.t}
                                value={getExactText(props.enum.common.desc, props.lang)}
                                placeholder={getFallbackText(props.enum.common.desc, props.lang)}
                                onChange={(value: string) => changeDesc(props.lang, value)}
                                icon={DescriptionIcon}
                                styles={styles}
                            />
                        </Grid>
                    )}
                    <Grid size={{ xs: 12, md: 6 }}>
                        <IconPicker
                            label={props.t('Icon')}
                            onlyDevices={props.objectMode || props.enum._id.startsWith('enum.functions.')}
                            onlyRooms={!props.objectMode && props.enum._id.startsWith('enum.rooms.')}
                            value={props.enum.common.icon}
                            onChange={(fileBlob: string) => {
                                const newData: ioBroker.EnumObject = JSON.parse(JSON.stringify(props.enum));
                                newData.common.icon = fileBlob;
                                props.onChange(newData);
                            }}
                            previewStyle={styles.iconPreview}
                            icon={ImageIcon}
                            customStyles={styles}
                        />
                    </Grid>
                    <Grid size={{ xs: 12, md: 6 }}>
                        <IOColorPicker
                            label="Color"
                            value={props.enum.common.color || ''}
                            previewStyle={styles.iconPreview}
                            onChange={(color: string) => {
                                const newData: ioBroker.EnumObject = JSON.parse(JSON.stringify(props.enum));
                                newData.common.color = color;
                                props.onChange(newData);
                            }}
                            icon={ColorLensIcon}
                            style={styles.colorPicker}
                            styles={styles}
                            t={props.t}
                        />
                    </Grid>
                </Grid>
            </DialogContent>
            <DialogActions style={styles.dialogActions}>
                <Button
                    variant="contained"
                    color="primary"
                    autoFocus
                    onClick={() => props.saveData()}
                    disabled={!canSave || !props.changed}
                    startIcon={<CheckIcon />}
                >
                    {props.t('Save')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    onClick={props.onClose}
                    startIcon={<CloseIcon />}
                >
                    {props.t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

import React, { Component, type JSX } from 'react';

import { Dialog, DialogTitle, DialogContent, DialogActions, Grid, Button } from '@mui/material';
import {
    TextFields as TextFieldsIcon,
    LocalOffer as LocalOfferIcon,
    Description as DescriptionIcon,
    Pageview as PageviewIcon,
    Person as PersonIcon,
    VpnKey as VpnKeyIcon,
    ColorLens as ColorLensIcon,
    Image as ImageIcon,
    Close as IconCancel,
    Check as IconCheck,
    PersonOff as PersonOffIcon,
    PhonelinkErase as TwoFactorOffIcon,
} from '@mui/icons-material';

import { Utils, IconPicker, type Translate } from '@iobroker/gui-components';

import { adminHref } from '@/helpers/utils';

import { IOTextField, IOColorPicker } from '../IOFields/Fields';
import AdminUtils from '../../helpers/AdminUtils';

import User1 from '../../assets/users/user1.svg';
import User2 from '../../assets/users/user2.svg';
import User3 from '../../assets/users/user3.svg';
import User4 from '../../assets/users/user4.svg';
import User5 from '../../assets/users/user5.svg';
import User6 from '../../assets/users/user6.svg';
import User7 from '../../assets/users/user7.svg';
import User8 from '../../assets/users/user8.svg';
import User9 from '../../assets/users/user9.svg';
import User10 from '../../assets/users/user10.svg';
import User11 from '../../assets/users/user11.svg';
import User12 from '../../assets/users/user12.svg';

const USER_ICONS = [User1, User2, User3, User4, User5, User6, User7, User8, User9, User10, User11, User12];

const styles: Record<string, React.CSSProperties> = {
    contentRoot: {
        padding: '16px 24px',
    },
};

interface UserEditDialogProps {
    t: Translate;
    onClose: () => void;
    users: ioBroker.UserObject[];
    user: ioBroker.UserObject;
    /** If user creation or edit dialog */
    isNew: boolean;
    onChange: (user: ioBroker.UserObject) => void;
    saveData: (originalId: string | null) => Promise<void>;
    innerWidth: number;
    getText: (text: ioBroker.StringOrTranslated | undefined) => string;
    styles: Record<string, React.CSSProperties>;
}

interface UserEditDialogState {
    originalId: string | null;
    passwordRepeat: string;
    /** Serialized user as it was when the dialog opened, to detect unsaved changes */
    originalData: string;
}

export default class UserEditDialog extends Component<UserEditDialogProps, UserEditDialogState> {
    constructor(props: UserEditDialogProps) {
        super(props);
        this.state = {
            originalId: props.user._id,
            passwordRepeat: props.user.common.password,
            originalData: JSON.stringify(props.user),
        };
    }

    componentDidMount(): void {
        if (this.props.isNew) {
            const icon = USER_ICONS[Math.round(Math.random() * (USER_ICONS.length - 1))];

            if (icon) {
                void Utils.getSvg(icon).then((fileBlob: string) => {
                    const newData: ioBroker.UserObject = Utils.clone(this.props.user) as ioBroker.UserObject;
                    newData.common.icon = fileBlob;
                    this.props.onChange(newData);
                });
            }
        }
    }

    render(): React.JSX.Element {
        const idExists = this.props.users.find(user => user._id === this.props.user._id);
        const idChanged = this.props.user._id !== this.state.originalId;

        const getShortId = (_id: string): string => _id.split('.').pop() || '';

        const name2Id = (name: string): string =>
            name
                .replace(Utils.FORBIDDEN_CHARS, '_')
                .replace(/\s/g, '_')
                .replace(/\./g, '_')
                .replace(/,/g, '_')
                .replace(/__/g, '_')
                .replace(/__/g, '_')
                .toLowerCase();

        const changeShortId = (_id: string, short: string): string => {
            const idArray = _id.split('.');
            idArray[idArray.length - 1] = short;
            return idArray.join('.');
        };

        const description = this.props.getText(this.props.user.common.desc);
        const name = this.props.getText(this.props.user.common.name);

        const errorPassword = AdminUtils.checkPassword((this.props.user.common as any).password);
        const errorPasswordRepeat = AdminUtils.checkPassword(
            (this.props.user.common as any).password,
            this.state.passwordRepeat,
        );

        // Offer "save" only once something was actually edited. A new user is always saveable.
        const changed = this.props.isNew || JSON.stringify(this.props.user) !== this.state.originalData;

        let canSave = this.props.user._id !== 'system.user.' && !errorPassword && !errorPasswordRepeat && changed;

        if (this.props.isNew && idExists) {
            canSave = false;
        } else if (idExists && idChanged) {
            canSave = false;
        }

        return (
            <Dialog
                fullWidth={this.props.innerWidth < 500}
                open={!0}
                onClose={(_event, reason) => {
                    if (reason !== 'backdropClick' && reason !== 'escapeKeyDown') {
                        this.props.onClose();
                    }
                }}
            >
                <DialogTitle style={{ ...this.props.styles.dialogTitle, padding: 12 }}>
                    {this.props.t('User parameters')}
                </DialogTitle>
                <DialogContent
                    sx={{
                        '&.MuiDialogContent-root': {
                            ...(this.props.innerWidth < 500 ? this.props.styles.narrowContent : undefined),
                            ...styles.contentRoot,
                        },
                    }}
                >
                    <Grid
                        container
                        spacing={this.props.innerWidth < 500 ? 1 : 4}
                        style={this.props.styles.dialog}
                    >
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="Name"
                                t={this.props.t}
                                value={name}
                                onChange={value => {
                                    const newData: ioBroker.UserObject = Utils.clone(
                                        this.props.user,
                                    ) as ioBroker.UserObject;
                                    if (
                                        !this.props.user.common.dontDelete &&
                                        name2Id(this.props.getText(newData.common.name)) === getShortId(newData._id)
                                    ) {
                                        newData._id = changeShortId(
                                            newData._id,
                                            name2Id(value),
                                        ) as ioBroker.ObjectIDs.User;
                                    }
                                    newData.common.name = value;
                                    this.props.onChange(newData);
                                }}
                                autoComplete="new-password"
                                icon={TextFieldsIcon}
                                styles={this.props.styles}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="ID edit"
                                t={this.props.t}
                                disabled={this.props.user.common.dontDelete}
                                value={this.props.user._id.split('.')[this.props.user._id.split('.').length - 1]}
                                onChange={value => {
                                    const newData: ioBroker.UserObject = Utils.clone(
                                        this.props.user,
                                    ) as ioBroker.UserObject;
                                    newData._id = changeShortId(newData._id, name2Id(value)) as ioBroker.ObjectIDs.User;
                                    this.props.onChange(newData);
                                }}
                                icon={LocalOfferIcon}
                                styles={this.props.styles}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="ID preview"
                                t={this.props.t}
                                disabled
                                value={this.props.user._id}
                                icon={PageviewIcon}
                                styles={this.props.styles}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="Description"
                                t={this.props.t}
                                value={description}
                                onChange={value => {
                                    const newData: ioBroker.UserObject = Utils.clone(
                                        this.props.user,
                                    ) as ioBroker.UserObject;
                                    newData.common.desc = value;
                                    this.props.onChange(newData);
                                }}
                                icon={DescriptionIcon}
                                styles={this.props.styles}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="Password"
                                t={this.props.t}
                                value={this.props.user.common.password}
                                error={errorPassword ? this.props.t(errorPassword) : undefined}
                                onChange={value => {
                                    const newData: ioBroker.UserObject = Utils.clone(
                                        this.props.user,
                                    ) as ioBroker.UserObject;
                                    newData.common.password = value;
                                    this.props.onChange(newData);
                                }}
                                type="password"
                                autoComplete="new-password"
                                icon={VpnKeyIcon}
                                styles={this.props.styles}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOTextField
                                label="Password repeat"
                                t={this.props.t}
                                value={this.state.passwordRepeat}
                                error={errorPasswordRepeat ? this.props.t(errorPasswordRepeat) : undefined}
                                onChange={value => this.setState({ passwordRepeat: value })}
                                type="password"
                                autoComplete="new-password"
                                icon={VpnKeyIcon}
                                styles={this.props.styles}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IconPicker
                                icons={USER_ICONS}
                                label={this.props.t('Icon')}
                                // t={this.props.t}
                                // lang={this.props.lang}
                                value={this.props.user.common.icon}
                                onChange={fileBlob => {
                                    const newData: ioBroker.UserObject = Utils.clone(
                                        this.props.user,
                                    ) as ioBroker.UserObject;
                                    newData.common.icon = fileBlob;
                                    this.props.onChange(newData);
                                }}
                                previewStyle={this.props.styles.iconPreview}
                                icon={ImageIcon}
                                // classes={this.props.classes}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <IOColorPicker
                                label="Color"
                                t={this.props.t}
                                value={this.props.user.common.color || ''}
                                previewStyle={this.props.styles.iconPreview}
                                onChange={color => {
                                    const newData: ioBroker.UserObject = Utils.clone(
                                        this.props.user,
                                    ) as ioBroker.UserObject;
                                    newData.common.color = color;
                                    this.props.onChange(newData);
                                }}
                                icon={ColorLensIcon}
                                style={this.props.styles.colorPicker}
                                styles={this.props.styles}
                            />
                        </Grid>
                    </Grid>
                    {!this.props.isNew ? this.renderOidcButton() : null}
                    {!this.props.isNew ? this.renderTwoFactorButton() : null}
                </DialogContent>

                <DialogActions>
                    <Button
                        variant="contained"
                        color="primary"
                        autoFocus
                        onClick={() => this.props.saveData(this.props.isNew ? null : this.state.originalId)}
                        disabled={!canSave}
                        startIcon={<IconCheck />}
                    >
                        {this.props.t('Save')}
                    </Button>
                    <Button
                        variant="contained"
                        color="grey"
                        onClick={this.props.onClose}
                        startIcon={<IconCancel />}
                    >
                        {this.props.t('Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    /**
     * Render the button that switches the two-factor authentication of the user off, e.g. after a lost phone.
     * Users switch it on only for themselves (menu of the logged-in user), because only they can scan the QR code.
     * It is switched off here like the single sign-on is disconnected: by removing it from the object and saving,
     * so that a later "Save" of this dialog does not write it back.
     */
    renderTwoFactorButton(): JSX.Element | null {
        if (!this.props.user.common?.externalAuthentication?.totp) {
            return null;
        }

        return (
            <Button
                variant="contained"
                color="secondary"
                fullWidth
                startIcon={<TwoFactorOffIcon />}
                sx={{ marginTop: 2 }}
                onClick={async () => {
                    if (
                        !window.confirm(
                            this.props.t(
                                '2fa_disable_confirm',
                                (this.state.originalId || this.props.user._id).replace(/^system\.user\./, ''),
                            ),
                        )
                    ) {
                        return;
                    }
                    delete this.props.user.common.externalAuthentication?.totp;
                    await this.props.saveData(this.state.originalId);
                }}
            >
                {this.props.t('2fa_disable_for_user')}
            </Button>
        );
    }

    /**
     * Render the button for OIDC connect/disconnect
     */
    renderOidcButton(): JSX.Element | null {
        if (window.ssoActive !== 'true') {
            // SSO is not active, do not show the button
            return null;
        }

        return !this.props.user.common?.externalAuthentication?.oidc ? (
            <Button
                variant="contained"
                color="secondary"
                fullWidth
                onClick={() => {
                    window.location.href = adminHref(
                        `sso?redirectUrl=${encodeURIComponent(`${window.origin}${adminHref('#tab-users')}`)}&method=register&user=${encodeURIComponent((this.state.originalId || this.props.user._id).replace(/^system\.user\./, ''))}`,
                    );
                }}
                startIcon={<PersonIcon />}
                sx={{ marginTop: 2 }}
            >
                {this.props.t('Add Single-Sign On')}
            </Button>
        ) : (
            <Button
                variant="contained"
                color="secondary"
                fullWidth
                startIcon={<PersonOffIcon />}
                sx={{ marginTop: 2 }}
                onClick={async () => {
                    delete this.props.user.common.externalAuthentication?.oidc;
                    await this.props.saveData(this.state.originalId);
                    window.alert('Single-Sign On disconnected!');
                }}
            >
                {this.props.t('Disconnect Single-Sign On')}
            </Button>
        );
    }
}

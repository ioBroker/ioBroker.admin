import React, { type JSX } from 'react';
import { Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Button } from '@mui/material';

import { Close as IconCancel } from '@mui/icons-material';

import { type Translate, IconTrash } from '@iobroker/gui-components';
import EntityIcon from '@/components/EntityIcon';

interface GroupDeleteDialogProps {
    t: Translate;
    onClose: () => void;
    group: ioBroker.GroupObject;
    deleteGroup: (groupId: string) => void;
    styles: Record<string, React.CSSProperties>;
    getText: (text: ioBroker.StringOrTranslated | undefined) => string;
}

export default function GroupDeleteDialog(props: GroupDeleteDialogProps): JSX.Element {
    return (
        <Dialog
            open={!0}
            onClose={props.onClose}
        >
            <DialogTitle>{props.t('Please confirm')}</DialogTitle>
            <DialogContent>
                <DialogContentText>
                    <EntityIcon
                        type="group"
                        src={props.group.common.icon}
                        size={24}
                    />
                    {props.t('Do you want to delete group %s?', props.getText(props.group.common.name))}
                </DialogContentText>
            </DialogContent>
            <DialogActions style={props.styles.dialogActions}>
                <Button
                    variant="contained"
                    color="primary"
                    onClick={() => props.deleteGroup(props.group._id)}
                    startIcon={<IconTrash />}
                >
                    {props.t('Delete')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    autoFocus
                    onClick={props.onClose}
                    startIcon={<IconCancel />}
                >
                    {props.t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

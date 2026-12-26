/**
 * Creates the documentation of the installation as a Markdown file (#3886). The admin backend writes it, see
 * `src/lib/documentation.ts`.
 */
import React, { useEffect, useRef, useState, type JSX } from 'react';

import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    LinearProgress,
} from '@mui/material';
import { Close as CloseIcon, Description as DocumentationIcon } from '@mui/icons-material';

import type { AdminConnection, Translate } from '@iobroker/gui-components';

import { sendPushRequest } from '@/helpers/pushRequest';

/** The backend asks every instance for at most 25 s, in parallel, and then writes the file */
const REQUEST_TIMEOUT_MS = 90_000;

interface DocumentationDialogProps {
    socket: AdminConnection;
    t: Translate;
    lang: ioBroker.Languages;
    onClose: () => void;
}

/** Offer a text as a file to download */
function downloadText(name: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // the browser needs the URL until it started the download
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `iobroker-documentation-2026-12-31.md`, by the local date */
function fileName(date: Date): string {
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `iobroker-documentation-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.md`;
}

export default function DocumentationDialog(props: DocumentationDialogProps): JSX.Element {
    const { socket, t, lang, onClose } = props;
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState('');
    const closed = useRef(false);

    useEffect(() => {
        closed.current = false;
        return () => {
            closed.current = true;
        };
    }, []);

    const create = async (): Promise<void> => {
        setCreating(true);
        setError('');
        try {
            const result = await sendPushRequest<{ markdown?: string; error?: string } | null>(
                socket,
                await socket.getCurrentInstance(),
                'admin:getDocumentation',
                { lang },
                REQUEST_TIMEOUT_MS,
            );
            if (closed.current) {
                return;
            }
            if (!result?.markdown) {
                throw new Error(result?.error || 'No answer');
            }
            downloadText(fileName(new Date()), result.markdown);
            onClose();
        } catch (e: unknown) {
            if (!closed.current) {
                setError(t('The documentation could not be created: %s', e instanceof Error ? e.message : String(e)));
                setCreating(false);
            }
        }
    };

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="sm"
            fullWidth
        >
            <DialogTitle>{t('Export documentation')}</DialogTitle>
            <DialogContent>
                <DialogContentText sx={{ mb: 2 }}>
                    {t(
                        'Creates a manual of this installation as a Markdown file: hosts, instances, rooms and devices, and what depends on each device.',
                    )}
                </DialogContentText>
                <Alert
                    severity="info"
                    sx={{ mb: 2 }}
                >
                    {t(
                        'The file contains names and IDs, e.g. of rooms, devices and scripts, but no values, no settings of the instances and no source code. Check it before you pass it on.',
                    )}
                </Alert>
                <DialogContentText variant="body2">
                    {t('Every instance is asked what it uses. This can take up to half a minute.')}
                </DialogContentText>
                {creating ? <LinearProgress sx={{ mt: 2 }} /> : null}
                {error ? (
                    <Alert
                        severity="error"
                        sx={{ mt: 2 }}
                    >
                        {error}
                    </Alert>
                ) : null}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={creating}
                    startIcon={<DocumentationIcon />}
                    onClick={() => void create()}
                >
                    {t('Create file')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<CloseIcon />}
                    onClick={onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

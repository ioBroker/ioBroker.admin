/** Shows the text of an adapter diagnostic for an issue: the user reads it, may change it and copies it (#3896) */
import React, { useEffect, useState } from 'react';

import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    LinearProgress,
    TextField,
} from '@mui/material';
import { ContentCopy, OpenInNew } from '@mui/icons-material';

import { Utils, type AdminConnection } from '@iobroker/gui-components';

import { readIssueInfo } from './issueText';
import type { Item, Translate } from './messages';

interface Props {
    socket: AdminConnection;
    item: Item;
    t: Translate;
    onClose: () => void;
}

export default function IssueTextDialog({ socket, item, t, onClose }: Props): React.JSX.Element {
    const [text, setText] = useState<string | null>(null);
    const [issues, setIssues] = useState<string | undefined>();
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        let closed = false;
        readIssueInfo(socket, item).then(
            info => {
                if (!closed) {
                    setText(info.text);
                    setIssues(info.issues);
                }
            },
            (e: unknown) => {
                if (!closed) {
                    setError(e instanceof Error ? e.message : String(e));
                }
            },
        );
        return () => {
            closed = true;
        };
        // the item stays the one that was clicked: what the user changed in the text survives a new report
    }, [socket, item]);

    return (
        <Dialog
            open
            onClose={onClose}
            fullWidth
            maxWidth="md"
            aria-labelledby="mio-issue-title"
        >
            <DialogTitle id="mio-issue-title">{t('Text for a GitHub issue')}</DialogTitle>
            <DialogContent>
                <DialogContentText sx={{ mb: 2 }}>
                    {t(
                        'Check whether the adapter already has an issue about it. If not, paste this text into a new one. Read it before: it names IDs of your system.',
                    )}
                </DialogContentText>
                {error ? (
                    <Alert severity="error">{error}</Alert>
                ) : text === null ? (
                    <LinearProgress />
                ) : (
                    <TextField
                        fullWidth
                        multiline
                        minRows={8}
                        maxRows={20}
                        value={text}
                        onChange={e => {
                            setText(e.target.value);
                            setCopied(false);
                        }}
                        slotProps={{
                            htmlInput: {
                                'aria-label': t('Text for a GitHub issue'),
                                style: { fontFamily: 'monospace', fontSize: 13 },
                            },
                        }}
                    />
                )}
            </DialogContent>
            <DialogActions>
                {issues ? (
                    <Button
                        color="inherit"
                        href={issues}
                        target="_blank"
                        rel="noopener noreferrer"
                        startIcon={<OpenInNew />}
                    >
                        {t('Open the issues of the adapter')}
                    </Button>
                ) : null}
                <Button
                    variant="contained"
                    disabled={!text}
                    startIcon={<ContentCopy />}
                    onClick={() => {
                        Utils.copyToClipboard(text || '');
                        setCopied(true);
                    }}
                >
                    {copied ? t('Copied') : t('Copy')}
                </Button>
                <Button
                    color="inherit"
                    onClick={onClose}
                >
                    {t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

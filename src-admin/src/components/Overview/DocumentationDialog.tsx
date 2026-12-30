/**
 * Creates the documentation of the installation as a Markdown or HTML file (#3886). The admin backend writes it, see
 * `src/lib/documentation.ts`.
 */
import React, { useEffect, useRef, useState, type JSX } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    FormControl,
    InputLabel,
    LinearProgress,
    MenuItem,
    Select,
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

type DocumentationFormat = 'markdown' | 'html';

/** Render the generated Markdown as a self-contained HTML document without allowing raw HTML in names or IDs. */
function htmlDocument(markdown: string, lang: ioBroker.Languages): string {
    const headingIds: string[] = [];
    const codeCells: string[] = [];
    const source = markdown
        .replace(/<a id="([^"]+)"><\/a>/g, (_match, id: string) => {
            headingIds.push(id);
            return '';
        })
        .replace(/<code>(.*?)<\/code>/gs, (_match, encoded: string) => {
            const token = `ioBrokerDocumentationCodeCell${codeCells.length}Token`;
            codeCells.push(encoded.replace(/&#(\d+);/g, (_entity, code: string) => String.fromCodePoint(Number(code))));
            return `\`${token}\``;
        });

    let headingIndex = 0;
    const nextHeadingId = (): string | undefined => headingIds[headingIndex++];
    const components: Components = {
        h2: ({ children }) => <h2 id={nextHeadingId()}>{children}</h2>,
        h3: ({ children }) => <h3 id={nextHeadingId()}>{children}</h3>,
        h4: ({ children }) => <h4 id={nextHeadingId()}>{children}</h4>,
        h5: ({ children }) => <h5 id={nextHeadingId()}>{children}</h5>,
        h6: ({ children }) => <h6 id={nextHeadingId()}>{children}</h6>,
    };
    let body = renderToStaticMarkup(
        <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={components}
        >
            {source}
        </ReactMarkdown>,
    );
    codeCells.forEach((code, index) => {
        const token = `ioBrokerDocumentationCodeCell${index}Token`;
        const safeCode = code.replace(/[&<>"']/g, char => {
            const entities: Record<string, string> = {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            };
            return entities[char];
        });
        body = body.replace(`<code>${token}</code>`, `<code>${safeCode}</code>`);
    });

    return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>ioBroker installation documentation</title>
<style>
body { color: #202124; font: 16px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 1100px; padding: 0 1.25rem; }
table { border-collapse: collapse; display: block; max-width: 100%; overflow-x: auto; }
th, td { border: 1px solid #bbb; padding: .35rem .6rem; text-align: left; vertical-align: top; }
th { background: #f2f2f2; }
code { background: #f2f2f2; border-radius: 3px; padding: 0 .2em; }
pre { background: #f2f2f2; overflow-x: auto; padding: .75rem; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

/** Offer a text as a file to download */
function downloadText(name: string, text: string, format: DocumentationFormat): void {
    const mimeType = format === 'html' ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8';
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // the browser needs the URL until it started the download
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `iobroker-documentation-2026-12-31.md` or `.html`, by the local date */
function fileName(date: Date, format: DocumentationFormat): string {
    const pad = (value: number): string => String(value).padStart(2, '0');
    const extension = format === 'html' ? 'html' : 'md';
    return `iobroker-documentation-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.${extension}`;
}

export default function DocumentationDialog(props: DocumentationDialogProps): JSX.Element {
    const { socket, t, lang, onClose } = props;
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState('');
    const [format, setFormat] = useState<DocumentationFormat>('markdown');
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
            const text = format === 'html' ? htmlDocument(result.markdown, lang) : result.markdown;
            downloadText(fileName(new Date(), format), text, format);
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
                        'Creates a manual of this installation as a Markdown or HTML file: hosts, instances, rooms and devices, and what depends on each device.',
                    )}
                </DialogContentText>
                <FormControl
                    fullWidth
                    size="small"
                    sx={{ mb: 2 }}
                    disabled={creating}
                >
                    <InputLabel id="documentation-format-label">{t('Format')}</InputLabel>
                    <Select
                        labelId="documentation-format-label"
                        label={t('Format')}
                        value={format}
                        onChange={event => setFormat(event.target.value as DocumentationFormat)}
                    >
                        <MenuItem value="markdown">Markdown</MenuItem>
                        <MenuItem value="html">HTML</MenuItem>
                    </Select>
                </FormControl>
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

/**
 * The documentation of the installation (Markdown, from `src/lib/documentation.ts`) as one HTML file that every
 * browser opens and prints (#3923).
 */
import React, { isValidElement, type JSX, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import DocumentationDiagram, { parseDiagram } from './DocumentationDiagram';

/** What is needed here of a node of the HTML tree */
interface HtmlNode {
    type: string;
    tagName?: string;
    value?: string;
    properties?: Record<string, string>;
    children?: HtmlNode[];
}

/** The only HTML that the documentation contains: the anchors, and IDs with a pipe as code */
const OPEN_TAG = /^<(a|code)(?: id="([\w-]+)")?>$/;

/**
 * Turns the HTML in the documentation into elements. All other HTML stays text, as `react-markdown` does it: names of
 * objects can never become elements.
 */
export function knownHtml(): (tree: HtmlNode) => void {
    const convert = (children: HtmlNode[]): HtmlNode[] => {
        const result: HtmlNode[] = [];
        for (let i = 0; i < children.length; i++) {
            const node = children[i];
            const tag = node.type === 'raw' ? OPEN_TAG.exec(node.value || '') : null;
            const end = tag
                ? children.findIndex((other, j) => j > i && other.type === 'raw' && other.value === `</${tag[1]}>`)
                : -1;
            if (tag && end > i) {
                result.push({
                    type: 'element',
                    tagName: tag[1],
                    properties: tag[2] ? { id: tag[2] } : {},
                    children: convert(children.slice(i + 1, end)),
                });
                i = end;
            } else {
                if (node.children) {
                    node.children = convert(node.children);
                }
                result.push(node);
            }
        }
        return result;
    };
    return tree => {
        tree.children = convert(tree.children || []);
    };
}

/** A block of code: a diagram is drawn */
function CodeBlock({ children }: { children?: ReactNode }): JSX.Element {
    if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
        const { className, children: code } = children.props;
        const diagram = className === 'language-mermaid' && typeof code === 'string' ? parseDiagram(code) : null;
        if (diagram) {
            return <DocumentationDiagram diagram={diagram} />;
        }
    }
    return <pre>{children}</pre>;
}

const STYLE = `
:root { color-scheme: light; }
body { font: 15px/1.5 system-ui, "Segoe UI", Roboto, Arial, sans-serif; color: #1c2733; background: #fff;
    max-width: 1200px; margin: 0 auto; padding: 24px; }
h1 { font-size: 28px; } h2 { font-size: 22px; margin-top: 40px; border-bottom: 2px solid #3399cc; } h3 { font-size: 17px; }
a { color: #14689a; }
table { border-collapse: collapse; width: 100%; margin: 12px 0; }
th, td { border: 1px solid #ccd5dd; padding: 5px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { background: #eef4f8; }
code { font: 13px Consolas, Menlo, monospace; background: #f2f4f6; padding: 1px 4px; border-radius: 3px;
    overflow-wrap: anywhere; }
svg { display: block; max-width: 100%; height: auto; margin: 12px 0; }
@media print {
    @page { margin: 15mm; }
    body { font-size: 11px; max-width: none; padding: 0; }
    code { font-size: 10px; }
    h2, h3 { break-after: avoid; }
    tr, svg { break-inside: avoid; }
    thead { display: table-header-group; }
}`;

/** The document as HTML, complete with its style: it loads nothing from anywhere */
export function documentationToHtml(markdown: string, lang: string): string {
    const box = document.createElement('div');
    const root = createRoot(box);
    // not in an effect of React: the content is needed at once
    flushSync(() =>
        root.render(
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[knownHtml]}
                components={{ pre: CodeBlock }}
            >
                {markdown}
            </ReactMarkdown>,
        ),
    );
    const body = box.innerHTML;
    const title = document.createElement('title');
    title.textContent = box.querySelector('h1')?.textContent || 'ioBroker';
    root.unmount();
    return [
        '<!DOCTYPE html>',
        `<html lang="${lang}">`,
        '<head>',
        '<meta charset="utf-8">',
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        title.outerHTML,
        `<style>${STYLE}</style>`,
        '</head>',
        `<body>${body}</body>`,
        '</html>',
        '',
    ].join('\n');
}

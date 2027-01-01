import React from 'react';
import { createRoot } from 'react-dom/client';
import DocumentationDialog from '../../src-admin/src/components/Overview/DocumentationDialog';
import de from '../../src-admin/src/i18n/de.json';

/** The files that the dialog offered: name, type and text */
window.files = [];
/** What the dialog asked the backend for */
window.requests = [];
const blobs = {};
URL.createObjectURL = blob => {
    const url = `blob:test/${Object.keys(blobs).length}`;
    blobs[url] = blob;
    return url;
};
URL.revokeObjectURL = () => {};
HTMLAnchorElement.prototype.click = function () {
    const blob = blobs[this.href];
    void blob.text().then(text => window.files.push({ name: this.download, type: blob.type, text }));
};

const root = createRoot(document.getElementById('root'));
/** Show the dialog; the backend answers with this Markdown */
window.showDialog = markdown =>
    root.render(
        <DocumentationDialog
            key={Math.random()}
            socket={{
                getCurrentInstance: async () => 'admin.0',
                subscribeOnInstance: async () => null,
                sendTo: async (_instance, _command, data) => {
                    window.requests.push(data);
                    return { markdown };
                },
            }}
            lang="de"
            t={(key, ...args) => args.reduce((text, arg) => text.replace('%s', arg), de[key] || key)}
            onClose={() => root.render(null)}
        />,
    );

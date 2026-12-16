/**
 * The HTML of the HTTPS page of Mio (see `voiceServer.ts`): the voice mode itself is the script and the style next to
 * it, built from `src-admin/src/components/SystemHealth/voiceMode/page.tsx` into `adminWww/mio-voice/`. The page holds
 * the whole conversation, but has no data and no connection to ioBroker of its own: it asks through the admin page that
 * opened it.
 */

/**
 * The page
 *
 * @param base where the script and the style are, e.g. `/mio-voice`
 */
export function voicePage(base: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Mio</title>
<link rel="stylesheet" href="${base}/voice.css">
</head>
<body>
<div id="root"></div>
<script src="${base}/voice.js"></script>
</body>
</html>
`;
}

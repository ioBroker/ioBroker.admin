const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { default: Web } = requireTs('../src/lib/web.ts', __filename);

/** The page of a log file, without starting a web server */
function getPage(fileName, text) {
    return Web.prototype.decorateLogFile.call({}, fileName, text);
}

/** What stands in the body of the page */
function getBody(page) {
    return page.substring(page.indexOf('<body>') + 6, page.lastIndexOf('</body>')).trim();
}

describe('Page of a log file', () => {
    it('shows HTML in the log as text', () => {
        const body = getBody(getPage('iobroker.log', 'Invalid password for <img src=x onerror="alert(1)">&lt;'));
        assert.equal(body, 'Invalid password for &lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;lt;');
    });

    it('cannot be left with the end tag of the body', () => {
        const page = getPage('iobroker.log', '</body><script>alert(1)</script>');
        assert.equal(page.split('</body>').length, 2);
        assert.ok(!page.includes('<script>alert(1)'));
    });

    it('takes replacement patterns in the log as they are', () => {
        assert.equal(getBody(getPage('iobroker.log', "a $& b $` c $' d $$ e")), 'a $&amp; b $` c $&#39; d $$ e');
    });

    it('escapes the file name in the title', () => {
        assert.ok(getPage('a<b&c.log', 'text').includes('<title>a&lt;b&amp;c</title>'));
    });

    it('shows an empty log without reading a local file of that name', () => {
        assert.equal(getBody(getPage('not-existing.log', '')), '');
    });
});

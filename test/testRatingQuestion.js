const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { looksLikeQuestion, issuesUrl } = requireTs('../src-admin/src/helpers/ratingQuestion.ts', __filename);

describe('Questions in the comment of a rating', () => {
    it('takes a comment with a question mark for a question', () => {
        assert.equal(looksLikeQuestion('How do I add a second bridge?'), true);
        assert.equal(looksLikeQuestion('¿Cómo funciona?'), true);
        assert.equal(looksLikeQuestion('怎么用？'), true);
        assert.equal(looksLikeQuestion('Works great, thank you!'), false);
        assert.equal(looksLikeQuestion(''), false);
        assert.equal(looksLikeQuestion(undefined), false);
    });

    it('leaves the query of a link out', () => {
        assert.equal(looksLikeQuestion('Fixed by https://example.com/x?id=1, thanks'), false);
        assert.equal(looksLikeQuestion('See https://example.com/x?id=1 - why not in the docs?'), true);
    });

    it('links the issues of the repository on GitHub', () => {
        assert.equal(
            issuesUrl('iobroker-community-adapters/iobroker.hue'),
            'https://github.com/iobroker-community-adapters/iobroker.hue/issues',
        );
        assert.equal(issuesUrl(null), undefined);
        assert.equal(issuesUrl('no repository'), undefined);
    });
});

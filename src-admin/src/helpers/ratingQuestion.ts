/**
 * Many comments of ratings are questions to the developer, who does not answer there. The rating dialog asks before
 * sending such a comment and points to the forum and to the issues of the adapter on GitHub.
 */

/** The forum of ioBroker, where questions are answered */
export const FORUM_URL = 'https://forum.iobroker.net';

/** A question mark, also the Spanish and the full width one; links are left out, `?` starts their query */
const QUESTION_MARK = /[?？¿]/;
const LINK = /\bhttps?:\/\/\S+/gi;

/**
 * Whether the comment of a rating looks like a question
 *
 * @param comment the comment of the rating
 */
export function looksLikeQuestion(comment: string | null | undefined): boolean {
    return !!comment && QUESTION_MARK.test(comment.replace(LINK, ''));
}

/**
 * The page of the issues of an adapter on GitHub
 *
 * @param repo the repository as `owner/repo`, e.g. from `getOfficialGitHubRepo`
 * @returns undefined if the repository is not known
 */
export function issuesUrl(repo: string | null | undefined): string | undefined {
    return repo && /^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}/issues` : undefined;
}

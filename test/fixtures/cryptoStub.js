/**
 * Stands in for `node:crypto` in the browser tests, which run the checks of the admin adapter in the browser: there,
 * no certificate can be read, so the check of the certificates finds nothing
 */
export class X509Certificate {
    constructor() {
        throw new Error('No certificates in the browser');
    }
}

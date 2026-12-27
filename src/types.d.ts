export interface AdminAdapterConfig extends ioBroker.AdapterConfig {
    /** Answer ACME HTTP-01 challenges published by the acme adapter. Enabled if not set */
    acmeChallenge: boolean;
    accessAllowedConfigs: string[];
    accessAllowedTabs: string[];
    accessApplyRights: boolean;
    accessLimit: boolean;
    allowInternalAccess?: { [adapterName: string]: string }; // adapterName: UserName (without system.user)
    auth: boolean;
    autoUpdate: number;
    bind: string;
    certChained: string;
    certPrivate: string;
    certPublic: string;
    defaultUser: ioBroker.ObjectIDs.User;
    doNotCheckPublicIP: boolean;
    /** Speak HTTP/2 (with HTTP/1.1 fallback) if `secure` is set. Enabled if not set */
    http2?: boolean;
    language: ioBroker.Languages;
    leCollection: boolean;
    loadingBackgroundColor: string;
    loadingBackgroundImage: boolean;
    loadingHideLogo: boolean;
    loginBackgroundColor: string;
    loginBackgroundImage: boolean;
    loginHideLogo: boolean;
    loginMotto: string;
    noBasicAuth: boolean;
    /** Further web pages that may use admin without the login: origins or host names, divided by comma */
    allowedOrigins: string;
    port: number;
    secure: boolean;
    thresholdValue: number;
    tmpPath: string;
    tmpPathAllow: boolean;
    ttl: number;
    reverseProxy: {
        globalPath: string;
        paths: { path: string; instance: string }[];
    }[];
    disableMcp?: boolean;
    /** No system health (Mio): it is not watched and the GUI does not show it */
    disableHealth?: boolean;
}

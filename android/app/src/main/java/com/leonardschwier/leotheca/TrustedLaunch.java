package com.leonardschwier.leotheca;

final class TrustedLaunch {
    static final String ENTRY_CLASS = "com.leonardschwier.leotheca.TrustedLaunchActivity";

    private static String trustedUrl;

    private TrustedLaunch() {}

    static boolean isOwnEntry(String componentClass) {
        return ENTRY_CLASS.equals(componentClass);
    }

    static synchronized void record(String url) {
        trustedUrl = url;
    }

    static synchronized boolean consume(String url) {
        if (url == null || !url.equals(trustedUrl)) return false;
        trustedUrl = null;
        return true;
    }
}

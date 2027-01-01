package com.leonardschwier.leotheca;

import java.util.Locale;
import java.util.Set;

final class ShareQueue {
    static final String PREFS_NAME = "LeothecaShareData";
    private static final String KEY = "pendingShare";

    private ShareQueue() {}

    static String newKey(long now, String randomId) {
        return String.format(Locale.ROOT, "%s.%019d.%s", KEY, now, randomId);
    }

    private static boolean isShareKey(String key) {
        return key.equals(KEY) || key.startsWith(KEY + ".");
    }

    static String oldestKey(Set<String> keys) {
        String oldest = null;
        for (String key : keys) {
            if (isShareKey(key) && (oldest == null || key.compareTo(oldest) < 0)) oldest = key;
        }
        return oldest;
    }

    static int size(Set<String> keys) {
        int count = 0;
        for (String key : keys) {
            if (isShareKey(key)) count++;
        }
        return count;
    }
}

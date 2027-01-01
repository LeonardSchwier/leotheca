package com.leonardschwier.leotheca;

import java.util.Locale;
import java.util.regex.Pattern;

final class ShareFileNames {
    private static final int MAX_LENGTH = 128;
    private static final Pattern EXTENSION = Pattern.compile("[A-Za-z0-9]{1,10}");
    private static final Pattern RESERVED = Pattern.compile("(?i)CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]");

    private ShareFileNames() {}

    static String displayName(String original, String mimeType) {
        String clean = sanitize(original);
        int dot = clean.lastIndexOf('.');
        boolean hasExtension = dot > 0 && EXTENSION.matcher(clean.substring(dot + 1)).matches();
        String base = hasExtension ? clean.substring(0, dot) : clean;
        String extension = hasExtension
            ? clean.substring(dot + 1).toLowerCase(Locale.ROOT)
            : extensionFor(mimeType);
        if (RESERVED.matcher(base).matches()) base = "_" + base;
        int room = MAX_LENGTH - extension.length() - 1;
        if (base.length() > room) base = base.substring(0, room);
        return base + "." + extension;
    }

    static String stagedName(String displayName, String timestamp, String randomId) {
        return "capture-" + timestamp + "-" + randomId + "-" + displayName;
    }

    private static String sanitize(String name) {
        if (name == null) return "capture";
        String clean = name
            .replaceAll("[/\\\\:*?\"<>|]", "_")
            .replaceAll("\\p{Cntrl}", "")
            .replaceAll("[\\u202A-\\u202E\\u2066-\\u2069]", "")
            .replaceAll("^[._\\s]+", "")
            .replaceAll("[.\\s]+$", "");
        return clean.isEmpty() ? "capture" : clean;
    }

    private static String extensionFor(String mimeType) {
        if (mimeType == null) return "jpg";
        switch (mimeType.toLowerCase(Locale.ROOT)) {
            case "image/png":
                return "png";
            case "image/gif":
                return "gif";
            case "image/webp":
                return "webp";
            case "image/svg+xml":
                return "svg";
            case "image/bmp":
                return "bmp";
            case "image/heic":
                return "heic";
            default:
                return "jpg";
        }
    }
}

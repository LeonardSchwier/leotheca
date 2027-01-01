package com.leonardschwier.leotheca;

import java.util.List;

final class GrantedTrees {
    private GrantedTrees() {}

    static boolean isInside(
        String scheme,
        String authority,
        List<String> segments,
        String grantedAuthority,
        List<String> grantedSegments
    ) {
        if (!"content".equals(scheme) || authority == null || !authority.equals(grantedAuthority)) return false;
        if (grantedSegments.size() != 2 || !"tree".equals(grantedSegments.get(0))) return false;
        if (segments.size() != 2 && !(segments.size() == 4 && "document".equals(segments.get(2)))) return false;
        return segments.subList(0, 2).equals(grantedSegments);
    }
}

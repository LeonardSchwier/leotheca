package com.leonardschwier.leotheca;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class GrantedTreesTest {
    private static final List<String> GRANT = Arrays.asList("tree", "primary:Notes");

    private static boolean inside(String scheme, String authority, String... segments) {
        return GrantedTrees.isInside(scheme, authority, Arrays.asList(segments), "docs", GRANT);
    }

    @Test
    public void acceptsTheTreeAndDocumentsBuiltFromIt() {
        assertTrue(inside("content", "docs", "tree", "primary:Notes"));
        assertTrue(inside("content", "docs", "tree", "primary:Notes", "document", "primary:Notes/a.md"));
    }

    @Test
    public void rejectsEverythingElse() {
        assertFalse(inside("file", "docs", "tree", "primary:Notes"));
        assertFalse(inside("content", "other", "tree", "primary:Notes"));
        assertFalse(inside("content", "docs", "tree", "primary:Private"));
        assertFalse(inside("content", "docs", "document", "primary:Notes"));
        assertFalse(inside("content", "docs", "tree", "primary:Notes", "other", "x"));
        assertFalse(inside(null, null));
    }
}

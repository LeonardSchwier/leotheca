package com.leonardschwier.leotheca;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import org.junit.Test;

public class ShareFileNamesTest {
    @Test
    public void keepsOneExtension() {
        assertEquals("photo.jpg", ShareFileNames.displayName("photo.jpg", "image/jpeg"));
        assertEquals("capture-1-ab-photo.jpg", ShareFileNames.stagedName("photo.jpg", "1", "ab"));
    }

    @Test
    public void takesAMissingExtensionFromTheMimeType() {
        assertEquals("1000.png", ShareFileNames.displayName("1000", "image/png"));
        assertEquals("1000.jpg", ShareFileNames.displayName("1000", "image/jpeg"));
        assertEquals("capture.svg", ShareFileNames.displayName(null, "image/svg+xml"));
    }

    @Test
    public void removesPathSeparatorsAndTraversal() {
        String name = ShareFileNames.displayName("../../shared_prefs\\evil.xml", "image/png");
        assertFalse(name.contains("/"));
        assertFalse(name.contains("\\"));
        assertFalse(name.startsWith("."));
        assertEquals("capture.jpg", ShareFileNames.displayName("..", "image/jpeg"));
    }

    @Test
    public void keepsTheExtensionOfALongName() {
        String name = ShareFileNames.displayName("a".repeat(300) + ".jpeg", "image/jpeg");
        assertEquals(128, name.length());
        assertEquals("aaaa.jpeg", name.substring(119));
    }
}

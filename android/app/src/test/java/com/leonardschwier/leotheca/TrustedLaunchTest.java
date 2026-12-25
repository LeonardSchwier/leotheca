package com.leonardschwier.leotheca;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class TrustedLaunchTest {
    @Test
    public void onlyTheNonExportedAliasIsTrusted() {
        assertTrue(TrustedLaunch.isOwnEntry("com.leonardschwier.leotheca.TrustedLaunchActivity"));
        assertFalse(TrustedLaunch.isOwnEntry("com.leonardschwier.leotheca.MainActivity"));
        assertFalse(TrustedLaunch.isOwnEntry(null));
    }

    @Test
    public void trustIsUsedOnceAndOnlyForTheSameUrl() {
        TrustedLaunch.record("leotheca://new-note");
        assertFalse(TrustedLaunch.consume("leotheca://new-note?content=x"));
        assertTrue(TrustedLaunch.consume("leotheca://new-note"));
        assertFalse(TrustedLaunch.consume("leotheca://new-note"));
    }

    @Test
    public void aLaterOutsideLinkDropsEarlierTrust() {
        TrustedLaunch.record("leotheca://new-note");
        TrustedLaunch.record(null);
        assertFalse(TrustedLaunch.consume("leotheca://new-note"));
        assertFalse(TrustedLaunch.consume(null));
    }
}

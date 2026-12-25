package com.leonardschwier.leotheca;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import org.junit.Test;

public class ShareQueueTest {
    @Test
    public void aSecondShareDoesNotReplaceTheFirst() {
        String first = ShareQueue.newKey(5, "a");
        String second = ShareQueue.newKey(40, "b");
        assertNotEquals(first, second);
        HashSet<String> keys = new HashSet<>(Arrays.asList(second, first, "shareTimestamp"));
        assertEquals(first, ShareQueue.oldestKey(keys));
        assertEquals(2, ShareQueue.size(keys));
    }

    @Test
    public void readsTheKeyOfAnOlderVersionFirst() {
        HashSet<String> keys = new HashSet<>(Arrays.asList(ShareQueue.newKey(1, "a"), "pendingShare"));
        assertEquals("pendingShare", ShareQueue.oldestKey(keys));
    }

    @Test
    public void isEmptyWithoutShares() {
        assertNull(ShareQueue.oldestKey(Collections.singleton("shareTimestamp")));
    }
}

package com.leonardschwier.leotheca;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class SaveJournalTest {
    @Rule
    public final TemporaryFolder folder = new TemporaryFolder();

    private static byte[] bytes(String text) {
        return text.getBytes(StandardCharsets.UTF_8);
    }

    @Test
    public void keepsTheIntendedContentUntilTheSaveIsConfirmed() throws Exception {
        File dir = new File(folder.getRoot(), "journal");
        new SaveJournal(dir).record("content://d/a", bytes("new text"));

        SaveJournal afterRestart = new SaveJournal(dir);
        assertArrayEquals(bytes("new text"), afterRestart.find("content://d/a", System.currentTimeMillis()));
        assertNull(afterRestart.find("content://d/b", System.currentTimeMillis()));
        assertTrue(afterRestart.keys().contains("content://d/a"));

        afterRestart.clear("content://d/a");
        assertNull(afterRestart.find("content://d/a", System.currentTimeMillis()));
        assertTrue(afterRestart.keys().isEmpty());
    }

    @Test
    public void forgetsAnEntryThatIsTooOld() throws Exception {
        SaveJournal journal = new SaveJournal(folder.getRoot());
        journal.record("content://d/a", bytes("x"));
        long later = System.currentTimeMillis() + SaveJournal.MAX_AGE_MS + 1000;
        assertNull(journal.find("content://d/a", later));
        assertTrue(journal.keys().isEmpty());
    }

    @Test
    public void restoresOnlyADocumentThatWasCutShort() {
        assertTrue(SaveJournal.wasCutShort(bytes(""), bytes("new text")));
        assertTrue(SaveJournal.wasCutShort(bytes("new "), bytes("new text")));
        assertFalse(SaveJournal.wasCutShort(bytes("new text"), bytes("new text")));
        assertFalse(SaveJournal.wasCutShort(bytes("edited elsewhere"), bytes("new text")));
        assertFalse(SaveJournal.wasCutShort(bytes("old"), bytes("new text")));
    }
}

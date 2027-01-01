package com.leonardschwier.leotheca;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.Test;

public class ManifestPolicyTest {
    private static String main(String name) throws Exception {
        Path root = Paths.get(System.getProperty("user.dir")).toAbsolutePath();
        while (!Files.exists(root.resolve("android/app/src/main/java"))) root = root.getParent();
        return new String(
            Files.readAllBytes(root.resolve("android/app/src/main/" + name)),
            StandardCharsets.UTF_8
        );
    }

    @Test
    public void appDataLeavesTheDeviceNeitherByBackupNorByTransfer() throws Exception {
        String manifest = main("AndroidManifest.xml");
        assertTrue(manifest.contains("android:allowBackup=\"false\""));
        assertTrue(manifest.contains("android:dataExtractionRules=\"@xml/data_extraction_rules\""));
        String rules = main("res/xml/data_extraction_rules.xml");
        for (String section : new String[] { "cloud-backup", "device-transfer" }) {
            Matcher m = Pattern.compile("<" + section + ">(.*?)</" + section + ">", Pattern.DOTALL).matcher(rules);
            assertTrue(section, m.find());
            for (String domain : new String[] { "root", "file", "database", "sharedpref", "external" }) {
                assertTrue(section + " " + domain, m.group(1).contains("<exclude domain=\"" + domain + "\" path=\".\" />"));
            }
        }
    }

    @Test
    public void theNewNoteWidgetUsesTheNonExportedEntry() throws Exception {
        Matcher alias = Pattern.compile("<activity-alias[^>]*>", Pattern.DOTALL).matcher(main("AndroidManifest.xml"));
        assertTrue(alias.find());
        assertTrue(alias.group().contains(".TrustedLaunchActivity"));
        assertTrue(alias.group().contains("android:exported=\"false\""));
        String provider = main("java/com/leonardschwier/leotheca/LeothecaNewNoteWidgetProvider.java");
        assertTrue(provider.contains("TrustedLaunch.ENTRY_CLASS"));
        assertFalse(provider.contains("intent.setPackage"));
    }
}

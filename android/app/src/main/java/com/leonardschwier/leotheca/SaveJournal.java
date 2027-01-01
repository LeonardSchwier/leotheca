package com.leonardschwier.leotheca;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;

final class SaveJournal {
    static final long MAX_AGE_MS = 7L * 24 * 60 * 60 * 1000;
    private static final String SUFFIX = ".save";

    private final File dir;

    SaveJournal(File dir) {
        this.dir = dir;
    }

    static boolean wasCutShort(byte[] current, byte[] intended) {
        if (current.length >= intended.length) return false;
        for (int i = 0; i < current.length; i++) {
            if (current[i] != intended[i]) return false;
        }
        return true;
    }

    void record(String key, byte[] intended) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Could not create the save journal");
        File target = fileFor(key);
        File temp = new File(dir, target.getName() + ".tmp");
        try (FileOutputStream file = new FileOutputStream(temp);
             DataOutputStream out = new DataOutputStream(file)) {
            out.writeUTF(key);
            out.writeInt(intended.length);
            out.write(intended);
            out.flush();
            file.getFD().sync();
        }
        if (!temp.renameTo(target)) throw new IOException("Could not store the save journal");
    }

    byte[] find(String key, long now) {
        File file = fileFor(key);
        if (!file.isFile()) return null;
        if (now - file.lastModified() > MAX_AGE_MS) {
            file.delete();
            return null;
        }
        try (DataInputStream in = new DataInputStream(new FileInputStream(file))) {
            if (!key.equals(in.readUTF())) return null;
            byte[] intended = new byte[in.readInt()];
            in.readFully(intended);
            return intended;
        } catch (IOException | RuntimeException e) {
            file.delete();
            return null;
        }
    }

    List<String> keys() {
        List<String> keys = new ArrayList<>();
        File[] files = dir.listFiles();
        if (files == null) return keys;
        for (File file : files) {
            if (!file.getName().endsWith(SUFFIX)) {
                file.delete();
                continue;
            }
            try (DataInputStream in = new DataInputStream(new FileInputStream(file))) {
                keys.add(in.readUTF());
            } catch (IOException e) {
                file.delete();
            }
        }
        return keys;
    }

    void clear(String key) {
        fileFor(key).delete();
    }

    private File fileFor(String key) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
            StringBuilder name = new StringBuilder();
            for (byte b : digest) name.append(Character.forDigit((b >> 4) & 0xf, 16)).append(Character.forDigit(b & 0xf, 16));
            return new File(dir, name.append(SUFFIX).toString());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

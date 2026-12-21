/**
 * Encrypted storage adapter for the Supabase auth session.
 *
 * The session (access and refresh tokens) is too large for SecureStore's
 * ~2 KB per-item limit, so we follow Supabase's recommended "LargeSecureStore"
 * pattern:
 *   - a random 256-bit AES key per item lives in the OS keychain/keystore
 *     (expo-secure-store)
 *   - the session, encrypted with AES-CTR under that key, lives in AsyncStorage
 *
 * Reading AsyncStorage alone (e.g. from a device backup) yields only
 * ciphertext. On web, where there is no keychain, it falls back to plain
 * AsyncStorage (localStorage).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as aesjs from "aes-js";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** SecureStore keys may only contain alphanumerics, ".", "-" and "_". */
const keyName = (key: string) => `enc_${key.replace(/[^A-Za-z0-9._-]/g, "_")}`;

export class EncryptedStorage implements StorageAdapter {
  private async encrypt(key: string, value: string): Promise<string> {
    const encryptionKey = Crypto.getRandomBytes(256 / 8);
    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const encrypted = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    await SecureStore.setItemAsync(keyName(key), aesjs.utils.hex.fromBytes(encryptionKey));
    return aesjs.utils.hex.fromBytes(encrypted);
  }

  private async decrypt(key: string, value: string): Promise<string | null> {
    const hexKey = await SecureStore.getItemAsync(keyName(key));
    if (!hexKey) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(hexKey), new aesjs.Counter(1));
    return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(value)));
  }

  async getItem(key: string): Promise<string | null> {
    const encrypted = await AsyncStorage.getItem(key);
    if (!encrypted) return null;
    try {
      return await this.decrypt(key, encrypted);
    } catch {
      // Corrupt or undecryptable data: treat it as signed out instead of crashing.
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    const encrypted = await this.encrypt(key, value);
    await AsyncStorage.setItem(key, encrypted);
  }

  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(keyName(key));
  }
}

export const sessionStorage: StorageAdapter = Platform.OS === "web" ? AsyncStorage : new EncryptedStorage();

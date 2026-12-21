import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { EncryptedStorage } from "./secure-storage";

jest.mock("expo-crypto", () => ({
  getRandomBytes: (n: number) =>
    new Uint8Array(jest.requireActual<typeof import("node:crypto")>("node:crypto").randomBytes(n)),
}));

const SESSION = JSON.stringify({ access_token: "secret-access-token", refresh_token: "secret-refresh" });
const KEY = "sb-project-auth-token";

describe("EncryptedStorage", () => {
  const storage = new EncryptedStorage();

  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("round-trips a value", async () => {
    await storage.setItem(KEY, SESSION);
    expect(await storage.getItem(KEY)).toBe(SESSION);
  });

  it("never writes the plaintext session to AsyncStorage", async () => {
    await storage.setItem(KEY, SESSION);
    const raw = await AsyncStorage.getItem(KEY);
    expect(raw).not.toContain("secret-access-token");
    expect(raw).toMatch(/^[0-9a-f]+$/);
  });

  it("keeps the encryption key in SecureStore under a sanitised name", async () => {
    await storage.setItem(KEY, SESSION);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "enc_sb-project-auth-token",
      expect.stringMatching(/^[0-9a-f]{64}$/),
    );
  });

  it("uses a fresh key on every write", async () => {
    await storage.setItem(KEY, SESSION);
    const first = await AsyncStorage.getItem(KEY);
    await storage.setItem(KEY, SESSION);
    expect(await AsyncStorage.getItem(KEY)).not.toBe(first);
  });

  it("returns null for missing items or a missing key", async () => {
    expect(await storage.getItem("nope")).toBeNull();
    await storage.setItem(KEY, SESSION);
    await SecureStore.deleteItemAsync("enc_sb-project-auth-token");
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it("removes both halves", async () => {
    await storage.setItem(KEY, SESSION);
    await storage.removeItem(KEY);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    expect(await SecureStore.getItemAsync("enc_sb-project-auth-token")).toBeNull();
  });
});

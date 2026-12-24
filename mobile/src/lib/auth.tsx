import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { API_URL, api, setApiToken } from "./api";

/**
 * Signing in (server side: src/lib/server/mobile.ts). The app makes a random secret, sends its hash with the sign-in,
 * opens the website's own "Sign in with Google" in the phone's sign-in browser, gets a one-time code back on its
 * redirect and trades code + secret for a session token, kept in the phone's keychain (SecureStore). The same account
 * as the website: everything you do here shows there.
 */
export interface User {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
}
type Mode = "loading" | "signedOut" | "account" | "demo";

interface Auth {
  mode: Mode;
  user: User | null;
  signIn: () => Promise<void>;
  /** Local testing only: the server's dev login (COVERAGE_DEV_LOGIN=1 on 127.0.0.1). */
  devSignIn: (email: string) => Promise<void>;
  tryDemo: () => void;
  signOut: () => Promise<void>;
  /** Deletes the Coverage account everywhere (the website's own delete: data, files, Google access, sessions). */
  deleteAccount: () => Promise<void>;
}

const KEY = "coverage.session";
const store = {
  get: () => (Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.getItem(KEY) ?? null) : SecureStore.getItemAsync(KEY)),
  set: (v: string) => (Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.setItem(KEY, v)) : SecureStore.setItemAsync(KEY, v)),
  del: () => (Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.removeItem(KEY)) : SecureStore.deleteItemAsync(KEY)),
};

const AuthContext = createContext<Auth | null>(null);
WebBrowser.maybeCompleteAuthSession();

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("loading");
  const [user, setUser] = useState<User | null>(null);

  const adopt = useCallback(async (token: string) => {
    setApiToken(token);
    const me = await api<{ user: User | null }>("/api/auth/me");
    if (!me.user) {
      setApiToken(null);
      await store.del();
      setMode("signedOut");
      return;
    }
    await store.set(token);
    setUser(me.user);
    setMode("account");
  }, []);

  useEffect(() => {
    store
      .get()
      .then((t) => (t ? adopt(t) : setMode("signedOut")))
      .catch(() => setMode("signedOut"));
  }, [adopt]);

  const signIn = useCallback(async () => {
    const verifier = toHex(Crypto.getRandomBytes(32));
    const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
    const redirect = Linking.createURL("auth");
    const url = `${API_URL}/api/auth/google/start?app=${encodeURIComponent(redirect)}&challenge=${challenge}`;
    const r = await WebBrowser.openAuthSessionAsync(url, redirect);
    if (r.type !== "success") return;
    const code = new URL(r.url).searchParams.get("code");
    if (!code) throw new Error("Google didn't finish signing you in. Try again.");
    const out = await api<{ token: string }>("/api/auth/mobile/token", { body: { code, verifier } });
    await adopt(out.token);
  }, [adopt]);

  const devSignIn = useCallback(
    async (email: string) => {
      const out = await api<{ token: string }>("/api/auth/dev", { body: { email, mobile: true } });
      await adopt(out.token);
    },
    [adopt],
  );

  const signOut = useCallback(async () => {
    if (mode === "account") await api("/api/auth/signout", { body: {} }).catch(() => null);
    setApiToken(null);
    await store.del();
    setUser(null);
    setMode("signedOut");
  }, [mode]);

  const deleteAccount = useCallback(async () => {
    await api("/api/auth/delete", { body: {} });
    setApiToken(null);
    await store.del();
    setUser(null);
    setMode("signedOut");
  }, []);

  const tryDemo = useCallback(() => {
    setUser({ id: "demo", email: "you@example.edu", name: "Sample Student", picture: null });
    setMode("demo");
  }, []);

  return <AuthContext.Provider value={{ mode, user, signIn, devSignIn, tryDemo, signOut, deleteAccount }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const a = useContext(AuthContext);
  if (!a) throw new Error("useAuth outside AuthProvider");
  return a;
}

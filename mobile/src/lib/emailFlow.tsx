import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * The website's lib/emailFlow.ts on the phone: "together" (default) = one Thank-you email screen that asks coffee chat
 * or info session; "separate" = a Thank-you email tile (chats) and an Info session email tile. Kept on this phone.
 */
export type EmailFlow = "together" | "separate";
export const EMAIL_FLOWS: { id: EmailFlow; label: string; hint: string }[] = [
  { id: "together", label: "Together", hint: "One Thank-you email: pick who, then coffee chat or info session" },
  { id: "separate", label: "Separate", hint: "Two tiles: Thank-you email and Info session email" },
];
const KEY = "coverage.emailFlow";
const Ctx = createContext<{ flow: EmailFlow; setFlow: (f: EmailFlow) => void }>({ flow: "together", setFlow: () => {} });

export function EmailFlowProvider({ children }: { children: ReactNode }) {
  const [flow, set] = useState<EmailFlow>("together");
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => (v === "separate" || v === "together") && set(v)).catch(() => {});
  }, []);
  const setFlow = useCallback((f: EmailFlow) => {
    set(f);
    AsyncStorage.setItem(KEY, f).catch(() => {});
  }, []);
  return <Ctx.Provider value={{ flow, setFlow }}>{children}</Ctx.Provider>;
}

export const useEmailFlow = () => useContext(Ctx);

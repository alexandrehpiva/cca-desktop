import { useEffect, useState } from "react";

/** O relógio local, atualizado de `intervalMs` em `intervalMs`; para o horário "agora" de uma caixa aberta. */
export function useClock(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

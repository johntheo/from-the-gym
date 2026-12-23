"use client";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";

const noop = () => () => {};

// Aviso de uma vez só: tira o ?erased=1 da URL para o F5 não mostrar de novo.
// O live region chega vazio no HTML (snapshot do servidor) e o aviso entra depois da hidratação: só assim o leitor de tela anuncia.
export function Erased({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  useEffect(() => history.replaceState(history.state, "", location.pathname), []);
  return <div role="status">{mounted && children}</div>;
}

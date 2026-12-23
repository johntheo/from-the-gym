"use client";
import { useEffect } from "react";

// Aviso de uma vez só: tira o ?erased=1 da URL para o F5 não mostrar de novo.
export function Erased() {
  useEffect(() => history.replaceState(history.state, "", location.pathname), []);
  return <p role="status">Your data was erased. Hevy is still connected.</p>;
}

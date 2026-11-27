#!/usr/bin/env node
/**
 * SS·ES — Generador de cuentas de aporte (secreto USERS del Worker)
 *
 * Uso (pares usuario/contraseña, tantas como quieras):
 *   node hash-clave.mjs miguelito "SuClaveSegura1" lucia "OtraClave2"
 *
 * Salida: JSON listo para `wrangler secret put USERS`.
 * Cada contraseña se guarda como SHA-256 con sal aleatoria propia:
 *   h = sha256(s + ":" + contraseña)
 * Nunca guardes la contraseña en claro ni reutilices la salida en otro lugar.
 */

import { createHash, randomBytes } from "node:crypto";

const args = process.argv.slice(2);

if (args.length === 0 || args.length % 2 !== 0) {
  console.error("Uso: node hash-clave.mjs <usuario1> <contraseña1> [usuario2 <contraseña2> ...]");
  process.exit(1);
}

const usuarios = [];

for (let i = 0; i < args.length; i += 2) {
  const usuario = String(args[i]).trim();
  const clave = String(args[i + 1]);
  if (!usuario || !clave) {
    console.error(`Entrada inválida en la posición ${i + 1}.`);
    process.exit(1);
  }
  const sal = randomBytes(16).toString("hex");
  const hash = createHash("sha256").update(`${sal}:${clave}`).digest("hex");
  usuarios.push({ u: usuario, s: sal, h: hash });
  console.error(`# cuenta preparada: ${usuario}`);
}

console.log(JSON.stringify({ users: usuarios }, null, 2));
console.error("\nCopia el JSON de arriba y ejecuta:  npx wrangler secret put USERS");

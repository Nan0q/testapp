#!/usr/bin/env node
/* eslint-disable no-undef */
/**
 * Patches @clerk/expo useOAuth to use require() instead of dynamic import()
 * so expo-auth-session and expo-web-browser resolve under Metro.
 */
const path = require('path');
const fs = require('fs');

const target = path.join(
  __dirname,
  '..',
  'node_modules',
  '@clerk',
  'expo',
  'dist',
  'hooks',
  'useOAuth.js'
);

const bad = `    try {
      [AuthSession, WebBrowserModule] = await Promise.all([import("expo-auth-session"), import("expo-web-browser")]);
    } catch {`;

const good = `    try {
      AuthSession = require("expo-auth-session");
      WebBrowserModule = require("expo-web-browser");
    } catch {`;

if (!fs.existsSync(target)) {
  process.exit(0);
}

let code = fs.readFileSync(target, 'utf8');
if (code.includes(bad)) {
  code = code.replace(bad, good);
  fs.writeFileSync(target, code);
  console.log('[@clerk/expo] Patched useOAuth for OAuth (expo-auth-session/expo-web-browser).');
}

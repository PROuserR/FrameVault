import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildAllowedDevOrigins } from '@/utils/core/devOriginConfig';

const require = createRequire(import.meta.url);
const { isCsrfOriginAllowed } = require('next/dist/server/app-render/csrf-protection') as {
  isCsrfOriginAllowed: (originDomain: string, allowedOrigins?: string[]) => boolean;
};

test('buildAllowedDevOrigins allows LAN IPs, .local hosts, machine hostnames, happy-machine, and blocks public sites', () => {
  const allowed = buildAllowedDevOrigins({
    hostname: 'studio-desktop',
    networkInterfaces: {
      wlan0: [
        {
          address: '100.80.12.5',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '00:11:22:33:44:55',
          internal: false,
          cidr: '100.80.12.5/24',
        },
      ],
    },
    env: {
      ALLOWED_DEV_ORIGINS: 'my-ipad, http://nas-box:3000',
    },
  });

  // Requested single-label LAN host & detected hostnames
  assert.equal(isCsrfOriginAllowed('happy-machine', allowed), true);
  assert.equal(isCsrfOriginAllowed('studio-desktop', allowed), true);
  assert.equal(isCsrfOriginAllowed('studio-desktop.local', allowed), true);
  assert.equal(isCsrfOriginAllowed('my-ipad', allowed), true);
  assert.equal(isCsrfOriginAllowed('nas-box', allowed), true);

  // Local LAN domain suffixes
  assert.equal(isCsrfOriginAllowed('happy-machine.local', allowed), true);
  assert.equal(isCsrfOriginAllowed('macbook-pro.local', allowed), true);
  assert.equal(isCsrfOriginAllowed('phone.lan', allowed), true);
  assert.equal(isCsrfOriginAllowed('tablet.home.arpa', allowed), true);

  // RFC1918 private LAN IPv4 addresses & active interface subnet
  assert.equal(isCsrfOriginAllowed('192.168.1.42', allowed), true);
  assert.equal(isCsrfOriginAllowed('192.168.50.105', allowed), true);
  assert.equal(isCsrfOriginAllowed('10.0.0.14', allowed), true);
  assert.equal(isCsrfOriginAllowed('172.16.4.19', allowed), true);
  assert.equal(isCsrfOriginAllowed('172.20.10.3', allowed), true);
  assert.equal(isCsrfOriginAllowed('100.80.12.99', allowed), true);

  // Loopback & preview hosts
  assert.equal(isCsrfOriginAllowed('localhost', allowed), true);
  assert.equal(isCsrfOriginAllowed('127.0.0.1', allowed), true);
  assert.equal(isCsrfOriginAllowed('ais-dev-demo.europe-west2.run.app', allowed), true);

  // Arbitrary external origins must stay blocked
  assert.equal(isCsrfOriginAllowed('evil-attacker.com', allowed), false);
  assert.equal(isCsrfOriginAllowed('example.org', allowed), false);
});

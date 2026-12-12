import React from 'react';
import { Text } from 'react-native';
import { Card, Dim, Screen, Txt, c } from '../ui/kit';

const code = { color: '#9fb3c8', fontFamily: 'monospace', fontSize: 12, backgroundColor: '#010409', padding: 8, borderRadius: 8 } as const;

export default function RemoteAccess() {
  return (
    <Screen>
      <Card title="Recommended: Tailscale">
        <Txt>Tailscale creates a private, encrypted network between your phone and your home. No router ports are opened and nothing about your printer is exposed to the internet.</Txt>
        <Dim>1. Install Tailscale on your phone and sign in.</Dim>
        <Dim>2. At home, put Tailscale on any always-on computer (PC, NAS, Raspberry Pi) and make it a subnet router for your LAN, so the printer is reachable without installing anything on it:</Dim>
        <Text style={code}>{'tailscale up --advertise-routes=192.168.1.0/24'}</Text>
        <Dim>3. Approve the route in the Tailscale admin console (Machines → Edit route settings).</Dim>
        <Dim>4. In this app, open the printer's Settings and set the Remote address to the printer's normal LAN IP (e.g. 192.168.1.50). Leave "Connect via" on Auto: the app tries your LAN first and falls back to the tunnel.</Dim>
      </Card>
      <Card title="If the printer refuses the connection">
        <Txt>Moonraker only answers clients it trusts. Traffic arriving through a Tailscale subnet router can look like it comes from a different address, so add that range to moonraker.conf (open it in this app's Config tab):</Txt>
        <Text style={code}>{`[authorization]\ntrusted_clients:\n    192.168.0.0/16\n    10.0.0.0/8\n    100.64.0.0/10\n    FE80::/10\n    ::1/128\ncors_domains:\n    *.local\n    *.lan\n    *://app.fluidd.xyz`}</Text>
        <Dim>Keep any entries that are already there. Then use "Save & restart Moonraker".</Dim>
        <Dim>Prefer not to trust a whole range? Leave it out and enter the printer's API key in Settings instead.</Dim>
      </Card>
      <Card title="Other options">
        <Dim>Tailscale installed on the printer itself (if you have SSH access): use its 100.x address or MagicDNS name as the Remote address.</Dim>
        <Dim>A Cloudflare Tunnel or reverse proxy with HTTPS also works: enter its hostname, port 443, turn on HTTPS, and use an API key. Don't forward port 80 or 7125 straight to the internet.</Dim>
      </Card>
      <Text style={{ color: c.dim, fontSize: 12 }}>Both the iOS and Android builds allow plain HTTP because home printers rarely have certificates; Tailscale encrypts the link end to end.</Text>
    </Screen>
  );
}

# Present from a laptop

Nomi can stay on your desktop computer while you show it on a laptop. The laptop only needs a browser: its microphone and speakers are used, and the models, n8n and files stay on the desktop. [Tailscale](https://tailscale.com/download) connects the two over an encrypted private link.

## Set up once

1. Install Tailscale on both computers and sign in with the same account.
2. In the [Tailscale admin console](https://login.tailscale.com/admin/dns), under **DNS**, turn on **MagicDNS** and **HTTPS Certificates**. Browsers only allow the microphone on HTTPS pages.

## Every time

1. On the desktop, run `npm run laptop`, or open `extras\Present on Laptop.cmd`.
2. If Nomi is already open in another window, press Enter to close that one.
3. Wait for the address, such as `https://your-pc.your-network.ts.net`.
4. On the laptop, open that address in Chrome or Edge and allow the microphone.

The first visit takes a few seconds longer while the certificate is made and the voice files are copied. The n8n editor is shared at the same address with `:8443`. Press Enter in the desktop window to stop. The address then stops working.

The desktop has to stay on, awake and online. Both computers need internet, but not the same network. If a school network blocks Tailscale, use a phone hotspot on the laptop.

## Who can open it

Only devices signed in to your own Tailscale account. A small checkpoint in [laptop-share.mjs](../remote/laptop-share.mjs) reads the account that Tailscale confirms for each request, and refuses other accounts, public Funnel traffic and requests from other websites. The n8n webhook is not shared. Nothing is opened to the internet or the local network.

The certificate puts the name of your desktop in a public certificate list. The page itself stays private.

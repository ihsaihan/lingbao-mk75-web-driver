# MK75 Workshop

On Windows, run `npm ci` and `npm run build`, then open `Start-MK75.cmd`. In Chrome or Edge, visit http://127.0.0.1:4173. The built app and its assets are served from loopback.

Use **Connect receiver** for wireless battery and compatible settings. **Connect USB-C** requires a data cable and the keyboard switched to wired mode. Confirm the selected hardware is your MK75 before editing. Read the keyboard before changing settings. Per-key RGB uses USB-C and the LED matrix index.

Profiles currently store lighting and device preferences. The previous single preset appears as **Imported preset**. Importing a profile stages changes for review.

Run `npm test` for the protocol tests. USB-C, hardware writes, and browser acceptance require physical verification before release.

[MK75 protocol reference](https://github.com/randalthor17/hw-re-docs/blob/master/lingbao-mk75/PROTOCOL.md)

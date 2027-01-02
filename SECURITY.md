# Security

## Reporting a problem in the app
Please report security problems privately, not in a public issue: use **Security > Report a vulnerability** on the repository's GitHub page. Include what you found and how to reproduce it. This is a volunteer project, so replies can take a few days.

## Things users should know
- The app talks only to the printers you add. It has no analytics, no account, and sends nothing to any server run by the project. Printer addresses and settings are stored on your phone; API keys are kept in the phone's secure storage.
- **Do not expose your printer to the internet** (no port forwarding of ports 80 or 7125). For use away from home, use a private network such as Tailscale. See the README.
- Some printers, including the ZR Ultra S system image this project was developed against, run a debug service that gives full access to anyone on the same network. Read the security note in [docs/chamber-light-setup.md](docs/chamber-light-setup.md) before following that guide, and keep the printer off untrusted networks.
- Only install the app from this repository's Releases page. Releases are signed with one project key; the certificate fingerprint is printed in each release's notes.
- Treat alerts, file names and camera images as private: do not paste screenshots with your address or credentials into public issues.

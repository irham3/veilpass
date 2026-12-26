# Live developer demo, 26 December 2026

This video shows the current VeilPass design and package version 0.5.0. The September video and its evidence note stay in this folder as the dated record of that delivery.

## Files

- `VeilPass_Live_Developer_Demo_EN_2026-12-26.mp4`: 2 minutes 12 seconds, 1920 x 1080, 60 fps, H.264 video, AAC audio, English narration.
- `VeilPass_Live_Developer_Demo_EN_2026-12-26.srt`: English subtitles.

## What is real and what is illustrated

| Part | Source |
|---|---|
| App A login, App B login, second App A login | Screenshots of one Testnet run on 26 December 2026, shown with camera moves and a drawn pointer |
| Waiting time for the proof | Shortened. The video says so on screen |
| Opening, two-app comparison, enrollment card, code, closing | Illustrations with the sample IDs and sample wallet from the website |
| `CHALLENGE_SPENT` and `CREDENTIAL_REVOKED` | Illustration of results recorded in [live-acceptance-checklist.md](live-acceptance-checklist.md) and [mainnet-deployment.md](sow2/mainnet-deployment.md). They were not repeated for this video |

## The Testnet run

A new test wallet was funded by Friendbot and enrolled once at `login-testnet.veilpass.dev`. The same browser then logged in to App A, App B, and App A again after signing out.

The wallet was a software signer that answered over the same browser message protocol as the Varial extension. Varial's own approval windows were not part of this run and are not shown. The enrollment signature, the credential, the proofs and the server checks were real. The key was held in memory only and is gone, so the IDs and the short address on screen belong to a wallet nobody can use.

| Check | Result |
|---|---|
| App A, first login | `0b20a511da436004ab5d05a43566574a069a509c901ead5fbf84f6fb25e2dd33` |
| App B | `0661a99a52c9c568c649e22a5e5eadc9f70a2eb755e8f0813673d87da6d324db` |
| App A, second login | `0b20a511da436004ab5d05a43566574a069a509c901ead5fbf84f6fb25e2dd33` |
| App A gives the same ID again | Yes |
| App A and App B get different IDs | Yes |
| Wallet address in the 7 non-GET requests from the pages to the app servers | Not found |
| Time from click to signed in | 21.2, 18.1 and 14.1 seconds |

## Sound

The narration is a synthetic voice. The music and sound effects are recordings under CC0 1.0:

| Used for | Recording | Creator | Source |
|---|---|---|---|
| Music | Lofi Loop Scoop | Seth_Makes_Sounds | https://freesound.org/people/Seth_Makes_Sounds/sounds/653510 |
| Tear | paper tearing rip.mp3 | Mikes-MultiMedia | https://freesound.org/people/Mikes-MultiMedia/sounds/349702 |
| Printing | Receipt Printer 01.wav | thepodcastdoctor | https://freesound.org/people/thepodcastdoctor/sounds/476011 |
| Ticket lands | Thump.mp3 | mpuffenbarger | https://freesound.org/people/mpuffenbarger/sounds/683031 |
| Stub slides | Paper slide | Kingofgamers_cz | https://freesound.org/people/Kingofgamers_cz/sounds/352914 |
| Stub settles | Sliding Envelope.wav | MTJohnson | https://freesound.org/people/MTJohnson/sounds/444431 |
| Card gets punched | OfficeHolePuncher.wav | Tycoh | https://freesound.org/s/460352/ |
| Refused stamp | traditional stamp.wav | I.fekry | https://freesound.org/s/470710/ |
| Mouse click | UI Button Click | benzix2 | https://freesound.org/people/benzix2/sounds/467951 |

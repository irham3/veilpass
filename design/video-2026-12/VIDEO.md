# VeilPass developer demo, December 2026

Status: the owner approved the opening, the style frames and the script on 26 December 2026. This is the full film.

Replaces `VeilPass_Live_Developer_Demo_EN_2026-09-30.mp4` as the current demo. The September file stays in `frontend/docs/evidence`, because it is dated evidence for an accepted deliverable.

Audience: Stellar developers who may add the login. Premise: an app needs a yes or no, and it can have that without the wallet address.

Length: 2 minutes 12 seconds. 1920 x 1080, 60 fps, English voice, no captions burned in, an `.srt` beside the file.

## Beats

| Line | Voice | Picture | Source |
|---|---|---|---|
| a1 | Your app needs a yes or a no. So why does it also get the wallet address? | A ticket lands on the desk. The camera goes to its wallet stub | Ticket from the site hero, sample wallet |
| a2 | Anyone with that address can look up the balance, and the payments. | The public history prints out of the stub, header first | Stellar accounts are public; rows are labelled Example wallet |
| a3 | VeilPass tears it off. Your app keeps the yes. The address stays with the user. | The stub tears off and takes the history with it; each half gets its owner | components/ticket/model.ts |
| b1 | And it matters more with two apps. Give both the same address, and they can tell it's the same person. | Two copies of one wallet stub on two app desks; a line matches them | Privacy model |
| b2 | With VeilPass, each app gets its own I.D. The I.D.s alone don't link the two. | Mint and coral tickets print side by side, with two IDs that share nothing | Privacy model, sample IDs from the site |
| c1 | The user enrolls once. Varial, the wallet that used to be called Freighter, asks to connect. Then it asks to sign one message. That's not a transaction, and it can't move any funds. | Enrollment card: connect and sign get punched on their words | components/ticket/punch-card.tsx |
| c2 | VeilPass checks the rule. In this demo, it's one X.L.M. Then the browser keeps a pass, good for thirty days. | The rule answers Yes, the browser window keeps the pass | Landing page, step 1 and 2 |
| d1 | This is App A, live on Testnet. Press log in, and a VeilPass window opens. The browser makes the proof right there. | App A page, click, the VeilPass window comes up and makes the proof | host-demo.tsx, login-surface.tsx |
| d2 | App A gets a yes, and a private I.D. Wallet address? Not received. | The ticket on App A changes from Not yet to Eligible, then the row Wallet address: Not received | host-demo.tsx |
| d3 | Now App B, in the same browser. Another yes, and a different I.D. Go back to App A, and its I.D. hasn't changed. | The desk slides to App B, then back; the App A ID is held next to itself | Real run, see below |
| e1 | In your app, the login is one call. Give it the login address and the gate, and wait for the result. | The call types in line by line | components/landing/build.tsx |
| e2 | Your server needs two routes. One makes a challenge. The other checks the proof, and starts your own session. | Two route tickets slot in under the code: /api/challenges, /api/verify | Landing FAQ, examples/host-starter/server.mjs |
| e3 | And this is everything your app receives. No wallet address. | The receipt prints under the code, last row in red | components/landing/build.tsx |
| f1 | Send the same proof twice? Refused. Log in with a revoked pass? Refused. | Two tickets get the stamp Refused, with CHALLENGE_SPENT and CREDENTIAL_REVOKED under them | live-acceptance-checklist.md, sow2/mainnet-deployment.md |
| g1 | Now, what it doesn't hide. VeilPass sees the address when you enroll. Apps still see an I.P. address, and the timing. And the balance is checked at enrollment, not at every login. | Who sees what: a hole is punched on each thing that is named | components/landing/sight.tsx, lib/docs/content.ts |
| g2 | It hasn't had a formal security audit. And your server handles the proof, so keep it out of your logs. | No formal audit in plain words; a log file with the proof line struck out | components/landing/build.tsx |
| h1 | VeilPass runs on Stellar Mainnet, and Testnet is free to try. Copy the host starter, and get your first login working. It's all at veil pass dot dev, slash docs. | The desk again: Mainnet and Testnet switch, the address veilpass.dev/docs beside the ticket | CHANGELOG 0.5.0 |

## What changed from September

- Ticket design, Archivo and Plex, green, paper, mint and coral from the live site.
- Freighter is now called Varial. Mainnet is live, and the word beta is gone. Package version 0.5.0.
- The host starter is the first step, as in the new Quickstart.
- The September film played four sentences twice. They are gone.

## Real and illustrated

- The opening, the two-app explanation and the enrollment card are illustrations with the site's sample data.
- Beats d1 to d3 are screenshots of a real Testnet run on 26 December 2026: enroll once, App A, App B, App A again. `testnet-run.mjs` made it and `testnet-run.json` holds the result. A software signer stood in for the Varial extension, so its windows are not shown. The wait for the proof is shortened, and the film says so.
- Beat f1 shows error codes from the recorded acceptance runs.

## Motion

| Thing | Move |
|---|---|
| Camera | Glides 1.2 to 1.9 s, `power3.inOut`, then holds still |
| Paper lands | 0.4 s, `power3.in`, one soft thump |
| Paper prints | `steps()`, with the printer sound |
| Tear | Opens on the word, then lets go |
| Change of place | A perforated edge crosses the frame |

## Sound

Voice: VoxCPM2 on this machine, the owner's approved designed voice as reference. Music and effects: recordings with a CC0 licence, listed in `CREDITS.md`. The beat enters with the tear, rests during g1 and g2, and returns when the ticket lands at the end.

## Build

The film uses the site's own styles, fonts and ticket code, so install `frontend/` with `npm ci` first. It also needs Google Chrome, Python 3 and `ffmpeg`. The recorded lines, their timing and the word times are committed, so a rebuild needs no speech model.

```bash
python3 post.py cut
node build.mjs
node render.mjs demo.mp4
python3 srt.py demo.srt
```

`node look.mjs sheet.png 0 1.5 60` makes a sheet of frames. `node cues.mjs`, then `python3 post.py mix`, mixes the sound without a render. The site code can change the picture: this source matches the site as of commit `359b13a`.

To record a line again, run `tts.py` with VoxCPM2 and `VOICE_REF`, note the take in `picks.json`, then run `words.py` with `whisper-cli` and `WHISPER_MODEL`. The reference recording of the voice is not in the repository.

`node testnet-run.mjs` repeats the Testnet login with a new throwaway wallet and replaces the screenshots.

Not committed: the generated page, cut lines, sound stems, renders, logs and unused takes and sounds.
